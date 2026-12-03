use std::sync::{Condvar, Mutex};
use std::time::{Duration, Instant};

use crate::state::lock_or_recover;

/// Each channel send is a `webview.eval` (plus a fetch round trip above 1 KB), so a flood
/// sent chunk by chunk is bound by IPC. Holding output this long caps a flood at ~125 sends
/// a second; xterm paints once per 16 ms frame anyway, so the delay is not visible.
pub(super) const FLUSH_AFTER: Duration = Duration::from_millis(8);
/// Send early at this size: large enough that the per-send cost vanishes, small enough that
/// one `term.write` stays a short parse slice and does not stall the webview.
pub(super) const FLUSH_AT: usize = 64 * 1024;
/// The reader blocks above this, which stops it draining ConPTY and in turn stalls the
/// shell, so a flood the webview cannot keep up with does not grow memory here.
pub(super) const MAX_PENDING: usize = 1024 * 1024;
/// A DEC 2026 frame that has not ended after this long is released as plain output: a program
/// that died mid-frame must not freeze the pane.
pub(super) const SYNC_TIMEOUT: Duration = Duration::from_millis(200);
/// A held frame is released at this size, so a begin marker with no end cannot grow memory
/// without bound (held bytes are not counted in `MAX_PENDING`).
pub(super) const MAX_SYNC: usize = MAX_PENDING;

/// Output waiting to be sent. Plain data so the batching rules can be tested with fake clocks.
#[derive(Default)]
pub(super) struct Batch {
    pending: Vec<u8>,
    first_at: Option<Instant>,
    last_sent: Option<Instant>,
    in_sync: bool,
    sync_buf: Vec<u8>,
    /// When the open frame began; its deadline is `SYNC_TIMEOUT` later.
    sync_since: Option<Instant>,
    /// Last bytes of the previous read: a marker can be split across two reads.
    tail: Vec<u8>,
}

impl Batch {
    /// Queues a PTY chunk. A DEC 2026 synchronized frame is held until it ends, then queued
    /// whole; `take` always drains everything, so a frame never straddles two sends. A frame
    /// that does not end within `SYNC_TIMEOUT` or `MAX_SYNC` bytes is released as plain output.
    pub(super) fn push(&mut self, chunk: &[u8], now: Instant) {
        self.expire_sync(now);
        let (has_begin, has_end) = markers(&self.tail, chunk);
        self.remember_tail(chunk);
        let was_in_sync = self.in_sync;
        if apply_sync(
            chunk,
            has_begin,
            has_end,
            &mut self.in_sync,
            &mut self.sync_buf,
        ) {
            self.sync_since = None;
            let frame = std::mem::take(&mut self.sync_buf);
            self.queue(&frame, now);
        } else if !self.in_sync {
            self.queue(chunk, now);
        } else {
            if !was_in_sync {
                self.sync_since = Some(now);
            }
            if self.sync_buf.len() >= MAX_SYNC {
                self.release_sync(now);
            }
        }
    }

    fn remember_tail(&mut self, chunk: &[u8]) {
        self.tail
            .extend_from_slice(&chunk[chunk.len().saturating_sub(TAIL)..]);
        let excess = self.tail.len().saturating_sub(TAIL);
        self.tail.drain(..excess);
    }

    /// Queues a frame that will not be finished (timeout, size cap, or the pipe closing).
    fn release_sync(&mut self, now: Instant) {
        self.in_sync = false;
        self.sync_since = None;
        let frame = std::mem::take(&mut self.sync_buf);
        if !frame.is_empty() {
            self.queue(&frame, now);
        }
    }

    fn expire_sync(&mut self, now: Instant) {
        if self.in_sync
            && self
                .sync_since
                .is_some_and(|since| now >= since + SYNC_TIMEOUT)
        {
            self.release_sync(now);
        }
    }

    fn queue(&mut self, bytes: &[u8], now: Instant) {
        if self.pending.is_empty() {
            self.first_at = Some(now);
        }
        self.pending.extend_from_slice(bytes);
    }

    pub(super) fn pending_len(&self) -> usize {
        self.pending.len()
    }

    /// When the pending bytes should go out, `None` when there are none. Output after a quiet
    /// spell (typing echo) goes at once; only bursts wait out `FLUSH_AFTER`.
    pub(super) fn due_at(&self) -> Option<Instant> {
        let sync_deadline = self
            .sync_since
            .filter(|_| self.in_sync)
            .map(|since| since + SYNC_TIMEOUT);
        let pending_due = self.first_at.map(|first| {
            let quiet = self
                .last_sent
                .is_none_or(|sent| first.duration_since(sent) >= FLUSH_AFTER);
            if quiet || self.pending.len() >= FLUSH_AT {
                first
            } else {
                first + FLUSH_AFTER
            }
        });
        match (pending_due, sync_deadline) {
            (Some(a), Some(b)) => Some(a.min(b)),
            (a, b) => a.or(b),
        }
    }

    pub(super) fn take(&mut self, now: Instant) -> Vec<u8> {
        self.expire_sync(now);
        self.first_at = None;
        self.last_sent = Some(now);
        std::mem::take(&mut self.pending)
    }
}

/// Hands output from the PTY reader thread to the sender thread.
#[derive(Default)]
pub(super) struct OutputPipe {
    state: Mutex<PipeState>,
    sender_wake: Condvar,
    reader_wake: Condvar,
}

#[derive(Default)]
struct PipeState {
    batch: Batch,
    closed: bool,
}

impl OutputPipe {
    /// Reader side. Blocks while `MAX_PENDING` bytes wait; `false` once the pipe is closed.
    pub(super) fn push(&self, chunk: &[u8]) -> bool {
        let mut s = lock_or_recover(&self.state);
        while s.batch.pending_len() >= MAX_PENDING && !s.closed {
            s = self.reader_wake.wait(s).unwrap_or_else(|e| e.into_inner());
        }
        if s.closed {
            return false;
        }
        s.batch.push(chunk, Instant::now());
        self.sender_wake.notify_one();
        true
    }

    /// Sender side. Blocks until a batch is due; after `close` it drains what is left, then
    /// returns `None`.
    pub(super) fn next_batch(&self) -> Option<Vec<u8>> {
        let mut s = lock_or_recover(&self.state);
        loop {
            let now = Instant::now();
            match s.batch.due_at() {
                None if s.closed => return None,
                None => s = self.sender_wake.wait(s).unwrap_or_else(|e| e.into_inner()),
                Some(due) if due <= now || s.closed => {
                    let bytes = s.batch.take(now);
                    self.reader_wake.notify_one();
                    return Some(bytes);
                }
                Some(due) => {
                    s = self
                        .sender_wake
                        .wait_timeout(s, due - now)
                        .unwrap_or_else(|e| e.into_inner())
                        .0;
                }
            }
        }
    }

    /// Called by whichever side stops first, so the other one does not wait forever.
    pub(super) fn close(&self) {
        let mut s = lock_or_recover(&self.state);
        // An open frame will never get its end marker; what it holds is the last output.
        s.batch.release_sync(Instant::now());
        s.closed = true;
        drop(s);
        self.sender_wake.notify_all();
        self.reader_wake.notify_all();
    }
}

const BEGIN: &[u8] = b"\x1b[?2026h";
const END: &[u8] = b"\x1b[?2026l";
/// A marker is 8 bytes, so at most 7 of them can sit at the end of one read.
const TAIL: usize = BEGIN.len() - 1;

fn contains(haystack: &[u8], needle: &[u8]) -> bool {
    haystack.windows(needle.len()).any(|w| w == needle)
}

/// Whether `chunk` holds a begin and an end marker, counting one split across the boundary
/// with the previous read (`tail`: its last bytes). A marker cannot lie wholly inside `tail`
/// or wholly inside the first `TAIL` bytes of `chunk`, so only their join is checked.
fn markers(tail: &[u8], chunk: &[u8]) -> (bool, bool) {
    let head = &chunk[..chunk.len().min(TAIL)];
    let mut edge = [0u8; 2 * TAIL];
    edge[..tail.len()].copy_from_slice(tail);
    edge[tail.len()..tail.len() + head.len()].copy_from_slice(head);
    let edge = &edge[..tail.len() + head.len()];
    (
        contains(chunk, BEGIN) || contains(edge, BEGIN),
        contains(chunk, END) || contains(edge, END),
    )
}

/// DEC 2026 synchronized output, given which markers `chunk` holds.
///
/// - While in sync mode, appends incoming bytes to `sync_buf` instead of emitting.
/// - Returns `true` when an end marker closes the frame; at that point `sync_buf`
///   holds the complete coalesced frame and the caller should emit it.
fn apply_sync(
    chunk: &[u8],
    has_begin: bool,
    has_end: bool,
    in_sync: &mut bool,
    sync_buf: &mut Vec<u8>,
) -> bool {
    if has_begin && !*in_sync {
        *in_sync = true;
    }

    if *in_sync {
        sync_buf.extend_from_slice(chunk);
    }

    if has_end && *in_sync {
        *in_sync = false;
        return true; // caller should emit sync_buf
    }

    false
}

#[cfg(test)]
#[path = "output_test.rs"]
mod tests;

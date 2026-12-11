use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::LazyLock;

use super::*;

static SESSIONS: LazyLock<Mutex<HashMap<SessionId, Probe>>> = LazyLock::new(Default::default);
static LOCK_FREE_ON_DROP: AtomicBool = AtomicBool::new(false);

/// Records whether the sessions map could be locked while it was being dropped.
struct Probe;

impl Drop for Probe {
    fn drop(&mut self) {
        LOCK_FREE_ON_DROP.store(SESSIONS.try_lock().is_ok(), Ordering::SeqCst);
    }
}

#[test]
fn a_closed_session_is_dropped_after_the_lock_is_released() {
    lock_or_recover(&SESSIONS).insert("s1".into(), Probe);
    let taken = take_session(&SESSIONS, "s1");
    assert!(taken.is_some());
    drop(taken);
    assert!(LOCK_FREE_ON_DROP.load(Ordering::SeqCst));
    assert!(lock_or_recover(&SESSIONS).is_empty());
}

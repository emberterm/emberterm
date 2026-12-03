use std::io::Write;
use std::sync::Arc;

use tauri::http::{HeaderMap, HeaderValue};

use super::*;
use crate::terminal::flow::FlowControl;

/// A PTY writer that keeps what it was given, shared so the test can read it back.
#[derive(Clone, Default)]
struct Sink(Arc<Mutex<Vec<u8>>>);

impl Write for Sink {
    fn write(&mut self, buf: &[u8]) -> std::io::Result<usize> {
        self.0.lock().unwrap().extend_from_slice(buf);
        Ok(buf.len())
    }
    fn flush(&mut self) -> std::io::Result<()> {
        Ok(())
    }
}

fn sessions_with(id: &str, sink: Sink) -> Mutex<HashMap<SessionId, Session>> {
    // The master is only needed to build a Session; a real one needs no child process.
    let pair = portable_pty::native_pty_system()
        .openpty(portable_pty::PtySize::default())
        .unwrap();
    let session = Session {
        master: pair.master,
        writer: Arc::new(Mutex::new(Box::new(sink))),
        pid: None,
        flow: Arc::new(FlowControl::default()),
    };
    Mutex::new(HashMap::from([(id.to_string(), session)]))
}

fn headers(id: Option<&str>) -> HeaderMap {
    let mut h = HeaderMap::new();
    if let Some(id) = id {
        h.insert("id", HeaderValue::from_str(id).unwrap());
    }
    h
}

#[test]
fn the_session_id_comes_from_the_id_header() {
    let h = headers(Some("session-7"));
    assert_eq!(session_id(&h).unwrap(), "session-7");
}

#[test]
fn a_request_without_an_id_header_is_refused() {
    let err = session_id(&headers(None)).unwrap_err();
    assert!(err.contains("id"), "{err}");
}

#[test]
fn the_body_must_be_raw_bytes() {
    let raw = InvokeBody::Raw(vec![0, 255, 10]);
    assert_eq!(raw_body(&raw).unwrap(), &[0, 255, 10]);
    // What the old number-array call sent: refused with a clear message, not written as text.
    let json = InvokeBody::Json(serde_json::json!({ "id": "s", "data": [104, 105] }));
    assert!(raw_body(&json).unwrap_err().contains("raw"));
}

#[test]
fn writing_to_an_unknown_session_is_an_error() {
    let sessions = sessions_with("session-1", Sink::default());
    let err = write_to(&sessions, "session-2", b"x").unwrap_err();
    assert_eq!(err, "session session-2 not found");
}

#[test]
fn bytes_reach_the_pty_unchanged() {
    let sink = Sink::default();
    let sessions = sessions_with("session-1", sink.clone());
    // Not valid UTF-8, with NUL and an escape: input is bytes, never text.
    let data: Vec<u8> = (0..=255u8).cycle().take(1 << 20).collect();
    write_to(&sessions, "session-1", &data).unwrap();
    assert_eq!(*sink.0.lock().unwrap(), data);
}

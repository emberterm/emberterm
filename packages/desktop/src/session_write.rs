use std::collections::HashMap;
use std::io::Write;
use std::sync::Mutex;

use tauri::http::HeaderMap;
use tauri::ipc::{InvokeBody, Request};
use tauri::State;

use crate::state::{lock_or_recover, AppState};
use crate::terminal::session::{Session, SessionId};

/// Terminal input: the bytes are the raw request body and the session id is the `id` header.
/// Passed as arguments, `Vec<u8>` travels as a JSON array of decimal numbers (4 times the size,
/// about 0.27 s per MB to encode and parse), which a large paste pays for before one byte
/// reaches the shell.
#[tauri::command]
pub async fn session_write(request: Request<'_>, state: State<'_, AppState>) -> Result<(), String> {
    let id = session_id(request.headers())?;
    let data = raw_body(request.body())?;
    write_to(&state.sessions, id, data)
}

fn session_id(headers: &HeaderMap) -> Result<&str, String> {
    headers
        .get("id")
        .and_then(|v| v.to_str().ok())
        .ok_or_else(|| "missing session id header `id`".to_string())
}

fn raw_body(body: &InvokeBody) -> Result<&[u8], String> {
    match body {
        InvokeBody::Raw(bytes) => Ok(bytes),
        InvokeBody::Json(_) => Err("session_write expects the input as a raw body".to_string()),
    }
}

fn write_to(
    sessions: &Mutex<HashMap<SessionId, Session>>,
    id: &str,
    data: &[u8],
) -> Result<(), String> {
    // Clone Arc while holding sessions lock, then release before locking writer.
    let writer_arc = {
        let sessions = lock_or_recover(sessions);
        sessions
            .get(id)
            .ok_or_else(|| format!("session {id} not found"))?
            .writer
            .clone()
    };
    let mut writer = lock_or_recover(&writer_arc);
    writer.write_all(data).map_err(|e| e.to_string())?;
    writer.flush().map_err(|e| e.to_string())?;
    Ok(())
}

#[cfg(test)]
#[path = "session_write_test.rs"]
mod tests;

//! Desktop notifications through the system itself: no plugin, so no newer Rust and no extra crate.

use tauri::AppHandle;

use crate::terminal::session::SessionId;

#[cfg(windows)]
#[derive(Debug, Clone, serde::Serialize)]
pub struct NotificationClickedPayload {
    pub session_id: SessionId,
}

/// Shows `title` and `body` as plain text. The frontend has already cleaned and cut both.
#[tauri::command]
#[tracing::instrument(skip_all)]
pub async fn notification_show(
    app: AppHandle,
    session_id: SessionId,
    title: String,
    body: String,
) -> Result<(), String> {
    show(app, session_id, &title, &body).map_err(|e| e.to_string())
}

/// The user clicked a notification: bring the window up and let the frontend show the pane.
#[cfg(windows)]
fn clicked(app: &AppHandle, session_id: &SessionId) {
    use tauri::Emitter;

    crate::focus_main_window(app);
    let payload = NotificationClickedPayload {
        session_id: session_id.clone(),
    };
    if let Err(e) = app.emit("notification:clicked", payload) {
        tracing::warn!("could not report a clicked notification: {e}");
    }
}

#[cfg(windows)]
fn show(
    app: AppHandle,
    session_id: SessionId,
    title: &str,
    body: &str,
) -> windows::core::Result<()> {
    use windows::core::{IInspectable, HSTRING};
    use windows::Foundation::TypedEventHandler;
    use windows::UI::Notifications::{ToastNotification, ToastNotificationManager};

    // Windows drops toasts from an ID it does not know; the installer registers this one.
    let app_id = HSTRING::from(app.config().identifier.as_str());
    let toast = ToastNotification::CreateToastNotification(&toast_xml(title, body)?)?;
    // Same tag: a pane's newer toast replaces its older one instead of piling up.
    toast.SetTag(&HSTRING::from(session_id.as_str()))?;
    toast.Activated(&TypedEventHandler::<ToastNotification, IInspectable>::new(
        move |_, _| {
            clicked(&app, &session_id);
            Ok(())
        },
    ))?;
    ToastNotificationManager::CreateToastNotifierWithId(&app_id)?.Show(&toast)
}

/// Text goes in as text nodes, so markup in it stays text.
#[cfg(windows)]
fn toast_xml(
    title: &str,
    body: &str,
) -> windows::core::Result<windows::Data::Xml::Dom::XmlDocument> {
    use windows::core::{h, HSTRING};
    use windows::UI::Notifications::{ToastNotificationManager, ToastTemplateType};

    let xml = ToastNotificationManager::GetTemplateContent(ToastTemplateType::ToastText02)?;
    let lines = xml.GetElementsByTagName(h!("text"))?;
    for (i, text) in (0u32..).zip([title, body]) {
        let node = xml.CreateTextNode(&HSTRING::from(text))?;
        lines.Item(i)?.AppendChild(&node)?;
    }
    Ok(xml)
}

/// `osascript` needs neither a signed app nor a permission prompt, and this build is only ad-hoc
/// signed. The cost: macOS shows Script Editor as the sender, and a click is not reported.
#[cfg(target_os = "macos")]
fn show(_: AppHandle, _: SessionId, title: &str, body: &str) -> std::io::Result<()> {
    // The text is passed as arguments, never as part of the script.
    const SCRIPT: &str =
        "on run argv\ndisplay notification (item 2 of argv) with title (item 1 of argv)\nend run";
    let mut child = std::process::Command::new("/usr/bin/osascript")
        .args(["-e", SCRIPT, title, body])
        .spawn()?;
    // Reaped on its own thread, so it neither blocks the command nor stays behind as a zombie.
    std::thread::spawn(move || child.wait());
    Ok(())
}

#[cfg(not(any(windows, target_os = "macos")))]
fn show(_: AppHandle, _: SessionId, _: &str, _: &str) -> std::io::Result<()> {
    Err(std::io::ErrorKind::Unsupported.into())
}

#[cfg(all(test, windows))]
#[path = "desktop_notify_test.rs"]
mod tests;

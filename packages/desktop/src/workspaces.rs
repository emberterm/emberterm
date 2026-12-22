//! Named workspaces: a snapshot of some tabs, one JSON file each in `<config_dir>/ember/workspaces`.
//! People may share these files, so command history is neither written to nor read from them.

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::fsutil::{load_user_file, write_atomic, StartupWarning};
use crate::session_store::{SavedNode, SavedTab};

const MAX_NAME_CHARS: usize = 64;
const MAX_SLUG_LEN: usize = 48;

#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(default)]
struct WorkspaceFile {
    name: String,
    tabs: Vec<SavedTab>,
}

#[derive(Debug, Serialize)]
pub struct Workspace {
    /// The file name without `.json`.
    pub id: String,
    pub name: String,
    pub tabs: Vec<SavedTab>,
}

#[derive(Debug, Default, Serialize)]
pub struct WorkspaceList {
    pub workspaces: Vec<Workspace>,
    /// Files that could not be read; broken ones were moved aside.
    pub warnings: Vec<StartupWarning>,
}

#[tauri::command]
pub async fn workspace_list() -> WorkspaceList {
    match workspaces_dir() {
        Ok(dir) => tokio::task::spawn_blocking(move || list_in(&dir))
            .await
            .unwrap_or_default(),
        Err(_) => WorkspaceList::default(),
    }
}

/// Returns false, and saves nothing, if the name is taken and `replace` is false.
#[tauri::command]
pub async fn workspace_save(
    name: String,
    tabs: Vec<SavedTab>,
    replace: bool,
) -> Result<bool, String> {
    let dir = workspaces_dir()?;
    tokio::task::spawn_blocking(move || save_in(&dir, &name, tabs, replace))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn workspace_delete(id: String) -> Result<(), String> {
    let dir = workspaces_dir()?;
    tokio::task::spawn_blocking(move || delete_in(&dir, &id))
        .await
        .map_err(|e| e.to_string())?
}

fn workspaces_dir() -> Result<PathBuf, String> {
    crate::config::config_path()
        .and_then(|p| p.parent().map(|d| d.join("workspaces")))
        .ok_or_else(|| "no config directory".to_string())
}

/// The workspace files as (id, path), sorted.
fn files_in(dir: &Path) -> Vec<(String, PathBuf)> {
    let mut files: Vec<_> = std::fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .map(|entry| entry.path())
        .filter(|p| p.extension().is_some_and(|e| e == "json") && p.is_file())
        .filter_map(|p| Some((p.file_stem()?.to_str()?.to_string(), p)))
        .collect();
    files.sort();
    files
}

fn parse(text: &str) -> Result<WorkspaceFile, String> {
    let mut file: WorkspaceFile = serde_json::from_str(text).map_err(|e| e.to_string())?;
    if file.tabs.is_empty() {
        return Err("no tabs in this workspace".into());
    }
    drop_history(&mut file.tabs);
    Ok(file)
}

fn drop_history(tabs: &mut [SavedTab]) {
    for tab in tabs {
        tab.pane.history.clear();
        if let Some(split) = &mut tab.split {
            split.pane.history.clear();
        }
        if let Some(layout) = &mut tab.layout {
            drop_node_history(layout);
        }
    }
}

fn drop_node_history(node: &mut SavedNode) {
    match node {
        SavedNode::Pane(pane) => pane.history.clear(),
        SavedNode::Split(split) => {
            drop_node_history(&mut split.first);
            drop_node_history(&mut split.second);
        }
    }
}

fn list_in(dir: &Path) -> WorkspaceList {
    let mut list = WorkspaceList::default();
    for (id, path) in files_in(dir) {
        let (file, warning) = load_user_file(&path, true, |text| parse(text).map(Some));
        list.warnings.extend(warning);
        let Some(WorkspaceFile { name, tabs }) = file else {
            continue;
        };
        let name = if name.trim().is_empty() {
            id.clone()
        } else {
            name
        };
        list.workspaces.push(Workspace { id, name, tabs });
    }
    list
}

fn save_in(dir: &Path, name: &str, mut tabs: Vec<SavedTab>, replace: bool) -> Result<bool, String> {
    let name = name.trim();
    if name.is_empty() || name.chars().count() > MAX_NAME_CHARS || name.contains(char::is_control) {
        return Err(format!(
            "a workspace name needs 1 to {MAX_NAME_CHARS} characters on one line"
        ));
    }
    if tabs.is_empty() {
        return Err("choose at least one tab".into());
    }
    let known = list_in(dir).workspaces.into_iter().find(|w| w.name == name);
    let path = match known {
        Some(_) if !replace => return Ok(false),
        Some(w) => dir.join(format!("{}.json", w.id)),
        None => free_path(dir, name),
    };
    drop_history(&mut tabs);
    let file = WorkspaceFile {
        name: name.to_string(),
        tabs,
    };
    let json = serde_json::to_vec_pretty(&file).map_err(|e| e.to_string())?;
    write_atomic(&path, &json).map_err(|e| e.to_string())?;
    Ok(true)
}

/// A file no other workspace has: different names can have the same slug.
fn free_path(dir: &Path, name: &str) -> PathBuf {
    let slug = slug(name);
    let mut path = dir.join(format!("{slug}.json"));
    let mut n = 1;
    while path.exists() || (n == 1 && is_device_name(&slug)) {
        n += 1;
        path = dir.join(format!("{slug}-{n}.json"));
    }
    path
}

/// ASCII letters, digits and single dashes only, so a name can never become a path.
fn slug(name: &str) -> String {
    let mut slug = String::new();
    for c in name.chars() {
        if c.is_ascii_alphanumeric() {
            slug.push(c.to_ascii_lowercase());
        } else if !slug.is_empty() && !slug.ends_with('-') {
            slug.push('-');
        }
    }
    slug.truncate(MAX_SLUG_LEN);
    match slug.trim_end_matches('-') {
        "" => "workspace".to_string(),
        s => s.to_string(),
    }
}

/// Windows opens these as devices, whatever the extension.
fn is_device_name(slug: &str) -> bool {
    matches!(slug, "con" | "prn" | "aux" | "nul")
        || (slug.len() == 4
            && (slug.starts_with("com") || slug.starts_with("lpt"))
            && slug.ends_with(|c: char| c.is_ascii_digit()))
}

/// The id is only compared with the files that are there, never made into a path.
fn delete_in(dir: &Path, id: &str) -> Result<(), String> {
    let (_, path) = files_in(dir)
        .into_iter()
        .find(|(known, _)| known == id)
        .ok_or("this workspace no longer exists")?;
    std::fs::remove_file(path).map_err(|e| e.to_string())
}

#[cfg(test)]
#[path = "workspaces_test.rs"]
mod tests;

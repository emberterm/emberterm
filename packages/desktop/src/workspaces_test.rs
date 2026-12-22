use std::fs;

use super::*;
use crate::session_store::{SavedNode, SavedNodeSplit, SavedPane, SavedSplit};

fn pane(cwd: &str) -> SavedPane {
    SavedPane {
        profile_id: Some("gitbash".into()),
        cwd: Some(cwd.into()),
        history: vec!["export TOKEN=abc".into()],
    }
}

fn tab(cwd: &str) -> SavedTab {
    SavedTab {
        title: Some("api".into()),
        custom_title: true,
        pane: pane(cwd),
        split: Some(SavedSplit {
            direction: "vertical".into(),
            pane: pane("/d/split"),
        }),
        layout: Some(SavedNode::Split(Box::new(SavedNodeSplit {
            direction: "vertical".into(),
            ratio: 0.5,
            first: SavedNode::Pane(pane(cwd)),
            second: SavedNode::Pane(pane("/d/split")),
        }))),
    }
}

fn names(dir: &Path) -> Vec<String> {
    let mut names: Vec<_> = list_in(dir)
        .workspaces
        .into_iter()
        .map(|w| w.name)
        .collect();
    names.sort();
    names
}

fn files(dir: &Path) -> Vec<String> {
    let mut files: Vec<_> = fs::read_dir(dir)
        .unwrap()
        .map(|e| e.unwrap().file_name().into_string().unwrap())
        .collect();
    files.sort();
    files
}

#[test]
fn saves_and_lists_tabs_without_their_history() {
    let dir = tempfile::tempdir().unwrap();
    assert!(save_in(dir.path(), " Payments API ", vec![tab("/d/api")], false).unwrap());
    let text = fs::read_to_string(dir.path().join("payments-api.json")).unwrap();
    assert!(
        !text.contains("history") && !text.contains("TOKEN"),
        "{text}"
    );

    let list = list_in(dir.path());
    assert!(list.warnings.is_empty());
    let ws = &list.workspaces[0];
    assert_eq!(
        (ws.id.as_str(), ws.name.as_str()),
        ("payments-api", "Payments API")
    );
    let saved = serde_json::to_string(&tab("/d/api")).unwrap();
    let expected: SavedTab =
        serde_json::from_str(&saved.replace(r#","history":["export TOKEN=abc"]"#, "")).unwrap();
    assert_eq!(ws.tabs, [expected]);
}

/// A shared file must not put a command under someone's Up key.
#[test]
fn drops_history_that_is_in_a_file() {
    let dir = tempfile::tempdir().unwrap();
    let text = r#"{"name":"x","tabs":[{"pane":{"history":["rm -rf ~"]},"split":{"pane":{"history":["rm"]}},"layout":{"pane":{"history":["rm"]}}}]}"#;
    fs::write(dir.path().join("x.json"), text).unwrap();
    let tab = list_in(dir.path()).workspaces.remove(0).tabs.remove(0);
    assert!(tab.pane.history.is_empty());
    assert!(tab.split.unwrap().pane.history.is_empty());
    assert_eq!(tab.layout, Some(SavedNode::Pane(SavedPane::default())));
}

#[test]
fn replaces_an_existing_name_only_when_told_to() {
    let dir = tempfile::tempdir().unwrap();
    assert!(save_in(dir.path(), "a", vec![tab("/d/one")], false).unwrap());
    assert!(!save_in(dir.path(), "a", vec![tab("/d/two")], false).unwrap());
    let cwd = || list_in(dir.path()).workspaces[0].tabs[0].pane.cwd.clone();
    assert_eq!(cwd().as_deref(), Some("/d/one"));
    assert!(save_in(dir.path(), "a", vec![tab("/d/two")], true).unwrap());
    assert_eq!(cwd().as_deref(), Some("/d/two"));
    assert_eq!(files(dir.path()), ["a.json"]);
}

#[test]
fn names_never_share_a_file() {
    let dir = tempfile::tempdir().unwrap();
    for name in ["a b", "a-b", "A b", "日本", "中国", "con"] {
        assert!(save_in(dir.path(), name, vec![tab("/d")], true).unwrap());
    }
    assert_eq!(
        names(dir.path()),
        ["A b", "a b", "a-b", "con", "中国", "日本"]
    );
    // Windows opens `con.json` as a device.
    let expected = [
        "a-b-2.json",
        "a-b-3.json",
        "a-b.json",
        "con-2.json",
        "workspace-2.json",
        "workspace.json",
    ];
    assert_eq!(files(dir.path()), expected);
}

#[test]
fn a_name_cannot_leave_the_folder() {
    let root = tempfile::tempdir().unwrap();
    let dir = root.path().join("workspaces");
    for name in ["../x", "..\\y", "/etc/z", "C:\\w", ".."] {
        assert!(save_in(&dir, name, vec![tab("/d")], false).unwrap());
    }
    assert_eq!(files(root.path()), ["workspaces"]);
    assert_eq!(
        files(&dir),
        [
            "c-w.json",
            "etc-z.json",
            "workspace.json",
            "x.json",
            "y.json"
        ]
    );

    fs::write(root.path().join("outside.json"), "{}").unwrap();
    for id in ["../outside", "..\\outside", "nope", ""] {
        assert!(delete_in(&dir, id).is_err(), "{id:?}");
    }
    assert!(root.path().join("outside.json").exists());
}

#[test]
fn refuses_empty_input() {
    let dir = tempfile::tempdir().unwrap();
    assert!(save_in(dir.path(), "  ", vec![tab("/d")], false).is_err());
    assert!(save_in(dir.path(), "a\nb", vec![tab("/d")], false).is_err());
    assert!(save_in(dir.path(), &"a".repeat(65), vec![tab("/d")], false).is_err());
    assert!(save_in(dir.path(), "a", vec![], false).is_err());
    assert!(files(dir.path()).is_empty());
}

#[test]
fn deletes_one_workspace_also_when_a_user_named_the_file() {
    let dir = tempfile::tempdir().unwrap();
    save_in(dir.path(), "keep", vec![tab("/d")], false).unwrap();
    let text = fs::read_to_string(dir.path().join("keep.json")).unwrap();
    fs::write(
        dir.path().join("Team setup (1).json"),
        text.replace("keep", "team"),
    )
    .unwrap();
    delete_in(dir.path(), "Team setup (1)").unwrap();
    assert_eq!(files(dir.path()), ["keep.json"]);
}

#[test]
fn a_broken_file_is_moved_aside_and_the_others_still_load() {
    let dir = tempfile::tempdir().unwrap();
    save_in(dir.path(), "good", vec![tab("/d")], false).unwrap();
    fs::write(dir.path().join("bad.json"), "{ nope").unwrap();
    fs::write(dir.path().join("empty.json"), "{}").unwrap();
    let list = list_in(dir.path());
    assert_eq!(list.workspaces.len(), 1);
    assert_eq!(list.warnings.len(), 2);
    assert!(list.warnings.iter().all(|w| w.backup.is_some()));
    assert!(list_in(dir.path()).warnings.is_empty());
}

#[test]
fn no_folder_means_no_workspaces() {
    let dir = tempfile::tempdir().unwrap();
    let list = list_in(&dir.path().join("missing"));
    assert!(list.workspaces.is_empty() && list.warnings.is_empty());
}

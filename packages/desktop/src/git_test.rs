use super::*;

#[test]
fn network_paths_are_refused() {
    for bad in [
        r"\host\share\repo",
        "//host/share/repo",
        r"\?\UNC\host\share",
    ] {
        assert_eq!(safe_cwd(bad), None, "accepted {bad:?}");
    }
}

#[test]
fn missing_and_file_paths_are_refused() {
    let dir = tempfile::tempdir().unwrap();
    let file = dir.path().join("f.txt");
    std::fs::write(&file, "x").unwrap();
    assert_eq!(safe_cwd(file.to_str().unwrap()), None);
    assert_eq!(safe_cwd(dir.path().join("nope").to_str().unwrap()), None);
}

#[test]
fn an_existing_local_folder_is_accepted() {
    let dir = tempfile::tempdir().unwrap();
    let p = dir.path().to_str().unwrap();
    assert_eq!(safe_cwd(p), Some(p));
}

#[test]
fn git_runs_without_repo_controlled_programs_or_locks() {
    let cmd = command(".");
    let args: Vec<_> = cmd
        .get_args()
        .map(|a| a.to_string_lossy().into_owned())
        .collect();
    assert_eq!(args, ["-c", "core.fsmonitor=false", "--no-optional-locks"]);
    let env: Vec<_> = cmd.get_envs().collect();
    assert!(env
        .iter()
        .any(|(k, v)| *k == "GIT_OPTIONAL_LOCKS" && *v == Some("0".as_ref())));
}

// ── parse_status ────────────────────────────────────────────────────────────

const CLEAN: &str =
    "# branch.oid 1234abcd\n# branch.head main\n# branch.upstream origin/main\n# branch.ab +0 -0\n";

#[test]
fn a_clean_branch_has_a_name_and_is_not_dirty() {
    let p = parse_status(CLEAN);
    assert_eq!(p.branch.as_deref(), Some("main"));
    assert!(!p.dirty);
}

#[test]
fn any_changed_or_untracked_entry_makes_it_dirty() {
    for entry in [
        "1 .M N... 100644 100644 100644 aaaa bbbb src/a.rs",
        "? notes.txt",
        "u UU N... 1 2 3 4 a b c f",
    ] {
        let p = parse_status(&format!("{CLEAN}{entry}\n"));
        assert!(p.dirty, "{entry:?} did not make it dirty");
        assert_eq!(p.branch.as_deref(), Some("main"));
    }
}

#[test]
fn a_branch_name_with_slashes_is_kept_whole() {
    let p = parse_status("# branch.oid 1234\n# branch.head feature/sync-output\n");
    assert_eq!(p.branch.as_deref(), Some("feature/sync-output"));
}

#[test]
fn a_detached_head_or_a_repo_without_commits_has_no_branch() {
    assert_eq!(
        parse_status("# branch.oid 1234\n# branch.head (detached)\n").branch,
        None
    );
    assert_eq!(
        parse_status("# branch.oid (initial)\n# branch.head main\n").branch,
        None
    );
}

#[test]
fn empty_output_is_no_branch_and_not_dirty() {
    let p = parse_status("");
    assert_eq!(p.branch, None);
    assert!(!p.dirty);
}

// The same arguments the status bar runs, against a real repository.
fn git_in(dir: &std::path::Path, args: &[&str]) -> String {
    let out = command(dir.to_str().unwrap())
        .args([
            "-c",
            "user.name=t",
            "-c",
            "user.email=t@example.com",
            "-c",
            "commit.gpgsign=false",
        ])
        .args(args)
        .output()
        .expect("git must be on PATH");
    assert!(
        out.status.success(),
        "git {args:?}: {}",
        String::from_utf8_lossy(&out.stderr)
    );
    String::from_utf8_lossy(&out.stdout).into_owned()
}

#[test]
fn status_args_describe_a_real_repository() {
    let dir = tempfile::tempdir().unwrap();
    let d = dir.path();
    git_in(d, &["init", "-q"]);
    git_in(d, &["symbolic-ref", "HEAD", "refs/heads/main"]);
    let status = || parse_status(&git_in(d, &STATUS_ARGS));

    assert_eq!(status().branch, None, "no commits yet");
    git_in(d, &["commit", "-q", "--allow-empty", "-m", "first"]);
    let p = status();
    assert_eq!(p.branch.as_deref(), Some("main"));
    assert!(!p.dirty);

    std::fs::write(d.join("new.txt"), "x").unwrap();
    assert!(status().dirty, "an untracked file counts as a change");

    git_in(d, &["checkout", "-q", "--detach"]);
    assert_eq!(status().branch, None, "detached HEAD");
}

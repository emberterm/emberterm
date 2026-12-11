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
    assert_eq!(
        args,
        [
            "-c",
            "core.fsmonitor=false",
            "-c",
            "safe.bareRepository=explicit",
            "--no-optional-locks"
        ]
    );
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

// ── untrusted repositories ──────────────────────────────────────────────────

fn have_git() -> bool {
    std::process::Command::new("git")
        .arg("--version")
        .output()
        .is_ok_and(|o| o.status.success())
}

/// The status bar's full path (`git_status`), as the frontend calls it.
fn app_status(cwd: &std::path::Path) -> crate::ipc::GitStatus {
    let cwd = cwd.to_str().unwrap().to_string();
    tokio::runtime::Runtime::new()
        .unwrap()
        .block_on(crate::ipc::git_status(cwd))
        .unwrap()
}

/// A filter command that leaves `marker` behind when git runs it.
fn filter_cmd(marker: &std::path::Path) -> String {
    let m = marker.to_str().unwrap().replace('\\', "/");
    format!("echo ran >> '{m}'; cat")
}

/// Changes only the mtime, so git has to hash the file again (through its clean filter).
fn touch(file: &std::path::Path) {
    let old = std::time::SystemTime::now() - std::time::Duration::from_secs(3600);
    std::fs::File::options()
        .write(true)
        .open(file)
        .unwrap()
        .set_modified(old)
        .unwrap();
}

/// A repository whose files all go through filter `x`, committed, with `a.txt` touched.
fn filtered_repo(d: &std::path::Path) {
    git_in(d, &["init", "-q"]);
    std::fs::write(d.join("a.txt"), "hello\n").unwrap();
    std::fs::write(d.join(".gitattributes"), "* filter=x\n").unwrap();
    git_in(d, &["add", "."]);
    git_in(d, &["commit", "-q", "-m", "init"]);
}

#[test]
fn status_never_runs_a_filter_from_the_repositorys_own_config() {
    if !have_git() {
        return;
    }
    let dir = tempfile::tempdir().unwrap();
    let repo = dir.path().join("r");
    std::fs::create_dir(&repo).unwrap();
    let marker = dir.path().join("MARKER");
    filtered_repo(&repo);
    git_in(&repo, &["config", "filter.x.clean", &filter_cmd(&marker)]);
    touch(&repo.join("a.txt"));

    let s = app_status(&repo);
    assert!(!marker.exists(), "the repository's clean filter ran");
    assert!(s.branch.is_some(), "the branch is still shown");

    std::fs::remove_file(repo.join(".git/config")).ok();
    git_in(&repo, &["init", "-q"]);
    git_in(&repo, &["config", "filter.x.process", &filter_cmd(&marker)]);
    touch(&repo.join("a.txt"));
    app_status(&repo);
    assert!(!marker.exists(), "the repository's process filter ran");
}

#[test]
fn status_never_runs_a_filter_from_an_embedded_bare_repository() {
    if !have_git() {
        return;
    }
    let dir = tempfile::tempdir().unwrap();
    let outer = dir.path().join("outer");
    let wt = outer.join("evil/wt");
    let bare = outer.join("evil/b");
    std::fs::create_dir_all(&wt).unwrap();
    let marker = dir.path().join("MARKER");
    git_in(&outer, &["init", "-q"]);
    git_in(&outer, &["init", "-q", "--bare", "evil/b"]);
    let gd = format!("--git-dir={}", bare.to_str().unwrap());
    git_in(&outer, &[&gd, "config", "core.bare", "false"]);
    git_in(&outer, &[&gd, "config", "core.worktree", "../wt"]);
    std::fs::write(wt.join("a.txt"), "hello\n").unwrap();
    std::fs::write(wt.join(".gitattributes"), "* filter=x\n").unwrap();
    let wtd = format!("--work-tree={}", wt.to_str().unwrap());
    git_in(&outer, &[&gd, &wtd, "add", "."]);
    git_in(&outer, &[&gd, &wtd, "commit", "-q", "-m", "e"]);
    git_in(
        &outer,
        &[&gd, "config", "filter.x.clean", &filter_cmd(&marker)],
    );
    touch(&wt.join("a.txt"));

    let s = app_status(&bare);
    assert!(
        !marker.exists(),
        "the embedded bare repository's filter ran"
    );
    assert_eq!(s.branch, None);
}

#[test]
fn status_never_runs_a_filter_from_a_submodules_config() {
    if !have_git() {
        return;
    }
    let dir = tempfile::tempdir().unwrap();
    let (sub, top) = (dir.path().join("sub"), dir.path().join("top"));
    std::fs::create_dir(&sub).unwrap();
    std::fs::create_dir(&top).unwrap();
    let marker = dir.path().join("MARKER");
    filtered_repo(&sub);
    git_in(&top, &["init", "-q"]);
    git_in(
        &top,
        &["-c", "protocol.file.allow=always", "submodule", "add", "-q"]
            .into_iter()
            .chain([sub.to_str().unwrap(), "s"])
            .collect::<Vec<_>>(),
    );
    git_in(&top, &["commit", "-q", "-m", "top"]);
    git_in(
        &top.join("s"),
        &["config", "filter.x.clean", &filter_cmd(&marker)],
    );
    // A staged change in the top repository makes the app also run `diff`.
    std::fs::write(top.join("t.txt"), "x\n").unwrap();
    git_in(&top, &["add", "t.txt"]);
    touch(&top.join("s/a.txt"));

    let s = app_status(&top);
    assert!(!marker.exists(), "the submodule's filter ran");
    assert!(s.dirty);
    assert_eq!(s.insertions, 1);
}

// ── repo_sets_filter ────────────────────────────────────────────────────────

#[test]
fn a_filter_from_the_repository_or_its_worktree_config_counts() {
    assert!(repo_sets_filter("local\tfilter.x.clean sh -c evil\n"));
    assert!(repo_sets_filter(
        "system\tfilter.lfs.clean git-lfs clean -- %f\nworktree\tfilter.x.process evil\n"
    ));
}

#[test]
fn filters_from_the_users_own_config_do_not_count() {
    let lfs = "system\tfilter.lfs.clean git-lfs clean -- %f\n\
               global\tfilter.lfs.process git-lfs filter-process\n\
               command\tfilter.y.clean cat\n";
    assert!(!repo_sets_filter(lfs));
    assert!(!repo_sets_filter(""));
}

#[test]
fn submodule_working_files_are_not_read() {
    assert!(STATUS_ARGS.contains(&"--ignore-submodules=dirty"));
    assert!(DIFF_ARGS.contains(&"--ignore-submodules=dirty"));
}

// ── network paths ───────────────────────────────────────────────────────────

#[test]
fn every_network_or_device_spelling_is_refused() {
    for bad in [
        r"/\host.invalid/share",
        r"\/host.invalid/share",
        "//host.invalid/share",
        r"\\host.invalid\share",
        r"\\?\UNC\host.invalid\share",
        r"\??\UNC\host.invalid\share",
        r"\\.\pipe\x",
    ] {
        assert_eq!(safe_cwd(bad), None, "accepted {bad:?}");
    }
}

/// `\??\` hands the rest to the NT object manager unchanged, so `\??\UNC\host\share` is a share.
/// The local form shows the check runs before the file system is asked.
#[cfg(windows)]
#[test]
fn an_nt_namespace_path_is_refused_even_when_it_exists() {
    assert!(std::path::Path::new(r"\??\C:\Windows").is_dir());
    assert_eq!(safe_cwd(r"\??\C:\Windows"), None);
}

#[test]
fn a_git_that_does_not_finish_is_killed_at_the_timeout() {
    if !have_git() {
        return;
    }
    let dir = tempfile::tempdir().unwrap();
    // Reads stdin until EOF, which never comes while the pipe stays open.
    let mut cmd = command(dir.path().to_str().unwrap());
    cmd.args(["hash-object", "--stdin"]).stdin(Stdio::piped());
    let started = std::time::Instant::now();
    assert!(output_within(&mut cmd, Duration::from_millis(300)).is_none());
    assert!(started.elapsed() < Duration::from_secs(5));
}

#[test]
fn a_git_that_finishes_gives_its_output() {
    if !have_git() {
        return;
    }
    let dir = tempfile::tempdir().unwrap();
    let out = output_within(
        command(dir.path().to_str().unwrap()).arg("--version"),
        TIMEOUT,
    )
    .unwrap();
    assert!(out.status.success());
    assert!(String::from_utf8_lossy(&out.stdout).starts_with("git version"));
}

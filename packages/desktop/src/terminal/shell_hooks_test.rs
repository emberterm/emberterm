use std::path::{Path, PathBuf};

use super::*;

fn input<'a>(
    kind: ShellKind,
    args: &'a [String],
    restore: Option<&'a str>,
    exists: &'a dyn Fn(&Path) -> bool,
) -> HookInput<'a> {
    HookInput {
        kind,
        profile_args: args,
        profile_cwd: PathBuf::from("C:/Users/me"),
        restore_cwd: restore,
        restore_history: &[],
        nonce: None,
        inherited_prompt_command: false,
        inherited_ps0: false,
        inherited_wslenv: None,
        zsh_dir: None,
        inherited_zdotdir: None,
        login_by_default: false,
        dir_exists: exists,
    }
}

fn env<'a>(plan: &'a SpawnPlan, key: &str) -> Option<&'a str> {
    plan.env
        .iter()
        .find(|(k, _)| k == key)
        .map(|(_, v)| v.as_str())
}

#[test]
fn detects_kinds() {
    assert_eq!(
        shell_kind(r"C:\Program Files\Git\bin\bash.exe"),
        ShellKind::Bash
    );
    assert_eq!(shell_kind("wsl.exe"), ShellKind::Wsl);
    assert_eq!(shell_kind("PWSH.EXE"), ShellKind::Pwsh);
    assert_eq!(shell_kind("powershell.exe"), ShellKind::Pwsh);
    assert_eq!(shell_kind("cmd.exe"), ShellKind::Other);
    assert_eq!(shell_kind("/bin/zsh"), ShellKind::Zsh);
    assert_eq!(shell_kind("/opt/homebrew/bin/zsh"), ShellKind::Zsh);
    // dash and other plain sh have no PROMPT_COMMAND: nothing would run the hook or unset its env.
    assert_eq!(shell_kind("/bin/sh"), ShellKind::Other);
}

#[test]
fn msys_paths_convert_to_windows() {
    assert_eq!(
        msys_to_windows("/d/code/api").as_deref(),
        Some("D:/code/api")
    );
    assert_eq!(msys_to_windows("/c").as_deref(), Some("C:/"));
    assert_eq!(msys_to_windows("/tmp/x"), None);
    assert_eq!(msys_to_windows("D:/x"), None);
}

#[test]
fn bash_gets_osc7_hook_and_restored_dir() {
    let yes = |_: &Path| true;
    let plan = prepare(&input(ShellKind::Bash, &[], Some("/d/code/api"), &yes));
    assert!(env(&plan, "PROMPT_COMMAND")
        .unwrap()
        .contains("]7;file://localhost%s"));
    if cfg!(windows) {
        assert_eq!(plan.cwd, PathBuf::from("D:/code/api"));
    }
}

#[test]
fn bash_respects_inherited_prompt_command() {
    let yes = |_: &Path| true;
    let mut i = input(ShellKind::Bash, &[], None, &yes);
    i.inherited_prompt_command = true;
    assert!(env(&prepare(&i), "PROMPT_COMMAND").is_none());
}

#[test]
fn missing_restore_dir_falls_back_to_profile_cwd() {
    let no = |_: &Path| false;
    let plan = prepare(&input(ShellKind::Pwsh, &[], Some("D:/gone"), &no));
    assert_eq!(plan.cwd, PathBuf::from("C:/Users/me"));
}

#[test]
fn wsl_forwards_hook_and_restore_dir_via_wslenv() {
    let yes = |_: &Path| true;
    let mut i = input(ShellKind::Wsl, &[], Some("/home/me/api"), &yes);
    i.inherited_wslenv = Some("USERPROFILE/p");
    let plan = prepare(&i);
    assert_eq!(env(&plan, "EMBER_CWD"), Some("/home/me/api"));
    let pc = env(&plan, "PROMPT_COMMAND").unwrap();
    assert!(pc.starts_with("__ember_s=$?; [ -n \"$EMBER_CWD\" ]"));
    assert!(pc.contains("]7;file://localhost%s"));
    assert_eq!(
        env(&plan, "WSLENV"),
        Some("USERPROFILE/p:PROMPT_COMMAND/u:PS0/u:EMBER_CWD/u")
    );
    assert_eq!(plan.cwd, PathBuf::from("C:/Users/me"));
}

#[test]
fn wsl_without_restore_sets_no_ember_cwd() {
    let yes = |_: &Path| true;
    let plan = prepare(&input(ShellKind::Wsl, &[], None, &yes));
    assert!(env(&plan, "EMBER_CWD").is_none());
}

#[test]
fn merge_wslenv_does_not_duplicate() {
    assert_eq!(
        merge_wslenv(
            Some("PROMPT_COMMAND/u"),
            &["PROMPT_COMMAND/u", "EMBER_CWD/u"]
        ),
        "PROMPT_COMMAND/u:EMBER_CWD/u"
    );
    assert_eq!(merge_wslenv(None, &["A/u"]), "A/u");
    assert_eq!(merge_wslenv(Some(""), &["A/u"]), "A/u");
}

#[test]
fn pwsh_gets_encoded_hook() {
    let yes = |_: &Path| true;
    let args = vec!["-NoLogo".to_string()];
    let plan = prepare(&input(ShellKind::Pwsh, &args, Some("D:/code"), &yes));
    assert_eq!(&plan.args[..3], &["-NoLogo", "-NoExit", "-EncodedCommand"]);
    let decoded = decode_utf16le_base64(&plan.args[3]);
    assert!(decoded.contains("]7;file://localhost/"));
    assert!(decoded.contains("$global:__ember_prompt"));
    assert_eq!(plan.cwd, PathBuf::from("D:/code"));
}

#[test]
fn pwsh_hook_skipped_when_profile_has_command() {
    let yes = |_: &Path| true;
    let args = vec!["-Command".to_string(), "Get-Date".to_string()];
    let plan = prepare(&input(ShellKind::Pwsh, &args, None, &yes));
    assert_eq!(plan.args, args);
}

#[test]
fn pwsh_does_not_duplicate_noexit() {
    let yes = |_: &Path| true;
    let args = vec!["-NoExit".to_string()];
    let plan = prepare(&input(ShellKind::Pwsh, &args, None, &yes));
    assert_eq!(
        plan.args
            .iter()
            .filter(|a| a.eq_ignore_ascii_case("-noexit"))
            .count(),
        1
    );
}

#[test]
fn other_shells_get_nothing() {
    let yes = |_: &Path| true;
    let plan = prepare(&input(ShellKind::Other, &[], Some("D:/x"), &yes));
    assert!(plan.env.is_empty());
    assert_eq!(plan.cwd, PathBuf::from("C:/Users/me"));
}

#[test]
fn bash_hook_escapes_percent_and_control_chars_and_keeps_status() {
    let yes = |_: &Path| true;
    let plan = prepare(&input(ShellKind::Bash, &[], None, &yes));
    let pc = env(&plan, "PROMPT_COMMAND").unwrap();
    // `%` must be encoded so a folder literally named "a%20b" round-trips,
    // ESC/BEL must not be able to end the OSC early, and `$?` must survive
    // for whatever the user appends after the hook.
    assert!(pc.contains("${PWD//%/%25}"), "{pc}");
    assert!(pc.contains("%1B") && pc.contains("%07"), "{pc}");
    assert!(pc.contains("%23") && pc.contains("%3F"), "{pc}");
    assert!(
        pc.starts_with("__ember_s=$?;") && pc.contains("return $s"),
        "{pc}"
    );
}

#[test]
fn pwsh_hook_percent_encodes_the_path_as_ascii() {
    let yes = |_: &Path| true;
    let plan = prepare(&input(ShellKind::Pwsh, &[], None, &yes));
    let decoded = decode_utf16le_base64(&plan.args[2]);
    assert!(decoded.contains("EscapeDataString"), "{decoded}");
}

#[test]
fn pwsh_hook_runs_the_original_prompt_before_touching_status() {
    let yes = |_: &Path| true;
    let plan = prepare(&input(ShellKind::Pwsh, &[], None, &yes));
    let decoded = decode_utf16le_base64(&plan.args[2]);
    let original = decoded
        .find("$o = & $global:__ember_prompt")
        .expect("calls original first");
    let write = decoded.find("[Console]::Write").unwrap();
    assert!(original < write, "{decoded}");
}

#[test]
fn pwsh_hook_marks_prompt_start_without_touching_busy_state() {
    let yes = |_: &Path| true;
    let plan = prepare(&input(ShellKind::Pwsh, &[], None, &yes));
    let decoded = decode_utf16le_base64(&plan.args[2]);
    // 133;A means "idle" to the app and would stop pwsh using the process-tree busy check.
    for busy_mark in ["133;A", "133;C", "133;D"] {
        assert!(!decoded.contains(busy_mark), "{busy_mark} in {decoded}");
    }
    let mark = decoded.find("133;ember-prompt").expect("prompt mark");
    let original = decoded.find("$o = & $global:__ember_prompt").unwrap();
    assert!(
        original < mark,
        "the original prompt must run first so $? is intact: {decoded}"
    );
}

fn decode_utf16le_base64(s: &str) -> String {
    use base64::Engine;
    let bytes = base64::engine::general_purpose::STANDARD.decode(s).unwrap();
    let units: Vec<u16> = bytes
        .chunks(2)
        .map(|c| u16::from_le_bytes([c[0], c[1]]))
        .collect();
    String::from_utf16(&units).unwrap()
}

#[test]
fn bash_announces_command_start_and_prompt_for_busy_detection() {
    let yes = |_: &Path| true;
    let plan = prepare(&input(ShellKind::Bash, &[], None, &yes));
    // PS0 is printed right before each command runs; the prompt hook runs when it returns.
    assert!(env(&plan, "PS0").unwrap().contains("133;C"));
    assert!(env(&plan, "PROMPT_COMMAND").unwrap().contains("133;A"));
}

#[test]
fn bash_keeps_a_ps0_the_user_already_has() {
    let yes = |_: &Path| true;
    let mut i = input(ShellKind::Bash, &[], None, &yes);
    i.inherited_ps0 = true;
    assert!(env(&prepare(&i), "PS0").is_none());
}

#[test]
fn wsl_forwards_ps0_too() {
    let yes = |_: &Path| true;
    let plan = prepare(&input(ShellKind::Wsl, &[], None, &yes));
    assert!(env(&plan, "PS0").unwrap().contains("133;C"));
    assert!(env(&plan, "WSLENV").unwrap().contains("PS0/u"));
}

fn hist(items: &[&str]) -> Vec<String> {
    items.iter().map(|s| s.to_string()).collect()
}

#[test]
fn bash_sets_ember_hist_joined_by_newline() {
    let yes = |_: &Path| true;
    let h = hist(&["ls", "git status"]);
    let mut i = input(ShellKind::Bash, &[], None, &yes);
    i.restore_history = &h;
    assert_eq!(env(&prepare(&i), "EMBER_HIST"), Some("ls\ngit status"));
}

#[test]
fn empty_history_sets_no_env() {
    let yes = |_: &Path| true;
    for kind in [ShellKind::Bash, ShellKind::Wsl, ShellKind::Pwsh] {
        assert!(env(&prepare(&input(kind, &[], None, &yes)), "EMBER_HIST").is_none());
    }
}

#[test]
fn history_lines_with_newlines_are_dropped() {
    let yes = |_: &Path| true;
    let h = hist(&["a\nb", "", "c\rd", "ok"]);
    let mut i = input(ShellKind::Bash, &[], None, &yes);
    i.restore_history = &h;
    assert_eq!(env(&prepare(&i), "EMBER_HIST"), Some("ok"));
}

#[test]
fn wsl_forwards_ember_hist() {
    let yes = |_: &Path| true;
    let h = hist(&["ls"]);
    let mut i = input(ShellKind::Wsl, &[], None, &yes);
    i.restore_history = &h;
    let plan = prepare(&i);
    assert_eq!(env(&plan, "EMBER_HIST"), Some("ls"));
    assert!(env(&plan, "WSLENV").unwrap().contains("EMBER_HIST/u"));
}

#[test]
fn pwsh_sets_ember_hist() {
    let yes = |_: &Path| true;
    let h = hist(&["ls"]);
    let mut i = input(ShellKind::Pwsh, &[], None, &yes);
    i.restore_history = &h;
    assert_eq!(env(&prepare(&i), "EMBER_HIST"), Some("ls"));
}

#[test]
fn other_shell_sets_no_ember_hist() {
    let yes = |_: &Path| true;
    let h = hist(&["ls"]);
    let mut i = input(ShellKind::Other, &[], None, &yes);
    i.restore_history = &h;
    assert!(env(&prepare(&i), "EMBER_HIST").is_none());
}

#[test]
fn hooks_emit_command_marks() {
    let yes = |_: &Path| true;
    let bash = prepare(&input(ShellKind::Bash, &[], None, &yes));
    assert!(env(&bash, "PROMPT_COMMAND").unwrap().contains("133;E;"));
    let pwsh = prepare(&input(ShellKind::Pwsh, &[], None, &yes));
    assert!(decode_utf16le_base64(&pwsh.args[2]).contains("133;E;"));
}

/// A token made at run time, like the real one (random per session), not a literal in the source.
pub(crate) fn test_nonce() -> String {
    format!("n{}", std::process::id())
}

fn with_nonce<'a>(mut i: HookInput<'a>, nonce: &'a str, hist: &'a [String]) -> HookInput<'a> {
    i.nonce = Some(nonce);
    i.restore_history = hist;
    i
}

#[test]
fn nonce_and_history_are_set_where_the_hook_is_installed() {
    let yes = |_: &Path| true;
    let h = hist(&["ls"]);
    let tok = test_nonce();
    for kind in [ShellKind::Bash, ShellKind::Wsl, ShellKind::Pwsh] {
        let plan = prepare(&with_nonce(input(kind, &[], None, &yes), &tok, &h));
        assert_eq!(env(&plan, "EMBER_NONCE"), Some(tok.as_str()), "{kind:?}");
        assert_eq!(env(&plan, "EMBER_HIST"), Some("ls"), "{kind:?}");
    }
    let wsl = prepare(&with_nonce(
        input(ShellKind::Wsl, &[], None, &yes),
        &tok,
        &h,
    ));
    assert!(env(&wsl, "WSLENV").unwrap().contains("EMBER_NONCE/u"));
}

#[test]
fn invalid_or_missing_nonce_sets_no_env() {
    let yes = |_: &Path| true;
    let none = prepare(&input(ShellKind::Bash, &[], None, &yes));
    assert!(env(&none, "EMBER_NONCE").is_none());
    // Each value breaks one rule: empty, a `;`, a space, longer than 64.
    let tok = test_nonce();
    let invalid = [
        String::new(),
        format!("{tok};x"),
        format!("{tok} y"),
        tok.repeat(65),
    ];
    for bad in &invalid {
        let plan = prepare(&with_nonce(
            input(ShellKind::Bash, &[], None, &yes),
            bad,
            &[],
        ));
        assert!(env(&plan, "EMBER_NONCE").is_none(), "{bad:?}");
    }
}

#[test]
fn bash_with_inherited_prompt_command_gets_no_hook_env() {
    let yes = |_: &Path| true;
    let h = hist(&["ls"]);
    let tok = test_nonce();
    let mut i = with_nonce(input(ShellKind::Bash, &[], None, &yes), &tok, &h);
    i.inherited_prompt_command = true;
    let plan = prepare(&i);
    // Nothing would unset these, so they must not leak into every child process.
    assert!(env(&plan, "EMBER_HIST").is_none());
    assert!(env(&plan, "EMBER_NONCE").is_none());
}

#[test]
fn pwsh_running_a_command_or_file_gets_no_hook_env() {
    let yes = |_: &Path| true;
    let h = hist(&["ls"]);
    let args = vec!["-Command".to_string(), "x".to_string()];
    let tok = test_nonce();
    let plan = prepare(&with_nonce(
        input(ShellKind::Pwsh, &args, None, &yes),
        &tok,
        &h,
    ));
    assert!(env(&plan, "EMBER_HIST").is_none());
    assert!(env(&plan, "EMBER_NONCE").is_none());
}

#[test]
fn restored_history_keeps_only_the_newest_ten_short_lines() {
    let yes = |_: &Path| true;
    let many: Vec<String> = (0..15).map(|n| format!("c{n}")).collect();
    let mut i = input(ShellKind::Bash, &[], None, &yes);
    i.restore_history = &many;
    let value = env(&prepare(&i), "EMBER_HIST").unwrap().to_string();
    assert_eq!(value.lines().count(), 10);
    assert!(value.starts_with("c5\n") && value.ends_with("c14"));

    let long = vec!["x".repeat(1001), "ok".to_string()];
    i.restore_history = &long;
    assert_eq!(env(&prepare(&i), "EMBER_HIST"), Some("ok"));
}

/// A real bash for the end-to-end test. On Windows `bash` on PATH is usually the WSL launcher, which
/// is not the shell this hook runs in, so only Git Bash is used there.
pub(crate) fn test_bash() -> Option<std::path::PathBuf> {
    let path = if cfg!(windows) {
        std::path::PathBuf::from(r"C:\Program Files\Git\bin\bash.exe")
    } else {
        std::path::PathBuf::from("bash")
    };
    std::process::Command::new(&path)
        .arg("--version")
        .output()
        .is_ok()
        .then_some(path)
}

/// Runs the real bash hook in an interactive bash; skipped where bash is not installed.
#[test]
fn bash_hook_end_to_end() {
    use std::io::Write;
    use std::process::{Command, Stdio};
    let Some(bash) = test_bash() else { return };
    let dir = tempfile::tempdir().unwrap();
    let hist_file = dir.path().join("hist");
    let tok = test_nonce();
    let mut child = Command::new(&bash)
        .args(["--norc", "--noprofile", "-i"])
        .env("PROMPT_COMMAND", bash_hook::PROMPT_COMMAND)
        .env("EMBER_HIST", "-n x\necho $HOME `id`")
        .env("EMBER_NONCE", &tok)
        .env("HISTFILE", hist_file.to_string_lossy().replace('\\', "/"))
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .unwrap();
    child
        .stdin
        .take()
        .unwrap()
        .write_all(b"history\n hidden\necho 'a;b%c'\n\necho x\nexit\n")
        .unwrap();
    let out = String::from_utf8_lossy(&child.wait_with_output().unwrap().stdout).into_owned();

    // Seeded lines are literal history entries, never executed or expanded.
    assert!(
        out.contains("-n x") && out.contains("echo $HOME `id`"),
        "{out}"
    );
    // The command is encoded and carries the nonce; a leading space survives so the app can drop it.
    assert!(
        out.contains(&format!("133;E;{tok};echo 'a%3Bb%25c'")),
        "{out}"
    );
    assert!(out.contains(&format!("133;E;{tok}; hidden")), "{out}");
    // history, hidden, echo a;b, echo x: not the seeds, not an empty Enter.
    assert_eq!(out.matches("133;E;").count(), 4, "{out}");
    // Seeds stay in memory but are not appended to the user's history file on exit.
    let saved = std::fs::read_to_string(&hist_file).unwrap_or_default();
    assert!(
        saved.contains("echo x"),
        "bash did not save history: {saved:?}"
    );
    // bash 3.2 (macOS /bin/bash) has no way to mark seeded lines as saved, so it writes them back.
    if bash_major(&bash) >= 4 {
        assert!(!saved.contains("echo $HOME"), "{saved:?}");
    }
}

/// A folder name with `#`, `?`, `%`, CR or LF; encoded, it must read back as a `file:` URL path.
const URL_HOSTILE_PWD: &str = "/t/a#b?c%d\ne\rf";
const URL_HOSTILE_ENCODED: &str = "]7;file://localhost/t/a%23b%3Fc%25d%0Ae%0Df\x1b";

/// `#` would start a URL fragment and `?` a query, and CR/LF would be dropped from the OSC string,
/// so the folder is encoded as a URL path, not only protected from ending the sequence.
#[test]
fn bash_hook_encodes_the_folder_as_a_url_path() {
    use std::process::Command;
    let Some(bash) = test_bash() else { return };
    let out = Command::new(&bash)
        .args([
            "--norc",
            "--noprofile",
            "-c",
            r#"eval "$PROMPT_COMMAND"; PWD=$EMBER_TEST_PWD; __ember_osc7"#,
        ])
        .env("PROMPT_COMMAND", bash_hook::PROMPT_COMMAND)
        .env("EMBER_TEST_PWD", URL_HOSTILE_PWD)
        .output()
        .unwrap();
    let out = String::from_utf8_lossy(&out.stdout);
    assert!(out.contains(URL_HOSTILE_ENCODED), "{out:?}");
}

/// Same as the bash case; skipped where zsh is not installed (Windows).
#[test]
fn zsh_hook_encodes_the_folder_as_a_url_path() {
    use std::io::Write;
    use std::process::{Command, Stdio};
    if Command::new("zsh").arg("--version").output().is_err() {
        return;
    }
    let tmp = tempfile::tempdir().unwrap();
    let hook = super::zsh_hook::write_dir(&tmp.path().join("cache")).unwrap();
    let mut child = Command::new("zsh")
        .args(["-f", "-i", "+Z"])
        .env("EMBER_TEST_PWD", URL_HOSTILE_PWD)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .unwrap();
    let script = format!(
        "source '{}'; PWD=$EMBER_TEST_PWD; __ember_precmd; exit\n",
        hook.join(".zshenv").display()
    );
    child
        .stdin
        .take()
        .unwrap()
        .write_all(script.as_bytes())
        .unwrap();
    let out = String::from_utf8_lossy(&child.wait_with_output().unwrap().stdout).into_owned();
    assert!(out.contains(URL_HOSTILE_ENCODED), "{out:?}");
}

pub(crate) fn bash_major(bash: &std::path::Path) -> u32 {
    let out = std::process::Command::new(bash)
        .args(["-c", "echo ${BASH_VERSINFO[0]}"])
        .output()
        .unwrap();
    String::from_utf8_lossy(&out.stdout)
        .trim()
        .parse()
        .unwrap_or(0)
}

/// Every spelling Windows opens as a network share or a device. `.invalid` never resolves.
const NETWORK: [&str; 7] = [
    r"/\host.invalid/share",
    r"\/host.invalid/share",
    "//host.invalid/share",
    r"\\host.invalid\share",
    r"\\?\UNC\host.invalid\share",
    r"\??\UNC\host.invalid\share",
    r"\\.\pipe\x",
];

#[test]
fn a_saved_network_folder_is_refused_before_touching_the_file_system() {
    let never = |p: &Path| -> bool { panic!("dir_exists ran on {}", p.display()) };
    for dir in NETWORK {
        for kind in [ShellKind::Pwsh, ShellKind::Bash] {
            let plan = prepare(&input(kind, &[], Some(dir), &never));
            assert_eq!(plan.cwd, PathBuf::from("C:/Users/me"), "{kind:?} {dir:?}");
        }
    }
}

#[test]
fn a_saved_drive_folder_is_still_restored() {
    let yes = |_: &Path| true;
    for dir in ["D:/code", r"D:\code", "C:/"] {
        let plan = prepare(&input(ShellKind::Pwsh, &[], Some(dir), &yes));
        assert_eq!(plan.cwd, PathBuf::from(dir));
    }
}

// ── zsh ──────────────────────────────────────────────────────────────────────

const ZDIR: &str = "/Users/me/Library/Caches/ember/zsh";

fn zsh<'a>(args: &'a [String], exists: &'a dyn Fn(&Path) -> bool) -> HookInput<'a> {
    let mut i = input(ShellKind::Zsh, args, None, exists);
    i.zsh_dir = Some(Path::new(ZDIR));
    i
}

#[test]
fn zsh_gets_its_hook_through_zdotdir_with_nonce_and_history() {
    let yes = |_: &Path| true;
    let h = hist(&["ls", "git status"]);
    let tok = test_nonce();
    let plan = prepare(&with_nonce(zsh(&[], &yes), &tok, &h));
    assert_eq!(env(&plan, "ZDOTDIR"), Some(ZDIR));
    assert_eq!(env(&plan, "EMBER_NONCE"), Some(tok.as_str()));
    assert_eq!(env(&plan, "EMBER_HIST"), Some("ls\ngit status"));
    // zsh ignores these; the bash hook must not be passed along.
    assert!(env(&plan, "PROMPT_COMMAND").is_none());
    assert!(env(&plan, "PS0").is_none());
    // No ZDOTDIR of the user's own to give back.
    assert!(env(&plan, "EMBER_ZDOTDIR").is_none());
}

#[test]
fn zsh_gives_back_a_zdotdir_the_user_set() {
    let yes = |_: &Path| true;
    let mut i = zsh(&[], &yes);
    i.inherited_zdotdir = Some("/Users/me/.config/zsh");
    let plan = prepare(&i);
    assert_eq!(env(&plan, "ZDOTDIR"), Some(ZDIR));
    assert_eq!(env(&plan, "EMBER_ZDOTDIR"), Some("/Users/me/.config/zsh"));
}

#[test]
fn zsh_restores_the_saved_folder() {
    let yes = |_: &Path| true;
    let saved = if cfg!(windows) {
        "/d/code/api"
    } else {
        "/Users/me/code/api"
    };
    let mut i = zsh(&[], &yes);
    i.restore_cwd = Some(saved);
    let want = if cfg!(windows) { "D:/code/api" } else { saved };
    assert_eq!(prepare(&i).cwd, PathBuf::from(want));
}

#[test]
fn zsh_without_a_hook_folder_gets_no_hook_env() {
    let yes = |_: &Path| true;
    let h = hist(&["ls"]);
    let tok = test_nonce();
    let plan = prepare(&with_nonce(
        input(ShellKind::Zsh, &[], None, &yes),
        &tok,
        &h,
    ));
    assert!(plan.env.is_empty(), "{:?}", plan.env);
}

#[test]
fn zsh_told_to_skip_startup_files_gets_no_hook_env() {
    let yes = |_: &Path| true;
    let h = hist(&["ls"]);
    let tok = test_nonce();
    for flag in ["-f", "--no-rcs", "-if", "--no_rcs"] {
        let args = vec![flag.to_string()];
        let plan = prepare(&with_nonce(zsh(&args, &yes), &tok, &h));
        // zsh would not read our .zshenv, so nothing would unset these.
        assert!(plan.env.is_empty(), "{flag}: {:?}", plan.env);
    }
    let args = vec!["-l".to_string(), "--login".to_string()];
    assert!(env(&prepare(&zsh(&args, &yes)), "ZDOTDIR").is_some());
}

#[test]
fn sh_gets_no_hook_env() {
    let yes = |_: &Path| true;
    let h = hist(&["ls"]);
    let tok = test_nonce();
    let plan = prepare(&with_nonce(
        input(shell_kind("/bin/sh"), &[], None, &yes),
        &tok,
        &h,
    ));
    assert!(plan.env.is_empty(), "{:?}", plan.env);
}

#[test]
fn macos_starts_zsh_and_bash_as_login_shells_when_the_profile_has_no_args() {
    let yes = |_: &Path| true;
    for kind in [ShellKind::Zsh, ShellKind::Bash] {
        let mut i = input(kind, &[], None, &yes);
        i.login_by_default = true;
        assert_eq!(prepare(&i).args, vec!["-l".to_string()], "{kind:?}");
        i.login_by_default = false;
        assert!(prepare(&i).args.is_empty(), "{kind:?}");
    }
    // Args the user chose are left alone.
    let args = vec!["-i".to_string()];
    let mut i = input(ShellKind::Zsh, &args, None, &yes);
    i.login_by_default = true;
    assert_eq!(prepare(&i).args, args);
    let mut i = input(ShellKind::Other, &[], None, &yes);
    i.login_by_default = true;
    assert!(prepare(&i).args.is_empty());
}

#[test]
fn zsh_hook_gives_back_zdotdir_and_loads_the_users_zshenv_first() {
    let s = super::zsh_hook::ZSH_ENV;
    let give_back = s.find("ZDOTDIR=$EMBER_ZDOTDIR").expect(s);
    let unset = s.find("unset ZDOTDIR").expect(s);
    let user = s.find("${ZDOTDIR:-$HOME}/.zshenv").expect(s);
    assert!(give_back < user && unset < user, "{s}");
    // The secrets leave the environment before any of the user's files run.
    let drop_env = s.find("unset EMBER_NONCE EMBER_HIST").expect(s);
    assert!(drop_env < user, "{s}");
}

#[test]
fn zsh_hook_reports_folder_prompt_command_start_and_command() {
    let s = super::zsh_hook::ZSH_ENV;
    assert!(s.contains("add-zsh-hook precmd __ember_precmd"), "{s}");
    assert!(s.contains("add-zsh-hook preexec __ember_preexec"), "{s}");
    assert!(
        s.contains(r"\033]7;file://localhost%s\033\\\033]133;A\033\\"),
        "{s}"
    );
    assert!(s.contains(r"\033]133;C\033\\"), "{s}");
    assert!(s.contains(r"\033]133;E;%s;%s\033\\"), "{s}");
    // Same encoding as the bash hook: a folder or command cannot end the sequence early.
    for enc in ["%25", "%23", "%3F", "%1B", "%07", "%3B", "%0D", "%0A"] {
        assert!(s.contains(enc), "{enc}: {s}");
    }
}

#[test]
fn zsh_hook_folder_is_written_once_and_kept_private() {
    let base = tempfile::tempdir().unwrap();
    let dir = super::zsh_hook::write_dir(base.path()).unwrap();
    let file = dir.join(".zshenv");
    assert_eq!(
        std::fs::read_to_string(&file).unwrap(),
        super::zsh_hook::ZSH_ENV
    );
    // A stale or edited copy is replaced.
    std::fs::write(&file, "echo stale").unwrap();
    super::zsh_hook::write_dir(base.path()).unwrap();
    assert_eq!(
        std::fs::read_to_string(&file).unwrap(),
        super::zsh_hook::ZSH_ENV
    );
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let mode = std::fs::metadata(&dir).unwrap().permissions().mode();
        assert_eq!(mode & 0o777, 0o700);
    }
}

/// Runs the real zsh hook in an interactive zsh; skipped where zsh is not installed (Windows).
#[test]
fn zsh_hook_end_to_end() {
    use std::io::Write;
    use std::process::{Command, Stdio};
    if Command::new("zsh").arg("--version").output().is_err() {
        return;
    }
    let tmp = tempfile::tempdir().unwrap();
    let hook = super::zsh_hook::write_dir(&tmp.path().join("cache")).unwrap();
    // The user keeps their startup files in their own ZDOTDIR.
    let home = tmp.path().join("home");
    let own = tmp.path().join("own");
    std::fs::create_dir_all(&home).unwrap();
    std::fs::create_dir_all(&own).unwrap();
    std::fs::write(own.join(".zshenv"), "print -r -- user-zshenv\n").unwrap();
    std::fs::write(
        own.join(".zshrc"),
        "print -r -- user-zshrc\nHISTFILE=$ZDOTDIR/hist\nHISTSIZE=100\nSAVEHIST=100\n",
    )
    .unwrap();
    let tok = test_nonce();
    // `+Z`: no line editor, which would read from the terminal instead of stdin.
    let mut child = Command::new("zsh")
        .args(["-i", "+Z"])
        .env("HOME", &home)
        .env("ZDOTDIR", &hook)
        .env("EMBER_ZDOTDIR", &own)
        .env("EMBER_HIST", "-n x\necho $HOME `id`")
        .env("EMBER_NONCE", &tok)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .unwrap();
    child
        .stdin
        .take()
        .unwrap()
        .write_all(b"fc -ln 1\n hidden\necho 'a;b%c'\n\nprint -r -- \"leak=[$(env | grep '^EMBER_')] z=$ZDOTDIR\"\nexit\n")
        .unwrap();
    let out = String::from_utf8_lossy(&child.wait_with_output().unwrap().stdout).into_owned();

    // The user's own files ran, from their own ZDOTDIR, which is given back to them.
    assert!(
        out.contains("user-zshenv") && out.contains("user-zshrc"),
        "{out}"
    );
    let own = own.to_string_lossy();
    assert!(out.contains(&format!("z={own}")), "{out}");
    // Seeded lines are literal history entries, never executed or expanded.
    assert!(
        out.contains("-n x") && out.contains("echo $HOME `id`"),
        "{out}"
    );
    assert!(
        out.contains("]7;file://localhost") && out.contains("]133;A"),
        "{out}"
    );
    assert!(out.contains("]133;C"), "{out}");
    // The command is encoded and carries the nonce; a leading space survives so the app can drop it.
    assert!(
        out.contains(&format!("133;E;{tok};echo 'a%3Bb%25c'")),
        "{out}"
    );
    assert!(out.contains(&format!("133;E;{tok}; hidden")), "{out}");
    // fc, hidden, echo, print: not the seeds, not an empty Enter. `exit` never reaches a prompt.
    assert_eq!(out.matches("133;E;").count(), 4, "{out}");
    // Neither the nonce nor the history is passed on to programs the shell starts.
    assert!(out.contains("leak=[]"), "{out}");
}

/// Skipped where zsh is not installed (Windows).
#[test]
fn zsh_reports_the_exit_code_of_each_command() {
    use std::io::Write;
    use std::process::{Command, Stdio};
    if Command::new("zsh").arg("--version").output().is_err() {
        return;
    }
    let tmp = tempfile::tempdir().unwrap();
    let hook = super::zsh_hook::write_dir(&tmp.path().join("cache")).unwrap();
    let tok = test_nonce();
    let mut child = Command::new("zsh")
        .args(["-i", "+Z"])
        .env("HOME", tmp.path())
        .env("ZDOTDIR", &hook)
        .env("EMBER_NONCE", &tok)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .unwrap();
    child
        .stdin
        .take()
        .unwrap()
        .write_all(b"\ntrue\nfalse\n\n(exit 42)\nsh -c 'kill -INT $$'\nexit\n")
        .unwrap();
    let out = String::from_utf8_lossy(&child.wait_with_output().unwrap().stdout).into_owned();
    let mark = format!("133;ember-done;{tok};");
    let codes: Vec<&str> = out
        .split(mark.as_str())
        .skip(1)
        .map(|rest| rest.split('\x1b').next().unwrap())
        .collect();
    assert_eq!(codes, ["0", "1", "42", "130"], "{out}");
}

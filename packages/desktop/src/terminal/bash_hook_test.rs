use std::io::Write;
use std::process::{Command, Stdio};

use super::*;
use crate::terminal::shell_hooks::tests::{bash_major, test_bash, test_nonce};

/// Types `input` into an interactive bash that runs the hook; `None` where bash is not installed.
fn run(prompt_command: &str, ps0: Option<&str>, input: &str) -> Option<String> {
    let mut cmd = Command::new(test_bash()?);
    cmd.args(["--norc", "--noprofile", "-i"])
        .env("PROMPT_COMMAND", prompt_command)
        .env("EMBER_NONCE", test_nonce())
        .env_remove("PS0")
        .env("HISTFILE", "/dev/null")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    if let Some(ps0) = ps0 {
        cmd.env("PS0", ps0);
    }
    let mut child = cmd.spawn().unwrap();
    let mut stdin = child.stdin.take().unwrap();
    stdin.write_all(input.as_bytes()).unwrap();
    drop(stdin);
    let out = child.wait_with_output().unwrap();
    // bash prints its prompts, PS0 included, on stderr.
    let all = [out.stdout, out.stderr].concat();
    Some(String::from_utf8_lossy(&all).into_owned())
}

/// The exit codes reported with this session's nonce, in order.
fn done_codes(out: &str) -> Vec<&str> {
    let mark = format!("133;ember-done;{};", test_nonce());
    out.split(mark.as_str())
        .skip(1)
        .map(|rest| rest.split('\x1b').next().unwrap())
        .collect()
}

#[test]
fn reports_the_exit_code_of_each_command() {
    let input = "true\nfalse\n(exit 42)\nsh -c 'kill -INT $$'\nexit\n";
    let Some(out) = run(PROMPT_COMMAND, Some(PS0), input) else {
        return;
    };
    assert_eq!(done_codes(&out), ["0", "1", "42", "130"], "{out}");
}

#[test]
fn an_empty_enter_reports_nothing() {
    let Some(out) = run(PROMPT_COMMAND, Some(PS0), "\nfalse\n\n\nexit\n") else {
        return;
    };
    assert_eq!(done_codes(&out), ["1"], "{out}");
}

/// Ubuntu's default `HISTCONTROL=ignoreboth` leaves repeated and space-prefixed commands out of
/// history, so the history number alone would miss them. A line of only
/// spaces runs nothing.
#[test]
fn reports_commands_the_history_leaves_out() {
    let Some(bash) = test_bash() else { return };
    if bash_major(&bash) < 5 {
        return; // PS0 needs 4.4
    }
    let input = "HISTCONTROL=ignoreboth\nfalse\nfalse\n (exit 3)\n   \nexit\n";
    let out = run(PROMPT_COMMAND, Some(PS0), input).unwrap();
    assert_eq!(done_codes(&out), ["0", "1", "1", "3"], "{out}");
}

/// bash before 4.4, or a user who set their own PS0: the history number shows that something ran.
#[test]
fn reports_without_our_ps0() {
    let Some(out) = run(PROMPT_COMMAND, None, "false\n\ntrue\nexit\n") else {
        return;
    };
    assert_eq!(done_codes(&out), ["1", "0"], "{out}");
}

#[test]
fn a_command_the_user_appended_sees_the_real_status() {
    let pc = format!("{PROMPT_COMMAND}; echo \"theirs=$?\"");
    let Some(out) = run(&pc, Some(PS0), "(exit 7)\nexit\n") else {
        return;
    };
    assert!(out.contains("theirs=7"), "{out}");
}

/// WSL restores the folder in the same `PROMPT_COMMAND`, which must not replace the status.
#[test]
fn wsl_reports_the_real_status() {
    let Some(out) = run(&wsl_prompt_command(), Some(PS0), "true\n(exit 5)\nexit\n") else {
        return;
    };
    assert_eq!(done_codes(&out), ["0", "5"], "{out}");
}

#[test]
fn ps0_prints_only_the_start_mark() {
    let Some(bash) = test_bash() else { return };
    if bash_major(&bash) < 5 {
        return; // PS0 needs 4.4
    }
    let out = run(PROMPT_COMMAND, Some(PS0), "echo hi\nexit\n").unwrap();
    assert!(out.contains("\x1b]133;C\x1b\\"), "{out:?}");
    assert!(!out.contains("PS1") && !out.contains("__ember"), "{out:?}");
}

/// starship keeps our hook and runs it from its own function, where an `if` has already reset `$?`.
#[test]
fn starship_users_get_the_real_status() {
    let starship = r#"starship_precmd() { STARSHIP_CMD_STATUS=$?; if [[ -n "${STARSHIP_PROMPT_COMMAND-}" ]]; then eval "$STARSHIP_PROMPT_COMMAND"; fi; }; STARSHIP_PROMPT_COMMAND=$PROMPT_COMMAND; PROMPT_COMMAND=starship_precmd"#;
    let input = format!("{starship}\ntrue\n(exit 6)\n\nexit\n");
    let Some(out) = run(PROMPT_COMMAND, Some(PS0), &input) else {
        return;
    };
    let codes = done_codes(&out);
    assert_eq!(codes[codes.len() - 2..], ["0", "6"], "{out}");
}

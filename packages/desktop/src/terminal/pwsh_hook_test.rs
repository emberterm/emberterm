use std::io::Write;
use std::process::{Command, Stdio};

use super::*;
use crate::terminal::shell_hooks::tests::test_nonce;

/// PSReadLine cannot read a pipe and would fill `$Error` with its own failures. The stubs keep the
/// hook's option calls from loading it again.
const NO_PSREADLINE: &str = "Remove-Module PSReadLine -ErrorAction Ignore
function Get-PSReadLineOption {}
function Set-PSReadLineOption {}";

/// Types `input` into each installed PowerShell after `setup` and the hook; `(name, stdout)`.
fn run(setup: &str, input: &str) -> Vec<(&'static str, String)> {
    ["pwsh", "powershell"]
        .into_iter()
        .filter_map(|shell| {
            let mut child = Command::new(shell)
                .args(["-NoLogo", "-NoProfile", "-NoExit", "-Command"])
                .arg(format!("{NO_PSREADLINE}\n{setup}\n{PROMPT}"))
                .env("EMBER_NONCE", test_nonce())
                .stdin(Stdio::piped())
                .stdout(Stdio::piped())
                .stderr(Stdio::null())
                .spawn()
                .ok()?;
            let mut stdin = child.stdin.take().unwrap();
            stdin.write_all(input.as_bytes()).unwrap();
            drop(stdin);
            let out = child.wait_with_output().unwrap().stdout;
            Some((shell, String::from_utf8_lossy(&out).into_owned()))
        })
        .collect()
}

/// `(exit code, duration in ms)` of each mark with this session's nonce, in order.
fn done(out: &str) -> Vec<(i64, u64)> {
    let mark = format!("133;ember-done;{};", test_nonce());
    out.split(mark.as_str())
        .skip(1)
        .map(|rest| {
            let (code, ms) = rest.split('\x1b').next().unwrap().split_once(';').unwrap();
            (code.parse().unwrap(), ms.parse().unwrap())
        })
        .collect()
}

fn codes(out: &str) -> Vec<i64> {
    done(out).into_iter().map(|(code, _)| code).collect()
}

fn native_exit(code: u8) -> String {
    if cfg!(windows) {
        format!("cmd /c exit {code}")
    } else {
        format!("sh -c 'exit {code}'")
    }
}

#[test]
fn reports_exit_codes_and_no_empty_enter() {
    let input = format!("\n$null\n{}\n\n{}\nexit\n", native_exit(3), native_exit(0));
    for (shell, out) in run("", &input) {
        assert_eq!(codes(&out), [0, 3, 0], "{shell}: {out}");
    }
}

/// A failing cmdlet has no exit code, and must not report the one an earlier program left behind.
#[test]
fn a_failing_cmdlet_reports_one_not_a_stale_exit_code() {
    let input = format!(
        "{}\nGet-Item ./no-such-file\nthrow 'x'\n{}\nexit\n",
        native_exit(3),
        native_exit(4)
    );
    for (shell, out) in run("", &input) {
        assert_eq!(codes(&out), [3, 1, 1, 4], "{shell}: {out}");
    }
}

#[test]
fn reports_the_duration() {
    for (shell, out) in run("", "Start-Sleep -Milliseconds 300\nexit\n") {
        let all = done(&out);
        assert_eq!(all.len(), 1, "{shell}: {out}");
        assert!((290..5000).contains(&all[0].1), "{shell}: {all:?}");
    }
}

/// Prompt themes show the last status: they must see the user's `$?` and `$LASTEXITCODE`.
#[test]
fn the_users_prompt_sees_the_real_status() {
    let setup = "function prompt { \"ok=$? code=$LASTEXITCODE> \" }";
    let input = format!("{}\n$null\nexit\n", native_exit(3));
    for (shell, out) in run(setup, &input) {
        assert!(out.contains("ok=False code=3>"), "{shell}: {out}");
        assert!(out.contains("ok=True code=3>"), "{shell}: {out}");
    }
}

#[test]
fn leaves_the_error_list_alone() {
    let input = format!(
        "$Error.Clear()\n{}\n\"errors=$($Error.Count)\"\nexit\n",
        native_exit(3)
    );
    for (shell, out) in run("", &input) {
        assert!(out.contains("errors=0"), "{shell}: {out}");
    }
}

#[test]
fn an_error_in_the_profile_does_not_hide_the_first_exit_code() {
    let setup = "Get-Item ./no-such-profile-file";
    for (shell, out) in run(setup, &format!("{}\nexit\n", native_exit(3))) {
        assert_eq!(codes(&out), [3], "{shell}: {out}");
    }
}

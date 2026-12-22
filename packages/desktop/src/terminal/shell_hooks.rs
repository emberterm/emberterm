use std::path::{Path, PathBuf};

use base64::Engine;

use super::{bash_hook, pwsh_hook, zsh_hook};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ShellKind {
    Bash,
    Zsh,
    Wsl,
    Pwsh,
    Other,
}

pub fn shell_kind(shell: &str) -> ShellKind {
    let name = shell
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or(shell)
        .to_lowercase();
    match name.trim_end_matches(".exe") {
        "bash" => ShellKind::Bash,
        "zsh" => ShellKind::Zsh,
        "wsl" => ShellKind::Wsl,
        "pwsh" | "powershell" => ShellKind::Pwsh,
        _ => ShellKind::Other,
    }
}

pub struct HookInput<'a> {
    pub kind: ShellKind,
    pub profile_args: &'a [String],
    pub profile_cwd: PathBuf,
    /// Last folder this pane reported via OSC 7, in the shell's own format.
    pub restore_cwd: Option<&'a str>,
    /// Last commands of this pane, oldest first; loaded into the new shell's history.
    pub restore_history: &'a [String],
    /// Random per-session token the hook puts in its OSC 133;E marks, so the app can tell them
    /// from text a program printed. Ignored unless it is 1-64 ASCII letters or digits.
    pub nonce: Option<&'a str>,
    pub inherited_prompt_command: bool,
    pub inherited_ps0: bool,
    pub inherited_wslenv: Option<&'a str>,
    /// Folder holding the zsh hook's `.zshenv` (`zsh_hook::ensure_dir`); `None` starts zsh without it.
    pub zsh_dir: Option<&'a Path>,
    /// The user's own `ZDOTDIR`, given back to zsh by the hook.
    pub inherited_zdotdir: Option<&'a str>,
    /// Start bash and zsh as login shells when the profile has no args, as macOS terminals do, so
    /// `~/.zprofile` (Homebrew's PATH) is read even when the app was started from Finder.
    pub login_by_default: bool,
    pub dir_exists: &'a dyn Fn(&Path) -> bool,
}

pub struct SpawnPlan {
    pub args: Vec<String>,
    pub env: Vec<(String, String)>,
    pub cwd: PathBuf,
}

pub fn prepare(input: &HookInput) -> SpawnPlan {
    let mut plan = SpawnPlan {
        args: input.profile_args.to_vec(),
        env: Vec::new(),
        cwd: input.profile_cwd.clone(),
    };
    // Only where our hook is installed: it is what unsets these, so anywhere else they would stay
    // exported to every child process of the shell.
    let hook_env = hook_env(input);
    if input.login_by_default
        && plan.args.is_empty()
        && matches!(input.kind, ShellKind::Bash | ShellKind::Zsh)
    {
        plan.args.push("-l".into());
    }
    match input.kind {
        ShellKind::Bash => {
            if !input.inherited_prompt_command {
                plan.env
                    .push(("PROMPT_COMMAND".into(), bash_hook::PROMPT_COMMAND.into()));
                plan.env.extend(hook_env.clone());
            }
            if !input.inherited_ps0 {
                plan.env.push(("PS0".into(), bash_hook::PS0.into()));
            }
            let dir = input.restore_cwd.and_then(|raw| {
                if cfg!(windows) {
                    msys_to_windows(raw)
                } else {
                    Some(raw.to_string())
                }
            });
            apply_restore_dir(&mut plan, dir, input.dir_exists);
        }
        ShellKind::Zsh => zsh_hook::apply(&mut plan, input, hook_env),
        ShellKind::Wsl => {
            plan.env
                .push(("PROMPT_COMMAND".into(), bash_hook::wsl_prompt_command()));
            plan.env.push(("PS0".into(), bash_hook::PS0.into()));
            let mut forwarded = vec!["PROMPT_COMMAND/u", "PS0/u"];
            for (k, _) in &hook_env {
                forwarded.push(if k == "EMBER_HIST" {
                    "EMBER_HIST/u"
                } else {
                    "EMBER_NONCE/u"
                });
            }
            plan.env.extend(hook_env);
            if let Some(dir) = input.restore_cwd {
                plan.env.push(("EMBER_CWD".into(), dir.into()));
                forwarded.push("EMBER_CWD/u");
            }
            plan.env.push((
                "WSLENV".into(),
                merge_wslenv(input.inherited_wslenv, &forwarded),
            ));
        }
        ShellKind::Pwsh => {
            if !has_any_arg(
                &plan.args,
                &[
                    "-command",
                    "-c",
                    "-file",
                    "-f",
                    "-encodedcommand",
                    "-e",
                    "-ec",
                ],
            ) {
                if !has_any_arg(&plan.args, &["-noexit"]) {
                    plan.args.push("-NoExit".into());
                }
                plan.args.push("-EncodedCommand".into());
                plan.args.push(encode_pwsh(pwsh_hook::PROMPT));
                plan.env.extend(hook_env);
            }
            apply_restore_dir(
                &mut plan,
                input.restore_cwd.map(str::to_string),
                input.dir_exists,
            );
        }
        ShellKind::Other => {}
    }
    plan
}

/// `EMBER_NONCE` and `EMBER_HIST` for a shell whose hook will read and unset them.
fn hook_env(input: &HookInput) -> Vec<(String, String)> {
    let mut env = Vec::new();
    if let Some(n) = input
        .nonce
        .filter(|n| (1..=64).contains(&n.len()) && n.bytes().all(|b| b.is_ascii_alphanumeric()))
    {
        env.push(("EMBER_NONCE".to_string(), n.to_string()));
    }
    if let Some(h) = history_env(input.restore_history) {
        env.push(("EMBER_HIST".to_string(), h));
    }
    env
}

/// Longest saved command replayed into a shell; the app never records longer ones.
const MAX_HISTORY_LINE: usize = 1000;
const MAX_HISTORY_LINES: usize = 10;

/// `EMBER_HIST` value: the newest commands, one per line. A line break inside a command would
/// split it into two entries, so those are dropped (the app never records them), and so are
/// oversize lines: a hand-edited `session.json` must not be able to overflow the environment block.
fn history_env(history: &[String]) -> Option<String> {
    let lines: Vec<&str> = history
        .iter()
        .map(String::as_str)
        .filter(|l| !l.is_empty() && l.len() <= MAX_HISTORY_LINE && !l.contains(['\n', '\r']))
        .collect();
    let newest = &lines[lines.len().saturating_sub(MAX_HISTORY_LINES)..];
    (!newest.is_empty()).then(|| newest.join("\n"))
}

pub(super) fn apply_restore_dir(
    plan: &mut SpawnPlan,
    dir: Option<String>,
    dir_exists: &dyn Fn(&Path) -> bool,
) {
    // The folder came from terminal output (OSC 7), which any program can forge.
    if let Some(dir) = dir
        .filter(|d| !crate::fsutil::is_network_path(d))
        .map(PathBuf::from)
    {
        if dir_exists(&dir) {
            plan.cwd = dir;
        } else {
            tracing::warn!(dir = %dir.display(), "saved folder no longer exists; using profile folder");
        }
    }
}

fn has_any_arg(args: &[String], names: &[&str]) -> bool {
    args.iter()
        .any(|a| names.iter().any(|n| a.eq_ignore_ascii_case(n)))
}

fn encode_pwsh(script: &str) -> String {
    let bytes: Vec<u8> = script.encode_utf16().flat_map(u16::to_le_bytes).collect();
    base64::engine::general_purpose::STANDARD.encode(bytes)
}

/// `/d/code` â†’ `D:/code`. Paths outside a drive mount (e.g. `/tmp`) can't be restored.
pub fn msys_to_windows(path: &str) -> Option<String> {
    let rest = path.strip_prefix('/')?;
    let mut chars = rest.chars();
    let drive = chars.next().filter(char::is_ascii_alphabetic)?;
    let tail = chars.as_str();
    if !(tail.is_empty() || tail.starts_with('/')) {
        return None;
    }
    let tail = tail.strip_prefix('/').unwrap_or("");
    Some(format!("{}:/{}", drive.to_ascii_uppercase(), tail))
}

/// Appends entries to WSLENV without dropping or duplicating existing ones.
pub fn merge_wslenv(existing: Option<&str>, add: &[&str]) -> String {
    let mut entries: Vec<String> = existing
        .unwrap_or("")
        .split(':')
        .filter(|e| !e.is_empty())
        .map(str::to_string)
        .collect();
    for entry in add {
        let name = entry.split('/').next().unwrap_or(entry);
        if !entries.iter().any(|e| e.split('/').next() == Some(name)) {
            entries.push((*entry).to_string());
        }
    }
    entries.join(":")
}

#[cfg(test)]
#[path = "shell_hooks_test.rs"]
pub(super) mod tests;

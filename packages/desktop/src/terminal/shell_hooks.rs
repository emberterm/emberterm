use std::path::{Path, PathBuf};

use base64::Engine;

use super::zsh_hook;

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

/// Emits OSC 7 for `$PWD`; avoids `pwd -W`, whose fork is slow under MSYS. `%`, `#` and `?`
/// are percent-encoded so the path stays a `file:` URL path, and ESC, BEL, CR and LF so a folder
/// name cannot end the sequence early or be dropped from it, and `$?` is preserved for anything the user appends to PROMPT_COMMAND.
///
/// It also reports each new command as OSC 133;E (percent-encoded so `;`, ESC, BEL and newlines
/// cannot end the sequence). The first prompt only seeds history from `EMBER_HIST` and records the
/// current history number, so restored or inherited entries are not reported as new commands. The
/// seeds are marked as already saved (`history -a /dev/null`) so they are not appended to the
/// user's history file again. `h` is `%5d%c %s` (number, `*` or space, space, command): strip exactly
/// that so a command's own leading space survives and the app can skip it. The per-session nonce
/// (from `EMBER_NONCE`, kept in an unexported variable) lets the app ignore marks that a program
/// printed itself. New commands are detected by history number: `$HISTCMD`, except on bash < 4
/// (macOS `/bin/bash` 3.2) where it stays at 1 inside `PROMPT_COMMAND`, so the number comes from `history 1`.
/// bash 3.2 also cannot mark the seeds as saved, so there they are written back to the history file.
const BASH_OSC7: &str = r#"__ember_cn() { if [ "${BASH_VERSINFO[0]}" -ge 4 ]; then __ember_c=$HISTCMD; else local x; x=$(HISTTIMEFORMAT= history 1); x=${x#"${x%%[![:space:]]*}"}; __ember_c=${x%%[!0-9]*}; fi; }; __ember_osc7() { local s=$? p=${PWD//%/%25} h l; p=${p//\#/%23}; p=${p//\?/%3F}; p=${p//$'\e'/%1B}; p=${p//$'\a'/%07}; p=${p//$'\r'/%0D}; p=${p//$'\n'/%0A}; printf '\033]7;file://localhost%s\033\\\033]133;A\033\\' "$p"; if [ -z "${__ember_hn+x}" ]; then __ember_nonce=$EMBER_NONCE; unset EMBER_NONCE; if [ -n "${EMBER_HIST+x}" ]; then while IFS= read -r l; do history -s -- "$l"; done <<< "$EMBER_HIST"; history -a /dev/null; unset EMBER_HIST; fi; __ember_cn; __ember_hn=$__ember_c; elif __ember_cn; [[ -n $__ember_nonce && $__ember_c != "$__ember_hn" ]]; then __ember_hn=$__ember_c; h=$(HISTTIMEFORMAT= history 1); h=${h#"${h%%[![:space:]]*}"}; h=${h#"${h%%[!0-9]*}"}; h=${h:2}; h=${h//%/%25}; h=${h//$'\e'/%1B}; h=${h//$'\a'/%07}; h=${h//;/%3B}; h=${h//$'\r'/%0D}; h=${h//$'\n'/%0A}; printf '\033]133;E;%s;%s\033\\' "$__ember_nonce" "$h"; fi; return $s; }; __ember_osc7"#;
/// Printed by bash right before each command runs (bash >= 4.4): OSC 133;C, "a program started".
/// With the prompt hook's 133;A this tells the app whether something is running in the tab,
/// which the process tree cannot show for MSYS (its fork helper exits, orphaning the child).
const BASH_PS0: &str = r"\e]133;C\e\\";
/// Runs once before the first WSL prompt; a missing folder is a silent no-op.
const WSL_RESTORE: &str =
    r#"[ -n "$EMBER_CWD" ] && { cd -- "$EMBER_CWD" 2>/dev/null; unset EMBER_CWD; }"#;
/// Runs after $PROFILE so prompt themes (oh-my-posh, starship) are wrapped, not replaced.
/// `[char]27` instead of `` `e `` keeps Windows PowerShell 5.1 working. The original prompt runs
/// first so `$?` is still the user's last command status, and the path is percent-encoded so the
/// OSC stays ASCII whatever the console code page is. It also marks where each prompt starts
/// (`133;ember-prompt`, for "copy last command + output"); never `133;A`, which the app reads as
/// "idle" and which would turn off the process-tree busy check pwsh relies on.
const PWSH_HOOK: &str = r#"$global:__ember_prompt = $function:prompt
function global:prompt {
  $o = & $global:__ember_prompt
  $p = $executionContext.SessionState.Path.CurrentFileSystemLocation.ProviderPath
  $e = ($p -split '\\' | ForEach-Object { [uri]::EscapeDataString($_) }) -join '/'
  [Console]::Write("$([char]27)]7;file://localhost/$e$([char]27)\")
  [Console]::Write("$([char]27)]133;ember-prompt$([char]27)\")
  $h = Get-History -Count 1
  $id = if ($h) { $h.Id } else { 0 }
  if ($null -eq $global:__ember_hid) {
    $global:__ember_nonce = $env:EMBER_NONCE
    Remove-Item Env:EMBER_NONCE -ErrorAction SilentlyContinue
    $ss = $null
    try { $ss = (Get-PSReadLineOption).HistorySaveStyle; Set-PSReadLineOption -HistorySaveStyle SaveNothing } catch {}
    foreach ($l in ($env:EMBER_HIST -split "`n")) {
      if ($l) { try { [Microsoft.PowerShell.PSConsoleReadLine]::AddToHistory($l) } catch {} }
    }
    if ($ss) { try { Set-PSReadLineOption -HistorySaveStyle $ss } catch {} }
    Remove-Item Env:EMBER_HIST -ErrorAction SilentlyContinue
    $global:__ember_hid = $id
  } elseif ($id -ne $global:__ember_hid) {
    $global:__ember_hid = $id
    if ($global:__ember_nonce) {
      [Console]::Write("$([char]27)]133;E;$global:__ember_nonce;$([uri]::EscapeDataString($h.CommandLine))$([char]27)\")
    }
  }
  $o
}"#;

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
                plan.env.push(("PROMPT_COMMAND".into(), BASH_OSC7.into()));
                plan.env.extend(hook_env.clone());
            }
            if !input.inherited_ps0 {
                plan.env.push(("PS0".into(), BASH_PS0.into()));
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
            plan.env.push((
                "PROMPT_COMMAND".into(),
                format!("{WSL_RESTORE}; {BASH_OSC7}"),
            ));
            plan.env.push(("PS0".into(), BASH_PS0.into()));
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
                plan.args.push(encode_pwsh(PWSH_HOOK));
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

/// `/d/code` → `D:/code`. Paths outside a drive mount (e.g. `/tmp`) can't be restored.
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
mod tests;

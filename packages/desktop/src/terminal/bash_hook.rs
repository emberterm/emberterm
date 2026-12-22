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
///
/// After a command it reports the exit code as `133;ember-done;<nonce>;<code>`. `$?` is read before
/// anything else: even defining a function resets it. starship runs the hook from its own function
/// with `$?` already reset, so there its copy is used. `PS0` notes that a command ran, which an empty
/// Enter does not do; without it (bash < 4.4, or the user's own PS0) a new history number tells.
pub(super) const PROMPT_COMMAND: &str = r#"__ember_s=$?; __ember_cn() { if [ "${BASH_VERSINFO[0]}" -ge 4 ]; then __ember_c=$HISTCMD; else local x; x=$(HISTTIMEFORMAT= history 1); x=${x#"${x%%[![:space:]]*}"}; __ember_c=${x%%[!0-9]*}; fi; }; __ember_osc7() { local s=$__ember_s r=${__ember_ran-} p=${PWD//%/%25} h l; __ember_ran=; if [[ ${FUNCNAME[1]-} == starship_precmd ]]; then s=${STARSHIP_CMD_STATUS:-$s}; fi; p=${p//\#/%23}; p=${p//\?/%3F}; p=${p//$'\e'/%1B}; p=${p//$'\a'/%07}; p=${p//$'\r'/%0D}; p=${p//$'\n'/%0A}; printf '\033]7;file://localhost%s\033\\\033]133;A\033\\' "$p"; if [ -z "${__ember_hn+x}" ]; then __ember_nonce=$EMBER_NONCE; unset EMBER_NONCE; if [ -n "${EMBER_HIST+x}" ]; then while IFS= read -r l; do history -s -- "$l"; done <<< "$EMBER_HIST"; history -a /dev/null; unset EMBER_HIST; fi; __ember_cn; __ember_hn=$__ember_c; elif __ember_cn; [[ -n $__ember_nonce ]]; then if [[ $__ember_c != "$__ember_hn" ]]; then __ember_hn=$__ember_c; [[ ${PS0-} == *__ember_ran* && ${BASH_VERSINFO[0]}${BASH_VERSINFO[1]} -ge 44 ]] || r=1; h=$(HISTTIMEFORMAT= history 1); h=${h#"${h%%[![:space:]]*}"}; h=${h#"${h%%[!0-9]*}"}; h=${h:2}; h=${h//%/%25}; h=${h//$'\e'/%1B}; h=${h//$'\a'/%07}; h=${h//;/%3B}; h=${h//$'\r'/%0D}; h=${h//$'\n'/%0A}; printf '\033]133;E;%s;%s\033\\' "$__ember_nonce" "$h"; fi; if [[ -n $r ]]; then printf '\033]133;ember-done;%s;%s\033\\' "$__ember_nonce" "$s"; fi; fi; return $s; }; __ember_osc7"#;
/// Printed by bash right before each command runs (bash >= 4.4): OSC 133;C, "a program started".
/// With the prompt hook's 133;A this tells the app whether something is running in the tab,
/// which the process tree cannot show for MSYS (its fork helper exits, orphaning the child).
/// The expansion prints nothing; it only sets `__ember_ran` for the prompt hook, without a fork. It
/// comes first because the `\\` that ends the mark would escape its `$`.
pub(super) const PS0: &str = r"${PS1:$((__ember_ran=1)):0}\e]133;C\e\\";
/// Runs once before the first WSL prompt; a missing folder is a silent no-op.
const WSL_RESTORE: &str =
    r#"[ -n "$EMBER_CWD" ] && { cd -- "$EMBER_CWD" 2>/dev/null; unset EMBER_CWD; }"#;

/// `PROMPT_COMMAND` for WSL, which also restores the folder; after the hook has read `$?`.
pub(super) fn wsl_prompt_command() -> String {
    let (status, hook) = PROMPT_COMMAND
        .split_once(' ')
        .expect("the hook starts by saving the status");
    format!("{status} {WSL_RESTORE}; {hook}")
}

#[cfg(test)]
#[path = "bash_hook_test.rs"]
mod tests;

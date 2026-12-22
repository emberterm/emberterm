use std::path::{Path, PathBuf};

use super::shell_hooks::{apply_restore_dir, HookInput, SpawnPlan};

/// The `.zshenv` in the folder `ZDOTDIR` points zsh at. It gives zsh back the user's own `ZDOTDIR`
/// (or none) first, so the user's `.zshenv`, `.zprofile`, `.zshrc` and `.zlogin` all load as usual
/// and no child process inherits ours. `EMBER_NONCE` and `EMBER_HIST` leave the environment before
/// any of the user's files run; the hook keeps them in unexported variables.
///
/// `precmd` prints OSC 7 and 133;A like the bash hook, seeds history once from `EMBER_HIST`, and
/// reports the command `preexec` saw as OSC 133;E with the nonce, then its exit code as
/// `133;ember-done;<nonce>;<code>`. Both encode `%`, ESC, BEL, CR and LF
/// so the text cannot end the sequence early, the folder also `#` and `?` (it is a URL path), the
/// command also `;`. `preexec` prints
/// 133;C, "a program started". zsh keeps `$?` across hook functions. Seeds added with `print -s`
/// are ordinary history entries, so zsh may write them to the history file again.
pub(crate) const ZSH_ENV: &str = r#"# Written by EmberTerm on every zsh start; edits are lost.
if [[ -n ${EMBER_ZDOTDIR+x} ]]; then
  export ZDOTDIR=$EMBER_ZDOTDIR
  unset EMBER_ZDOTDIR
else
  unset ZDOTDIR
fi
__ember_nonce=${EMBER_NONCE-}
__ember_hist=${EMBER_HIST-}
unset EMBER_NONCE EMBER_HIST
if [[ -r ${ZDOTDIR:-$HOME}/.zshenv ]]; then
  builtin source ${ZDOTDIR:-$HOME}/.zshenv
fi
if [[ -o interactive ]]; then
  __ember_precmd() {
    local s=$?
    emulate -L zsh
    local p=${PWD//\%/%25} h l
    p=${p//\#/%23}; p=${p//\?/%3F}; p=${p//$'\e'/%1B}; p=${p//$'\a'/%07}
    p=${p//$'\r'/%0D}; p=${p//$'\n'/%0A}
    builtin printf '\033]7;file://localhost%s\033\\\033]133;A\033\\' "$p"
    if [[ -n $__ember_hist ]]; then
      for l in "${(@f)__ember_hist}"; do [[ -n $l ]] && builtin print -rs -- "$l"; done
    fi
    __ember_hist=
    if [[ -n $__ember_cmd && -n $__ember_nonce ]]; then
      h=${__ember_cmd//\%/%25}; h=${h//$'\e'/%1B}; h=${h//$'\a'/%07}
      h=${h//;/%3B}; h=${h//$'\r'/%0D}; h=${h//$'\n'/%0A}
      builtin printf '\033]133;E;%s;%s\033\\' "$__ember_nonce" "$h"
    fi
    if [[ -n $__ember_ran && -n $__ember_nonce ]]; then
      builtin printf '\033]133;ember-done;%s;%s\033\\' "$__ember_nonce" "$s"
    fi
    __ember_cmd= __ember_ran=
  }
  __ember_preexec() {
    __ember_cmd=$1 __ember_ran=1
    builtin printf '\033]133;C\033\\'
  }
  autoload -Uz add-zsh-hook
  add-zsh-hook precmd __ember_precmd
  add-zsh-hook preexec __ember_preexec
else
  unset __ember_nonce __ember_hist
fi
"#;

/// The hook folder under the user's cache folder (never a shared temp folder), written if missing
/// or stale. `None` (logged) when it cannot be written: zsh then starts without the hook.
pub(crate) fn ensure_dir() -> Option<PathBuf> {
    let base = dirs::cache_dir()?.join("ember");
    write_dir(&base)
        .inspect_err(
            |e| tracing::warn!(error = %e, "cannot write the zsh hook; zsh starts without it"),
        )
        .ok()
}

pub(crate) fn write_dir(base: &Path) -> std::io::Result<PathBuf> {
    let dir = base.join("zsh");
    std::fs::create_dir_all(&dir)?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&dir, std::fs::Permissions::from_mode(0o700))?;
    }
    let file = dir.join(".zshenv");
    if std::fs::read_to_string(&file).ok().as_deref() != Some(ZSH_ENV) {
        crate::fsutil::write_atomic(&file, ZSH_ENV.as_bytes())?;
    }
    Ok(dir)
}

/// zsh reads `$ZDOTDIR/.zshenv` first. Without a hook folder, or when the profile tells zsh to skip
/// startup files (`-f`, `--no-rcs`), nothing would unset the hook env, so none is passed.
pub(super) fn apply(plan: &mut SpawnPlan, input: &HookInput, hook_env: Vec<(String, String)>) {
    if let Some(dir) = input
        .zsh_dir
        .filter(|_| !skips_startup_files(input.profile_args))
    {
        // MSYS2 zsh on Windows opens `C:/...` but not every tool there likes backslashes.
        let dir = dir.to_string_lossy().replace('\\', "/");
        plan.env.push(("ZDOTDIR".into(), dir));
        if let Some(own) = input.inherited_zdotdir {
            plan.env.push(("EMBER_ZDOTDIR".into(), own.into()));
        }
        plan.env.extend(hook_env);
    }
    let dir = input.restore_cwd.and_then(|raw| {
        if cfg!(windows) {
            super::shell_hooks::msys_to_windows(raw)
        } else {
            Some(raw.to_string())
        }
    });
    apply_restore_dir(plan, dir, input.dir_exists);
}

fn skips_startup_files(args: &[String]) -> bool {
    args.iter().any(|a| {
        let long = a.to_ascii_lowercase().replace('_', "-");
        long == "--no-rcs"
            || (a.len() > 1
                && a.starts_with('-')
                && !a.starts_with("--")
                && a[1..].bytes().all(|b| b.is_ascii_alphabetic())
                && a.contains('f'))
    })
}

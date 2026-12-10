use std::path::Path;
use std::process::Command;

use crate::fsutil::is_network_path;

/// The folder comes from OSC 7, which any program output can forge. A network path would make
/// Windows start SMB auth (leaking the user's NTLM hash), so only an existing local folder is used.
pub fn safe_cwd(cwd: &str) -> Option<&str> {
    (!is_network_path(cwd) && Path::new(cwd).is_dir()).then_some(cwd)
}

/// A `git` command for the status bar. The repository may be untrusted, so config that runs
/// programs (`core.fsmonitor`) is off, a bare repository is only used when named (one nested in a
/// normal repository's files would otherwise bring its own config), and git must not write to the
/// repository or prompt.
/// The release build has no console, so Windows would flash a new console window per call
/// unless it is told not to.
pub fn command(cwd: &str) -> Command {
    let mut cmd = Command::new("git");
    cmd.args([
        "-c",
        "core.fsmonitor=false",
        "-c",
        "safe.bareRepository=explicit",
        "--no-optional-locks",
    ])
    .current_dir(cwd)
    .env("GIT_OPTIONAL_LOCKS", "0")
    .env("GIT_TERMINAL_PROMPT", "0");
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}

/// One process answers both "which branch" and "anything changed": the status bar runs this on
/// every prompt, and each git start costs 120 to 150 ms on Windows. A submodule's own config is
/// not checked for filters, so its working files are not looked at (a new commit in it still
/// shows).
pub const STATUS_ARGS: [&str; 4] = [
    "status",
    "--porcelain=v2",
    "--branch",
    "--ignore-submodules=dirty",
];

/// Line counts against HEAD, under the same submodule rule as `STATUS_ARGS`.
pub const DIFF_ARGS: [&str; 4] = ["diff", "HEAD", "--shortstat", "--ignore-submodules=dirty"];

/// Filter programs (`filter.<name>.clean` / `.process`) and where each is set. Git runs them on a
/// file whose stat data changed, and a repository's own config can name any of them, so no `-c`
/// can turn them off.
pub const FILTER_ARGS: [&str; 5] = [
    "config",
    "--show-scope",
    "--includes",
    "--get-regexp",
    r"^filter\..*\.(clean|process)$",
];

/// The branch alone, read from HEAD without looking at any file.
pub const BRANCH_ARGS: [&str; 4] = ["symbolic-ref", "--quiet", "--short", "HEAD"];

/// Whether `git config` output from `FILTER_ARGS` has a filter set by the repository itself.
/// Filters from the user's or the system's config (Git LFS) are the user's own programs.
pub fn repo_sets_filter(out: &str) -> bool {
    out.lines()
        .any(|l| matches!(l.split('\t').next(), Some("local" | "worktree")))
}

/// Runs `FILTER_ARGS` in `cwd`: `Some(true)` when the repository sets a filter, `None` when git
/// could not tell (the caller then shows nothing). Exit code 1 means no key matched.
pub fn repo_filter_check(cwd: &str) -> Option<bool> {
    let out = command(cwd).args(FILTER_ARGS).output().ok()?;
    match out.status.code() {
        Some(0) => Some(repo_sets_filter(&String::from_utf8_lossy(&out.stdout))),
        Some(1) => Some(false),
        _ => None,
    }
}

pub struct Porcelain {
    pub branch: Option<String>,
    pub dirty: bool,
}

/// Reads `git status --porcelain=v2 --branch`. A detached HEAD or a repository without a first
/// commit has no branch to show, as `rev-parse --abbrev-ref HEAD` used to say.
pub fn parse_status(out: &str) -> Porcelain {
    let mut head = None;
    let mut unborn = false;
    let mut dirty = false;
    for line in out.lines() {
        if let Some(name) = line.strip_prefix("# branch.head ") {
            head = Some(name.trim());
        } else if let Some(oid) = line.strip_prefix("# branch.oid ") {
            unborn = oid.trim() == "(initial)";
        } else if !line.is_empty() && !line.starts_with('#') {
            dirty = true;
        }
    }
    let branch = head
        .filter(|h| !unborn && !h.is_empty() && *h != "(detached)")
        .map(str::to_string);
    Porcelain { branch, dirty }
}

#[cfg(test)]
#[path = "git_test.rs"]
mod tests;

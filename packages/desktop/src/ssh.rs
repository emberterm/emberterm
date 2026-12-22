//! SSH hosts from `~/.ssh/config`: the list for the menus, and what to run to open one. EmberTerm
//! only runs the system `ssh`, so keys, agents and passwords stay between the user and that program.

use std::path::{Path, PathBuf};

use crate::profile::Profile;
use crate::terminal::which;

const PROFILE_PREFIX: &str = "ssh:";
const PANE_PREFIX: &str = "ssh-";
/// Limits for a config that includes itself or a whole disk.
const MAX_DEPTH: usize = 16;
const MAX_FILES: usize = 200;
const MAX_FILE_BYTES: u64 = 1024 * 1024;

#[derive(Debug, Clone, PartialEq, serde::Serialize)]
pub struct SshHost {
    pub name: String,
    pub user: Option<String>,
    pub address: Option<String>,
}

/// The hosts of `~/.ssh/config`, in its order; none without an `ssh` program or a readable config.
#[tauri::command]
pub async fn ssh_hosts() -> Vec<SshHost> {
    tokio::task::spawn_blocking(|| match (ssh_program(), dirs::home_dir()) {
        (Some(_), Some(home)) => hosts_in(&home),
        _ => Vec::new(),
    })
    .await
    .unwrap_or_default()
}

/// The host in a profile id like `ssh:prod-db`.
pub fn host_of(profile_id: Option<&str>) -> Option<&str> {
    profile_id?.strip_prefix(PROFILE_PREFIX)
}

/// The webview names an SSH pane itself, so the pane keeps its id over several connections.
pub fn valid_pane_id(id: &str) -> bool {
    id.strip_prefix(PANE_PREFIX).is_some_and(|rest| {
        (1..=64).contains(&rest.len())
            && rest.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
    })
}

/// What to run for `name`. The config is read again: the name can come from an old `session.json`.
pub fn profile_for(name: &str) -> Result<Profile, String> {
    let program = ssh_program().ok_or("no ssh program was found")?;
    let home = dirs::home_dir().ok_or("no home folder was found")?;
    Ok(Profile {
        id: format!("{PROFILE_PREFIX}{name}"),
        name: name.to_string(),
        shell: program.to_string_lossy().into_owned(),
        args: connect_args(name, &hosts_in(&home))?,
        cwd: "~".into(),
        env: Default::default(),
    })
}

fn connect_args(name: &str, hosts: &[SshHost]) -> Result<Vec<String>, String> {
    if !valid_name(name) {
        return Err(format!("{name:?} is not a valid host name"));
    }
    if !hosts.iter().any(|h| h.name == name) {
        return Err(format!("{name} is not in ~/.ssh/config"));
    }
    Ok(vec!["--".into(), name.into()])
}

fn ssh_program() -> Option<PathBuf> {
    let name = if cfg!(windows) { "ssh.exe" } else { "ssh" };
    which::find_in_path(name, &std::env::var("PATH").ok()?)
}

/// A literal name: no pattern, nothing `ssh` could read as an option, nothing a terminal would obey.
fn valid_name(name: &str) -> bool {
    !name.is_empty()
        && !name.starts_with('-')
        && !name.contains(|c: char| c.is_control() || c.is_whitespace() || "*?!".contains(c))
}

fn hosts_in(home: &Path) -> Vec<SshHost> {
    let mut reader = Reader {
        home,
        hosts: Vec::new(),
        files_left: MAX_FILES,
    };
    reader.read_file(&home.join(".ssh").join("config"), 0, Vec::new());
    reader.hosts
}

struct Reader<'a> {
    home: &'a Path,
    hosts: Vec<SshHost>,
    files_left: usize,
}

impl Reader<'_> {
    /// `block` holds the hosts the lines apply to. An included file starts in the block it was
    /// included from, and cannot change it for the lines after the `Include`.
    fn read_file(&mut self, path: &Path, depth: usize, mut block: Vec<usize>) {
        if depth > MAX_DEPTH || self.files_left == 0 {
            return;
        }
        self.files_left -= 1;
        let Some(text) = read_text(path) else { return };
        for line in text.lines() {
            let Some((keyword, args)) = split_line(line) else {
                continue;
            };
            match keyword.to_ascii_lowercase().as_str() {
                "host" => block = args.iter().filter_map(|a| self.host_index(a)).collect(),
                "match" => block.clear(),
                "include" => {
                    for file in args.iter().flat_map(|a| expand_include(a, self.home)) {
                        self.read_file(&file, depth + 1, block.clone());
                    }
                }
                "user" => self.set(&block, &args, |h| &mut h.user),
                "hostname" => self.set(&block, &args, |h| &mut h.address),
                _ => {}
            }
        }
    }

    fn host_index(&mut self, name: &str) -> Option<usize> {
        if !valid_name(name) {
            return None;
        }
        let known = self.hosts.iter().position(|h| h.name == name);
        Some(known.unwrap_or_else(|| {
            self.hosts.push(SshHost {
                name: name.to_string(),
                user: None,
                address: None,
            });
            self.hosts.len() - 1
        }))
    }

    /// As in `ssh`, the first value for a host wins.
    fn set(
        &mut self,
        block: &[usize],
        args: &[String],
        field: fn(&mut SshHost) -> &mut Option<String>,
    ) {
        let Some(value) = args.first() else { return };
        for &i in block {
            let host = &mut self.hosts[i];
            let value = value.replace("%h", &host.name);
            field(host).get_or_insert(value);
        }
    }
}

/// Only a regular file: opening a pipe would block the menu for good.
fn read_text(path: &Path) -> Option<String> {
    let meta = std::fs::metadata(path).ok()?;
    if !meta.is_file() || meta.len() > MAX_FILE_BYTES {
        return None;
    }
    let bytes = std::fs::read(path).ok()?;
    Some(String::from_utf8_lossy(&bytes).into_owned())
}

/// `Keyword arg arg`, `Keyword=arg` or `Keyword "an arg"`; `None` for a comment or an empty line.
fn split_line(line: &str) -> Option<(&str, Vec<String>)> {
    let line = line.trim();
    let end = line
        .find(|c: char| c.is_whitespace() || c == '=')
        .unwrap_or(line.len());
    let (keyword, rest) = line.split_at(end);
    if keyword.is_empty() || keyword.starts_with('#') {
        return None;
    }
    let rest = rest.trim_start();
    let rest = rest.strip_prefix('=').unwrap_or(rest);

    let mut args = Vec::new();
    let mut chars = rest.chars().peekable();
    while let Some(&c) = chars.peek() {
        if c.is_whitespace() {
            chars.next();
            continue;
        }
        if c == '#' {
            break;
        }
        let mut arg = String::new();
        let mut quoted = false;
        while let Some(c) = chars.next_if(|c| quoted || !c.is_whitespace()) {
            match c {
                '"' => quoted = !quoted,
                c => arg.push(c),
            }
        }
        args.push(arg);
    }
    Some((keyword, args))
}

/// The files an `Include` names: `~`, paths relative to `~/.ssh`, and `*` and `?` in any part.
fn expand_include(arg: &str, home: &Path) -> Vec<PathBuf> {
    // A network path could hang the menu, and Windows would send it the user's login hash.
    let slashes = |c: char| c == '/' || c == '\\';
    if arg.starts_with(slashes) && arg[1..].starts_with(slashes) {
        return Vec::new();
    }
    let path = match arg.strip_prefix("~/").or_else(|| arg.strip_prefix("~\\")) {
        Some(rest) => home.join(rest),
        None => home.join(".ssh").join(arg),
    };
    let mut found = vec![PathBuf::new()];
    for part in path.components() {
        let name = part.as_os_str().to_string_lossy();
        if !name.contains(['*', '?']) {
            found.iter_mut().for_each(|p| p.push(part));
            continue;
        }
        found = found
            .iter()
            .flat_map(|dir| matches_in(dir, &name))
            .collect();
        found.truncate(MAX_FILES);
    }
    found
}

/// Sorted, as `ssh` reads them; hidden files need a pattern that starts with a dot.
fn matches_in(dir: &Path, pattern: &str) -> Vec<PathBuf> {
    let pattern_chars: Vec<char> = pattern.chars().collect();
    let mut found: Vec<PathBuf> = std::fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .filter(|entry| {
            let name = entry.file_name().to_string_lossy().into_owned();
            let chars: Vec<char> = name.chars().collect();
            (pattern.starts_with('.') || !name.starts_with('.'))
                && wildcard_match(&pattern_chars, &chars)
        })
        .map(|entry| entry.path())
        .collect();
    found.sort();
    found
}

/// `*` and `?` only. Steps back to the last `*` on a mismatch, so it cannot blow up on many stars.
fn wildcard_match(pattern: &[char], text: &[char]) -> bool {
    let (mut p, mut t) = (0, 0);
    let mut star: Option<(usize, usize)> = None;
    while t < text.len() {
        if pattern.get(p) == Some(&'*') {
            star = Some((p, t));
            p += 1;
        } else if pattern.get(p).is_some_and(|&c| c == '?' || c == text[t]) {
            p += 1;
            t += 1;
        } else if let Some((star_p, star_t)) = star {
            star = Some((star_p, star_t + 1));
            p = star_p + 1;
            t = star_t + 1;
        } else {
            return false;
        }
    }
    pattern[p..].iter().all(|&c| c == '*')
}

#[cfg(test)]
#[path = "ssh_test.rs"]
mod tests;

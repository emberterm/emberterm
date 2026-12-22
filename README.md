<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.svg">
    <img src="docs/logo-light.svg" alt="EmberTerm">
  </picture>
</h1>

<p align="center"><b>A light terminal for Windows and macOS that brings your tabs back.</b></p>

<p align="center">
  <a href="https://github.com/emberterm/emberterm/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/emberterm/emberterm/ci.yml?branch=main&style=flat-square&label=ci" alt="CI status"></a>
  <a href="https://github.com/emberterm/emberterm/releases"><img src="https://img.shields.io/github/v/release/emberterm/emberterm?style=flat-square&label=release" alt="Latest release"></a>
  <a href="https://tauri.app"><img src="https://img.shields.io/badge/built%20with-Tauri%202-24C8DB?style=flat-square&logo=tauri&logoColor=white" alt="Built with Tauri 2"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-green?style=flat-square" alt="License: MIT"></a>
</p>

EmberTerm opens fast, gives every tab its own shell, and puts everything back the way you left it:
tabs, splits, folders and your last commands. No account, no telemetry. It is built with Tauri 2
(Rust), Svelte 5 and xterm.js.

![EmberTerm with a tab split into three panes, a failed command marked in red, a tab that needs you, and a Markdown file rendered beside the terminal](docs/screenshot.png)

## Features

- **Session restore:** closing and reopening brings back every tab, title and folder, the layout of its panes, and each pane's last 10 commands (press Up)
- **A shell per tab:** Git Bash, WSL, PowerShell or cmd on Windows, your login shell on macOS; pick one from the arrow beside `+`, or set a default profile
- **Split panes:** as many per tab as fit. Ctrl+Shift+\ splits side by side and Ctrl+Shift+- stacked, with the same shell and folder; the palette offers any other shell. Ctrl+Alt+arrows (Cmd+Alt on macOS) move between panes, and Ctrl+Shift+W closes the one you are in
- **Markdown preview:** Ctrl+click a `.md` name in the output, or press Ctrl+Shift+M, to read the file rendered beside the terminal; it reloads when the file changes. A setting can open it after `cat README.md`
- **Tabs you can manage:** drag to reorder, Duplicate from the right-click menu, and a dot marks a tab that is running a command or has new output; closing a tab or pane with a program running asks first
- **Tells you when it needs you:** a badge on the tab, a ring around the pane, and a desktop notification while the window is in the background, when a program asks for you or a long command ends; Ctrl+Shift+A goes there
- **Finds your commands again:** Ctrl+Shift+Up and Ctrl+Shift+Down jump between prompts, and a red bar marks each command that failed, with its exit code and time on hover (not in cmd)
- **Copy, paste, find:** Ctrl+C (with a selection) / Ctrl+Shift+C, Ctrl+V, a right-click menu, Ctrl+Shift+F to search the scrollback, and Ctrl+click opens links; on macOS, Cmd+C and Cmd+Shift+F copy and find. Shift+Enter adds a new line in AI coding CLIs instead of sending the prompt. Ctrl+Shift+E copies the last command and its output as text (secrets masked), for pasting into an AI assistant
- **Stays fast under load:** WebGL rendering, heavy output is batched so a flood does not freeze the window, and large pastes, window resizes and git lookups stay cheap
- **Themes:** 13 built-in, light, dark and high contrast, or paste any VS Code theme JSON; the choice is remembered
- **Settings you would expect:** fixed-width font picker, font size, padding, cursor, scrollback, bell, all of it searchable, and a shortcut list
- **SSH hosts:** open the hosts of your `~/.ssh/config` from the arrow beside `+` or the palette; EmberTerm runs your own `ssh` and never handles a password or key. A restored or dropped connection waits for Enter
- **Workspaces:** save a set of tabs under a name from the palette and open it again next to your current tabs; one file each, without your command history
- **Command palette:** Ctrl+Shift+P for tabs, profiles, SSH hosts, workspaces, splits, themes and the Markdown preview
- **Status bar:** shell, folder, git branch and changes, size, clock
- **Safe defaults:** programs cannot set your clipboard unless you allow it, and the app runs under a strict Content Security Policy
- **Window memory:** size, position and maximized state come back
- **Updates that ask first:** Settings → About → Check for updates shows what changed in every release since yours, and installs only when you click Install
- **Robust files:** config, profiles and `session.json` hot-reload; a broken file is moved aside with a toast and never blocks startup

## Why EmberTerm

Terminals that forget your tabs, or fail to start after an update, cost you time every day.
EmberTerm keeps one job: open fast, show your shells, and bring everything back the way you left it.
Settings, profiles and the session are plain files you can read, and a broken file never blocks startup.

## Notifications

A pane asks for you when a program in it sends `OSC 9` or `OSC 777`, rings the bell while a command runs, or
when a command of 10 seconds or more ends (not in cmd.exe). Settings → Notifications has a switch for each and
the time.

Claude Code sends nothing in a terminal it does not recognise. To have it ring the bell when it needs your
permission or is done, add this to `~/.claude/settings.json`:

    { "preferredNotifChannel": "terminal_bell" }

On macOS the desktop notification comes from Script Editor, and clicking it does not open the pane: use
Ctrl+Shift+A.

## Folder and command restore

EmberTerm restores each pane's folder and last commands for Git Bash, WSL, PowerShell and zsh by injecting a
prompt hook. zsh gets it through a `ZDOTDIR` of EmberTerm's own that loads your startup files (from your
own `ZDOTDIR`, if you set one) before adding its `precmd` and `preexec` hooks. On macOS a profile with no
arguments starts zsh or bash as a login shell, as Terminal does.

If your `~/.bashrc` *assigns* `PROMPT_COMMAND=...` or `PS0=...`, the bash hook is replaced. Append instead:

    PROMPT_COMMAND="${PROMPT_COMMAND:+$PROMPT_COMMAND;}your_command"

The same hook tells EmberTerm when a command is running in Git Bash, WSL (needs bash 4.4+) and zsh, which is
what makes the question before closing a tab or pane accurate there, and it is what lets the Markdown preview open after `cat`.
Commands that start with a space or look like they hold a secret (`token=`, `password:`) are not saved.
cmd does not restore its folder or commands.

## Install

Download the latest build from the [Releases](https://github.com/emberterm/emberterm/releases) page.
Builds are not code-signed, so the first launch asks you to confirm. After that, updates come from
inside the app.

- **Windows:** run the `-setup.exe` (or the `.msi`). If SmartScreen warns, choose *More info* → *Run anyway*.
- **macOS:** open the `.dmg` and drag EmberTerm to Applications. It is one app for Apple silicon and
  Intel. The app is not notarized, so macOS blocks the first launch (once). Try to open it, then go to
  **System Settings → Privacy & Security**, scroll to *Security*, click **Open Anyway** next to the
  EmberTerm message, and confirm with your password or Touch ID. On macOS 15 and later, right-click →
  Open no longer gets past it. From a terminal, `xattr -dr com.apple.quarantine /Applications/EmberTerm.app`
  clears the block too.

## Code signing

Windows installers are not code-signed, so SmartScreen may warn on first run. macOS builds are ad-hoc signed
and not notarized, because notarization needs a paid Apple Developer Program membership. See
[#62](https://github.com/emberterm/emberterm/issues/62) for the signing plan.

Updates are checked against the project's own signing key (the public key is in `tauri.conf.json`), whatever
the operating system says about the installer.

**Privacy:** EmberTerm has no telemetry and sends nothing about you. Check for updates asks GitHub for the
latest release and its notes (anonymous requests to `github.com` and `api.github.com`); links open only when
you click them.

## Development

Prerequisites: [Rust](https://rustup.rs/) 1.85+, [Node.js](https://nodejs.org/) 22+,
[pnpm](https://pnpm.io/) 9+, and WebView2 on Windows (preinstalled on Windows 11) or the Xcode
command line tools on macOS.

```sh
git clone https://github.com/emberterm/emberterm
cd emberterm
pnpm install
pnpm dev                 # desktop app with hot reload
```

```sh
pnpm turbo build                                          # frontend
cargo build --manifest-path packages/desktop/Cargo.toml   # app
cargo test --manifest-path packages/desktop/Cargo.toml    # Rust tests
pnpm turbo check test                                     # type-check + frontend tests
```

Installers are written to `target/release/bundle/`. See [CONTRIBUTING.md](CONTRIBUTING.md) for code
style, pull requests, versioning and releases.

## Project structure

```
packages/
  desktop/   Rust/Tauri core: PTY, shell hooks, config, profiles, session file, file preview, IPC
  app/       Svelte 5 UI: xterm.js, tabs, splits, Markdown preview, settings, themes (@emberterm/app)
  ui/        Shared Svelte components (@emberterm/ui)
scripts/     version.mjs (one version for the whole repo) and the release-notes builder
docs/        theming.md: writing and importing themes
```

[CLAUDE.md](CLAUDE.md) has the architecture, file map and IPC reference.

## Docs and contributing

[Contributing](CONTRIBUTING.md) · [Theming](docs/theming.md) · [Architecture](CLAUDE.md) · [Changelog](CHANGELOG.md) · [Security](SECURITY.md)

## License

[MIT](LICENSE)

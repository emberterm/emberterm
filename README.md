<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.svg">
  <img src="docs/logo-light.svg" alt="EmberTerm" height="72">
</picture>

<h3>A light terminal for Windows and macOS that brings your tabs back</h3>

[Website](https://emberterm.github.io) | [Install](#install) | [Shortcuts](#keyboard-shortcuts) | [Theming](docs/theming.md) | [Changelog](CHANGELOG.md) | [Releases](https://github.com/emberterm/emberterm/releases)

[![CI](https://img.shields.io/github/actions/workflow/status/emberterm/emberterm/ci.yml?branch=main&label=ci)](https://github.com/emberterm/emberterm/actions/workflows/ci.yml) [![Release](https://img.shields.io/github/v/release/emberterm/emberterm?label=release)](https://github.com/emberterm/emberterm/releases/latest) [![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)

</div>

**EmberTerm** opens fast, gives every tab its own shell, and puts everything back the way you left it:
tabs, panes, folders and your last commands. Settings, profiles and the session are plain files you can
read. No account, no telemetry.

<div align="center">
  <img src="docs/screenshot.png" alt="EmberTerm with a tab split into three panes, a failed command marked in red, a tab that needs you, and a Markdown file rendered beside the terminal" width="860">
</div>

## Why EmberTerm?

EmberTerm is for you if you are...

- 🔁 tired of a terminal that forgets your tabs, or fails to start after an update
- 🐚 using Git Bash, WSL, PowerShell and cmd side by side
- 🤖 running AI coding tools, and want to know when one is waiting for you
- 🪟 keeping a server, its logs and a shell in view in one tab
- 📖 reading Markdown files without leaving the terminal
- 🔒 careful about what your terminal sends, saves and lets programs do

## Features

### Tabs and panes

- **Session restore:** every tab, title and folder, the layout of its panes, and each pane's last 10 commands (press Up)
- **A shell per tab:** Git Bash, WSL, PowerShell or cmd on Windows, your login shell on macOS; pick one from the arrow beside `+`, or set a default profile
- **Split panes:** as many per tab as fit, with the same shell and folder or another one
- **Workspaces:** save a set of tabs under a name and open it again later; one file each, without your command history
- **SSH hosts:** open the hosts of your `~/.ssh/config` from the arrow beside `+`. EmberTerm runs your own `ssh` and never handles a password or key; a restored or dropped connection waits for Enter
- **Tidy tabs:** drag to reorder, duplicate, rename; closing a tab or pane with a program running asks first

### Working in the output

- **Tells you when it needs you:** a badge on the tab, a ring around the pane, and a desktop notification while the window is in the background
- **Finds your commands again:** jump from prompt to prompt; a red bar marks each command that failed, with its exit code and time on hover (not in cmd)
- **Markdown preview:** Ctrl+click a `.md` name to read the file beside the terminal; it reloads when the file changes
- **Copy for an AI assistant:** the last command and its output as text, with secrets masked. Shift+Enter adds a new line in AI coding CLIs instead of sending the prompt
- **Find and links:** search the scrollback, and click a web link to open it in your browser

### Looks and settings

- **13 color schemes:** dark, light and high contrast, or paste any VS Code theme JSON
- **Settings you can search:** font, padding, cursor, scrollback, notifications, profiles and shortcuts
- **Command palette:** tabs, profiles, SSH hosts, workspaces, splits and themes in one place
- **Snake while you wait:** "Play Snake" in the command palette; it pauses when a command ends or a program asks for you
- **Status bar:** shell, folder, git branch and changes, size, clock

<div align="center">
  <img src="docs/themes.png" alt="Settings, Appearance: a preview card for each color scheme" width="720">
</div>

### Light and safe

- **Fast under load:** WebGL rendering, and heavy output is batched so a flood does not freeze the window
- **Safe defaults:** programs cannot set your clipboard unless you allow it, and the app runs under a strict Content Security Policy
- **Updates that ask first:** see what changed in every release since yours; nothing installs until you click Install
- **Hard to break:** a broken config, profile or session file is moved aside with a message and never blocks startup

## Install

Download the latest build from [Releases](https://github.com/emberterm/emberterm/releases/latest). After
that, updates come from inside the app.

| System | File | First launch |
|---|---|---|
| **Windows** | `-setup.exe`, or the `.msi` | If SmartScreen warns: *More info* → *Run anyway* |
| **macOS** (Apple silicon and Intel) | `.dmg`, drag EmberTerm to Applications | Blocked once: allow it in **System Settings → Privacy & Security → Open Anyway** |

<details>
<summary><b>Why does my system warn me?</b></summary>

<br>

Windows installers are not code-signed yet. macOS builds are ad-hoc signed and not notarized, because
notarization needs a paid Apple Developer Program membership. See
[#62](https://github.com/emberterm/emberterm/issues/62) for the signing plan. Updates are checked against the
project's own signing key (the public key is in `tauri.conf.json`), whatever the system says about the installer.

On macOS, try to open the app first, then go to **System Settings → Privacy & Security**, scroll to
*Security*, click **Open Anyway** next to the EmberTerm message, and confirm with your password or Touch ID.
On macOS 15 and later, right-click → Open no longer gets past it. From a terminal, this clears the block too:

```sh
xattr -dr com.apple.quarantine /Applications/EmberTerm.app
```

</details>

**Privacy:** EmberTerm has no telemetry and sends nothing about you. Check for updates asks GitHub for the
latest release and its notes (anonymous requests to `github.com` and `api.github.com`); links open only when
you click them.

## Keyboard shortcuts

On macOS, use Cmd in place of Ctrl. Settings → Keyboard has the full list.

| Keys | Action |
|---|---|
| `Ctrl+Shift+P` | Command palette |
| `Ctrl+Shift+T` | New tab |
| `Ctrl+Shift+\` / `Ctrl+Shift+-` | Split the pane side by side / stacked |
| `Ctrl+Alt+arrows` | Move between panes |
| `Ctrl+Shift+W` | Close the pane, or the tab with its last pane |
| `Ctrl+Shift+Up` / `Ctrl+Shift+Down` | Previous / next command |
| `Ctrl+Shift+A` | Go to the pane that needs you |
| `Ctrl+Shift+E` | Copy the last command and its output |
| `Ctrl+Shift+F` | Find in the scrollback |
| `Ctrl+Shift+M` | Preview a Markdown file |
| `Ctrl+,` | Settings |

## Good to know

<details>
<summary><b>When does a pane ask for me, and how do I set up Claude Code?</b></summary>

<br>

A pane asks for you when a program in it sends `OSC 9` or `OSC 777`, rings the bell while a command runs, or
when a command of 10 seconds or more ends (not in cmd). Settings → Notifications has a switch for each and
the time.

Claude Code sends nothing in a terminal it does not recognise. To have it ring the bell when it needs your
permission or is done, add this to `~/.claude/settings.json`:

```json
{ "preferredNotifChannel": "terminal_bell" }
```

On macOS the desktop notification comes from Script Editor, and clicking it does not open the pane: use the
shortcut instead.

</details>

<details>
<summary><b>How does EmberTerm restore folders and commands?</b></summary>

<br>

It injects a prompt hook into Git Bash, WSL, PowerShell and zsh. zsh gets it through a `ZDOTDIR` of
EmberTerm's own that loads your startup files (from your own `ZDOTDIR`, if you set one) before adding its
`precmd` and `preexec` hooks. On macOS a profile with no arguments starts zsh or bash as a login shell, as
Terminal does. cmd does not restore its folder or commands.

The same hook tells EmberTerm when a command is running in Git Bash, WSL (needs bash 4.4+) and zsh, which is
what makes the question before closing a tab or pane accurate there, and it is what lets the Markdown preview
open after `cat` (a setting, off by default).

Commands that start with a space or look like they hold a secret (`token=`, `password:`) are not saved.

</details>

<details>
<summary><b>My folder is not restored in Git Bash or WSL</b></summary>

<br>

If your `~/.bashrc` *assigns* `PROMPT_COMMAND=...` or `PS0=...`, it replaces the hook. Append instead:

```sh
PROMPT_COMMAND="${PROMPT_COMMAND:+$PROMPT_COMMAND;}your_command"
```

</details>

## Technology stack

EmberTerm is a [Tauri 2](https://tauri.app) app: a [Rust](https://www.rust-lang.org) core runs the shells
through `portable-pty`, and a [Svelte 5](https://svelte.dev) interface draws them with
[xterm.js](https://xtermjs.org). It is one pnpm and Cargo workspace:

```
packages/
  desktop/   Rust/Tauri core: PTY, shell hooks, config, profiles, session file, file preview, IPC
  app/       Svelte 5 UI: xterm.js, tabs, panes, Markdown preview, settings, themes (@emberterm/app)
  ui/        Shared Svelte components (@emberterm/ui)
```

[CLAUDE.md](CLAUDE.md) has the architecture, file map and IPC reference.

## Development

You need [Rust](https://rustup.rs) 1.85+, [Node.js](https://nodejs.org) 22+, [pnpm](https://pnpm.io) 9+, and
WebView2 on Windows (preinstalled on Windows 11) or the Xcode command line tools on macOS.

```sh
git clone https://github.com/emberterm/emberterm
cd emberterm
pnpm install
pnpm dev      # desktop app with hot reload
```

```sh
pnpm turbo check test build                               # frontend: types, tests, build
cargo test --manifest-path packages/desktop/Cargo.toml    # Rust tests
cd packages/desktop && cargo tauri build                  # installers, in target/release/bundle/
```

## Contributing

Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first. Report security issues privately as
described in [SECURITY.md](SECURITY.md).

## License

Licensed under the [MIT License](LICENSE).

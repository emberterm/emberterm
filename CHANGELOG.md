# Changelog

All notable changes are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org).

## [Unreleased]

### Added

- **Snake:** "Play Snake" in the command palette, for while a build runs. It pauses by itself and says why when a command ends, when a program asks for you, or when you leave the window. Your shells keep running behind it.

## [2.0.0] - 2026-12-22

### Highlights

- **As many panes as fit:** split any pane, move between panes with Ctrl+Alt+arrows (Cmd+Alt on macOS), and get the whole layout back after a restart.
- **Know when a tab needs you:** a badge, a ring around the pane and a desktop notification when a program asks for you or a long command ends.
- **Workspaces and SSH hosts:** save a set of tabs under a name and open it again; open the hosts of your `~/.ssh/config` from the menu.
- **Find your way in the output:** jump from prompt to prompt, and see failed commands marked in red.
- **A new look:** a redesigned Settings, a new logo, six more color schemes, and a warm charcoal Ember Dark. Pick GitHub Dark to get the old look back.
- **Changed keys:** Ctrl+Shift+W now closes the pane you are in, and the tab only with its last pane. A shell that exits closes only its own pane.

### Added

- **More than two panes per tab:** Ctrl+Shift+\ and Ctrl+Shift+- split the pane you are in, with its shell and folder, as often as both halves keep at least 20 columns and 5 rows. The command palette still offers every shell. Ctrl+Alt+arrows (Cmd+Alt on macOS) move between panes; in a tab with one pane those keys go to the program. A line in the accent color marks the pane you are in, and the tab title and status bar follow it. (#111)
- **Workspaces:** save some or all of your tabs under a name, with their splits, titles and folders, and open them again next to the tabs you have. "Save tabs as workspace…", "Open workspace" and "Delete workspace…" are in the command palette. Each one is a file in `workspaces/` in the settings folder and never contains your command history. (#109)
- **SSH hosts:** the hosts of `~/.ssh/config` are in the menu beside `+` and in the command palette, for a new tab or a split. EmberTerm runs your own `ssh`, so keys and passwords stay between you and it. A restored host, or one whose connection was lost, waits for Enter to connect. (#108)
- **Notifications:** a "needs you" badge marks a tab when a program in it asks for you (`OSC 9`, `OSC 777`, or the bell while a command runs) or when a command of 10 seconds or more ends. A visible pane you are not in gets a yellow ring, and a desktop notification shows while EmberTerm is in the background. Ctrl+Shift+A goes to the pane that asked last. Settings → Notifications turns each off. (#106)
- **Jump between commands:** Ctrl+Shift+Up and Ctrl+Shift+Down (Cmd on macOS) scroll to the previous or next prompt and tint it for a moment. Also in the command palette. (#107)
- **Failed commands are marked:** a red bar beside the command; hover it for the exit code and the time. Ctrl+C is not a failure. Git Bash, WSL, PowerShell and zsh; not cmd. (#107)
- **Six color schemes:** Blueprint, Amber CRT, Moss, Aubergine, Newsprint (light) and High Contrast, for 13 in total. High Contrast keeps every terminal color at 7:1 or more, except normal black. (#115)

### Changed

- **Ctrl+Shift+W closes one pane:** the one you are in, and the tab only when it is the last pane. It used to close the whole tab. It still asks first when a program is running, and so does the ✕ of a pane now. (#111)
- **A shell that exits closes only its own pane:** when the first pane's shell ended, the whole tab used to close. (#111)
- **Dividers stay where you put them:** the position of the divider between two panes is saved with the session, and a duplicated tab or a workspace keeps it. It used to go back to the middle. (#110)
- **Bell sound** moved from Settings → Terminal to Settings → Notifications. (#106)
- **New logo:** a glowing coal with the prompt cut through it, in the title bar, the welcome screen, Settings → About and the app icon. The title bar shows only the mark, which leaves more room for tabs.
- **Ember Dark has its own look:** the default scheme is now a warm charcoal with an orange cursor. It used to be nearly the same as GitHub Dark, so pick GitHub Dark to get the old look back. (#116)
- **Settings, redesigned:** everything about looks (theme, font, cursor, padding) is on the Appearance page, theme cards show a small preview, and every setting is one row with its control on the right. The title and close button stay in place while a page scrolls. (#113)
- **Settings search:** finds the settings themselves, from every page, and you can change them right in the results. "bell", "clipboard", "markdown" and "update" used to find nothing. (#113)
- **Profiles:** one list with a "Default" badge and "Make default". Leaving the profile editor with unsaved edits asks first. (#113)

### Fixed

- **Readable color schemes:** tab, status bar and command palette labels have enough contrast in every built-in scheme. "UTF-8 · LF" was invisible in Dracula and Solarized Dark. (#114)
- **Selected text:** shows in every scheme, imported ones included. In Ember Light it showed nothing. A scheme can set the color with `terminal.selectionBackground`. (#114)
- **Bold text in Solarized Dark:** keeps its color instead of turning grey. (#114)
- **Settings and the keyboard:** opening Settings moves the keyboard into it, and closing it returns to the pane you were in. Before, your typing went to the shell behind it and Escape did nothing until you clicked inside. Tab stays inside, and window shortcuts such as new tab wait until Settings is closed. (#112)
- **Command palette and the keyboard:** closing the palette, with Escape, a click outside, the shortcut or by picking an entry, returns to the pane you were in. Before, your typing was lost until you clicked the pane.
- **Escape in Settings:** it still works after the button you pressed goes away, for example when you import a theme, make a profile the default or remove an environment variable. Before, the keyboard did nothing until you clicked inside or pressed Tab.
- **Settings that could not be saved:** the control goes back to its old value and a message says why. Most settings showed nothing. (#113)
- **Main buttons:** the text is black or white, whichever reads better on the theme's accent color. It was always white. (#113)
- Git Bash, WSL and zsh now report a folder whose name contains `#`, `?` or a line break as a valid `file:` URL, so other terminals and tools that read OSC 7 no longer cut it short (#103).
- **Exit status in Git Bash and WSL:** commands you add to `PROMPT_COMMAND` after EmberTerm's now see the real `$?`. It was always 0. (#105)

## [1.5.1] - 2026-12-11

### Highlights

- **Lighter background tabs:** a hidden tab no longer redraws while its program prints, and switching back to a recent tab reuses its GPU renderer.
- **Faster restore:** all restored shells start at once, so the window is usable sooner.
- **No stuck status bar:** a `git` lookup that hangs is stopped after 10 seconds.

### Changed

- **Background tabs:** a hidden tab no longer redraws on every frame of its output.
- **Tab switching:** switching back to one of the last few tabs reuses its GPU renderer instead of starting a new one.
- **Faster restore:** the shells of a restored session start all at once instead of one after another, so the window is usable sooner with many tabs.
- **Closing a tab with a running command:** the "is something running" check reads only process names and parents, about 5 times faster.

### Fixed

- **Status bar git:** after `cd`, the branch is looked up once for the new folder instead of also for the folder just left.
- **Status bar git:** a `git` call that hangs is stopped after 10 seconds instead of holding the lookup for that folder forever.

## [1.5.0] - 2026-12-11

### Highlights

- **Security fixes:** the status bar's `git` lookup no longer runs filter programs from a repository's own config, and network or device paths are refused before the file system is asked. Updating is recommended.
- **zsh on macOS:** zsh now gets its own hook, so folders and last commands are restored, the status bar shows the folder and branch, and shells start as login shells.
- **Splits keep their content:** splitting a tab or closing its split no longer clears the left pane or resets a full-screen program in it.
- **Shift+Enter:** adds a new line in the multi-line prompts of AI coding CLIs instead of sending the message.

### Added

- **Shift+Enter:** sends ESC + Enter instead of a plain Enter, so multi-line prompts in AI coding CLIs (Claude Code and others) get a new line instead of being sent. (#86)

### Fixed

- **Split panes:** splitting a tab or closing its split no longer clears the left pane. Its scrollback is kept, and a full-screen program in it (vim, an AI coding CLI) keeps its screen and its mouse and paste modes. (#83)
- **zsh:** zsh (the macOS default) now gets its own hook, so its folder and last commands are restored, the status bar shows its folder and branch, and closing a tab knows when a command is running. Before, it got the bash hook, which zsh ignores, and the restored history stayed in the environment of every program it started. Plain `sh` no longer gets that environment either. On macOS, a profile with no arguments starts zsh or bash as a login shell, so `~/.zprofile` (Homebrew's `PATH`) is read. (#84)
- **Second launch:** starting EmberTerm while it is already running now brings the open window to the front instead of opening a second one. Two windows each saved their own tabs over the same `session.json`, so whichever closed last decided what came back. (#85)
- **macOS keys:** Cmd+Shift+F opens find in the terminal, and Cmd+C copies the selection and never reaches the shell as ^C. Ctrl+C is still the interrupt. (#86)

### Security

- **Saved command history:** more commands that hold a secret are kept out of `session.json`: a secret inside a longer name (`AWS_SECRET_ACCESS_KEY=`), a password in a URL, `--password value`, `curl -u user:pass`, PowerShell's `-AsPlainText`, and everything "Copy last command + output" would mask. (#87)
- **Status bar git calls:** `git` no longer runs filter programs set by a repository's own config, a nested bare repository or a submodule. The folder comes from terminal output, which a program can forge.
- **Network folders:** every spelling of a network or device path is now refused before the file system is asked, for the status bar and for a restored or duplicated tab's folder.

## [1.4.0] - 2026-12-03

### Highlights

- **Copy last command + output:** press Ctrl+Shift+E to copy the last command and what it printed as text, with obvious secrets masked, ready to paste into an AI assistant.
- **Smaller and lighter:** the Windows executable is about a third smaller (16.4 MiB to 11.2 MiB), the status bar starts fewer `git` processes, and window resizes and large pastes cost much less.
- **No more frozen panes:** a pane no longer stops updating when a program's synchronized-output frame is split across reads or never ends.

### Added

- **Copy last command + output:** press Ctrl+Shift+E, or use the right-click menu or the command palette, to copy the last command and what it printed as text, ready to paste into an AI assistant. Obvious secrets are masked, and a "raw" variant skips masking. It uses the prompt marks from Git Bash, WSL and PowerShell; elsewhere (cmd, or after `clear`) it copies the last screen.

### Changed

- **Release build:** the release profile (LTO, one codegen unit, size optimization, stripped symbols) was in a place Cargo ignores, so it never applied. It now does, and the Windows executable is about a third smaller (16.4 MiB to 11.2 MiB). (#71)
- **Git status bar:** the branch and change counts now cost one `git` process on a clean folder (two when files changed) instead of three, and only a prompt in the visible tab triggers a lookup. Background tabs no longer spawn git, and a burst of prompts runs one follow-up lookup instead of one each. (#72)
- **Window resize:** the shell is told a new size only when it changes, at most every 100 ms during a drag, and only for the visible tab. Before, every tab sent a resize on every resize tick, and each one made the shell redraw. (#73)
- **Pasting:** terminal input is sent to the shell as raw bytes instead of a list of numbers, so a large paste no longer spends time and memory on encoding it. Handing 1 MB to the backend took about 220 ms and now takes about 20 ms. (#74)

### Fixed

- **Terminal output:** a pane no longer freezes when a program's synchronized-output frame (DEC 2026) ends in a different read than it starts, or never ends. A frame that stays open is shown after 200 ms or 1 MB, and the last output before a shell exits is no longer dropped. (#70)

## [1.3.1] - 2026-11-25

### Highlights

- **Markdown preview:** Ctrl+click on a file name printed by `ls docs/` now opens the file instead of "file not found".

### Fixed

- **Markdown preview:** Ctrl+click on a file name printed by `ls docs/` (a name that is not in the pane's folder) now opens the file when it is the only match in a subfolder, instead of "file not found".

## [1.3.0] - 2026-11-23

### Highlights

- **Markdown preview:** Ctrl+click a `.md` file name in the output to read it rendered next to the terminal.
- **Updates wait for you:** Check for updates shows what changed in every release since yours, and installs only when you click Install.

### Added

- **Markdown preview:** Ctrl+click a `.md` file name in the output, use "Preview Markdown file" in the command palette, or press Ctrl+Shift+M to read the file rendered next to the terminal, with tables, task lists, highlighted code and local images. It reloads when the file changes. A setting, off by default, opens it after `cat README.md`.
- **Updates wait for you:** Check for updates now shows what changed in every release since yours and installs only when you click Install. The card warns how many tabs have a program running, since installing restarts EmberTerm, and it falls back to the newest release's notes when GitHub cannot be reached.

## [1.2.0] - 2026-11-17

### Highlights

- **Your commands come back:** a reopened tab remembers its last 10 commands, so Up recalls them in Git Bash, WSL and pwsh.
- **Right-click menu fix:** the terminal menu is no longer hidden behind the status bar near the bottom of the window.

### Added

- **Command history per tab:** a reopened tab remembers its last 10 commands, so Up recalls them in Git Bash, WSL and pwsh. Commands that start with a space or look like they contain a secret (`token=`, `password:`, `Authorization`, ...) are skipped, but the filter is best effort and `session.json` is plain text. (#50)

### Fixed

- The terminal right-click menu is no longer hidden behind the status bar when you open it near the bottom of the window.

## [1.1.0] - 2026-11-09

### Highlights

- **Duplicate a tab:** right-click a tab and choose Duplicate to open a new shell with the same profile, folder and split layout.
- **Context menus stay on screen:** Find… and the last tab-menu items are no longer cut off when you right-click near the bottom or right edge.
- **Terminal links open reliably:** Ctrl-clicking a URL opens the system browser, and a failure shows a toast.

### Added

- **Duplicate tab:** the tab right-click menu has a Duplicate item that opens a new shell next to the tab with the same profile and folder, split the same way, and keeps a custom title. Scrollback and running programs are not copied. (#42)

### Fixed

- **Context menus stay on screen:** the terminal and tab right-click menus are clamped using their measured size instead of a fixed guess, so Find… and the last tab items are no longer cut off near the bottom or right edge. (#44)
- **Terminal links open in the system browser:** Ctrl-clicking a URL in the output now goes through the opener plugin instead of the webview's own `window.open`. Only parseable `http(s)` links are handled, and a failed open raises a toast instead of failing silently. (#39)

## [1.0.0] - 2026-10-28

First stable release.

### Highlights

- **Your session comes back:** closing and reopening restores every tab, split, title and folder, and a broken config, profile or session file is set aside with a toast instead of blocking startup.
- **A shell per tab:** Git Bash, WSL, PowerShell and cmd, side by side or stacked in splits, with busy and unread marks on background tabs and a prompt before closing a running one.
- **Fast under load:** WebGL rendering, batched and acknowledged PTY output, and a status bar with the folder, git branch and changes.
- **Security review before 1.0:** the status bar's git calls, programs setting the clipboard, profile ids, the app's Content Security Policy, the updater's TLS dependency and the release pipeline were hardened. (#17, #18, #19, #20, #21, #22)
- **Update in one click:** Settings → About → Check for updates, verified against the project's signing key.

### Changed

- **Programs can no longer set the clipboard by default:** OSC 52 writes are ignored until you turn on Settings → Terminal → Let programs set the clipboard, because text from a malicious file or host could otherwise replace what you copied. tmux and vim clipboard sync over ssh needs the setting. Payloads over 100,000 bytes are always refused. (#18, #28)

### Security

- **Status bar git calls:** `git` no longer runs in a network path or a missing folder and runs with `core.fsmonitor` off and without repository locks. The folder comes from terminal output, which a program can forge. (#17, #24)
- **Profile ids:** limited to letters, digits, `-` and `_`, so an id such as `../x` can no longer write or delete files outside the profiles folder. (#19, #23)
- **Content Security Policy:** the app window now has one. (#20, #25)
- **Updater TLS:** updated `rustls-webpki` and `webpki-root-certs` (RUSTSEC-2026-0382, RUSTSEC-2026-0383). (#21, #26)
- **Release pipeline:** workflow actions are pinned to commit SHAs and Dependabot keeps them current. (#22, #27)

## [0.4.0] - 2026-10-22

### Added

- Reorder tabs by dragging, from the context menu, or with the keyboard.

### Fixed

- The status bar git branch and changes refresh when a command finishes.
- The console window no longer flashes when the status bar runs `git` on Windows.

## [0.3.0] - 2026-10-17

### Added

- A folder picker for a profile's working directory in Settings.

## [0.2.0] - 2026-10-17

### Added

- A universal macOS build in the release workflow.

### Changed

- PTY output is coalesced into batched channel sends and acknowledged by the webview, and terminals render with the xterm.js WebGL addon, so heavy output stays responsive.

## [0.1.1] - 2026-10-16

### Changed

- One version for the whole repo, checked in CI and on release.

### Fixed

- Closing a tab when its shell exits, and closing the window with the last tab.
- Settings that were not wired up, and the confirm-close prompt for running programs.
- The status bar clock now follows the system clock.

## [0.1.0] - 2026-10-16

### Added

- Tabs with their own shell (Git Bash, WSL, PowerShell, cmd), split panes, and session restore for tabs, splits, titles and folders.
- Copy, paste, a right-click menu, and find in scrollback.
- Busy and unread indicators on background tabs.
- Seven built-in themes, VS Code theme import, a font picker, a command palette and a status bar.
- Window size, position and maximized state are remembered.
- One-click updates from Settings → About.
- Config, profiles and `session.json` hot-reload; a broken file is moved aside with a toast.

import { invoke, Channel } from "@tauri-apps/api/core";
import { toBytes } from "../terminal/outputSink.js";
import type { SavedSession, SavedTab } from "../stores/sessionSnapshot.js";
import type { InstalledFont } from "../utils/fontFamily.js";

export type SessionId = string;

// ── Session commands ──────────────────────────────────────────────────────────

export async function sessionCreate(opts: {
  /** Only for SSH panes, which keep their id when they connect again. */
  id?: SessionId;
  profileId?: string;
  /** Last folder this pane reported (OSC 7); the shell restores it if it still exists. */
  cwd?: string;
  /** Last commands of this pane, oldest first; the shell loads them into its history. */
  history?: string[];
  /** Secret the shell hook puts in its command marks; see session/nonces.ts. */
  nonce?: string;
  onOutput: (bytes: Uint8Array) => void;
}): Promise<SessionId> {
  const channel = new Channel<ArrayBuffer>();
  channel.onmessage = (msg) => opts.onOutput(toBytes(msg));
  return invoke("session_create", { id: opts.id ?? null, profileId: opts.profileId ?? null, cwd: opts.cwd ?? null, history: opts.history ?? null, nonce: opts.nonce ?? null, onOutput: channel });
}

/** The bytes go as the raw request body (arguments would become a JSON array of numbers, 4x the size). */
export async function sessionWrite(id: SessionId, data: Uint8Array): Promise<void> {
  return invoke("session_write", data, { headers: { id } });
}

export async function sessionResize(id: SessionId, cols: number, rows: number): Promise<void> {
  return invoke("session_resize", { id, cols, rows });
}

/** True while a program is still running inside the session's shell. */
export async function sessionBusy(id: SessionId): Promise<boolean> {
  return invoke("session_busy", { id });
}

/** xterm has parsed `bytes` more of this session's output; Rust waits for this under a flood. */
export async function sessionAck(id: SessionId, bytes: number): Promise<void> {
  return invoke("session_ack", { id, bytes });
}

export async function sessionClose(id: SessionId): Promise<void> {
  return invoke("session_close", { id });
}

/** A host of ~/.ssh/config. */
export interface SshHost {
  name: string;
  user: string | null;
  address: string | null;
}

/** Hosts of ~/.ssh/config, read on each call; empty without an ssh program or a config. */
export async function sshHosts(): Promise<SshHost[]> {
  return invoke("ssh_hosts");
}

/** Font families installed on this computer. */
export async function fontList(): Promise<InstalledFont[]> {
  return invoke("font_list");
}

// ── Config commands ───────────────────────────────────────────────────────────

export async function configGet(): Promise<unknown> {
  return invoke("config_get");
}

export async function configUpdate(patch: Record<string, unknown>): Promise<unknown> {
  return invoke("config_update", { patch });
}

// ── Profile commands ──────────────────────────────────────────────────────────

export interface Profile {
  id: string;
  name: string;
  shell: string;
  args: string[];
  cwd: string;
  env: Record<string, string>;
}

export async function profileList(): Promise<Profile[]> {
  return invoke("profile_list");
}

export async function profileUpsert(profile: Profile): Promise<void> {
  return invoke("profile_upsert", { profile });
}

export async function profileDelete(id: string): Promise<void> {
  return invoke("profile_delete", { id });
}

export interface BuiltinProfileSpec {
  id: string;
  name: string;
  shell: string;
  args: string[];
  description: string;
}

/** Probe the system for known shells and return those that are installed. */
export async function detectBuiltinProfiles(): Promise<BuiltinProfileSpec[]> {
  return invoke("detect_builtin_profiles");
}

// ── Utility commands ──────────────────────────────────────────────────────────

export interface GitStatus {
  branch: string | null;
  dirty: boolean;
  insertions: number;
  deletions: number;
}

/** Returns git status (branch, dirty flag, line diff counts) for the given directory. */
export async function gitStatus(cwd: string): Promise<GitStatus> {
  return invoke<GitStatus>("git_status", { cwd });
}

export interface StartupWarning {
  file: string;
  message: string;
  backup?: string | null;
}

export async function sessionLoad(): Promise<{ session: SavedSession | null; warning: StartupWarning | null }> {
  return invoke("session_load");
}

export async function sessionSave(session: SavedSession): Promise<void> {
  return invoke("session_save", { session });
}

/** Warnings from loading config/profiles at startup (drained on read). */
export async function startupWarnings(): Promise<StartupWarning[]> {
  return invoke("startup_warnings");
}

/** A named set of tabs; `id` is its file name without the extension. */
export interface Workspace {
  id: string;
  name: string;
  tabs: SavedTab[];
}

/** Reads the workspace files; broken ones are moved aside and reported in `warnings`. */
export async function workspaceList(): Promise<{ workspaces: Workspace[]; warnings: StartupWarning[] }> {
  return invoke("workspace_list");
}

/** False if the name is taken and `replace` is false; nothing is saved then. */
export async function workspaceSave(name: string, tabs: SavedTab[], replace: boolean): Promise<boolean> {
  return invoke("workspace_save", { name, tabs, replace });
}

export async function workspaceDelete(id: string): Promise<void> {
  return invoke("workspace_delete", { id });
}

/** Returns true when no config.toml exists yet (first run). */
export async function configIsFirstRun(): Promise<boolean> {
  return invoke<boolean>("config_is_first_run");
}

// ── Markdown preview commands ─────────────────────────────────────────────────

export interface FilePreview {
  path: string;
  text: string;
  size: number;
  mtime_ms: number;
}

export type PreviewErrorCode =
  | "not_found" | "too_large" | "not_markdown" | "not_an_image" | "not_a_file" | "unresolvable" | "io";

/** What a failed preview command rejects with (mirrors `PreviewError` in preview.rs). */
export interface PreviewError {
  code: PreviewErrorCode;
  limit?: number;
  reason?: string;
  message?: string;
}

/** Reads a Markdown file (at most 1 MB) for the preview panel. */
export async function filePreview(path: string): Promise<FilePreview> {
  return invoke("file_preview", { path });
}

/** Raw bytes of a local image (at most 5 MB) referenced by a document. */
export async function filePreviewImage(path: string): Promise<Uint8Array> {
  return new Uint8Array(await invoke<ArrayBuffer>("file_preview_image", { path }));
}

/** Last-modified time in ms, for live reload. */
export async function filePreviewStat(path: string): Promise<number> {
  return invoke("file_preview_stat", { path });
}

// ── Release notes ─────────────────────────────────────────────────────────────

export interface ReleaseNote {
  tag: string;
  version: string;
  published_at: string | null;
  body: string;
  url: string;
}

export type ReleasesErrorCode = "network" | "rate_limited" | "status" | "parse";

/** Stable releases from GitHub, newest first (at most 30), for the in-between notes of an update. */
export async function releasesFetch(): Promise<ReleaseNote[]> {
  return invoke("releases_fetch");
}

/** Turns a path typed or printed in a pane into a Windows path, using that pane's shell and folder. */
export async function previewResolve(opts: { profileId?: string; cwd: string; raw: string }): Promise<string> {
  return invoke("preview_resolve", { profileId: opts.profileId ?? null, cwd: opts.cwd, raw: opts.raw });
}

/** Shows a desktop notification; clicking it (Windows) brings the window up and fires `notification:clicked`. */
export function notificationShow(sessionId: string, title: string, body: string): Promise<void> {
  return invoke<void>("notification_show", { sessionId, title, body });
}

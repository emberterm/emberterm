/// Runs after $PROFILE so prompt themes (oh-my-posh, starship) are wrapped, not replaced.
/// `[char]27` instead of `` `e `` keeps Windows PowerShell 5.1 working. The original prompt runs
/// before anything is printed, and the path is percent-encoded so the
/// OSC stays ASCII whatever the console code page is. It also marks where each prompt starts
/// (`133;ember-prompt`, for "copy last command + output"); never `133;A`, which the app reads as
/// "idle" and which would turn off the process-tree busy check pwsh relies on.
///
/// After a command it reports `133;ember-done;<nonce>;<exit code>;<ms>`. Reading `$?` resets it, so a
/// silent `Write-Error` makes it false again for the user's prompt. A failed cmdlet has no exit code:
/// it reports 1, not the `$LASTEXITCODE` an earlier program left.
/// `__ember_seen` is the newest error at the last prompt: one from `$PROFILE` shares its history id
/// with the first command. Ctrl+C reports 130, as in bash.
/// The `$__ember_` names keep the user's prompt from seeing our locals instead of its own globals.
pub(super) const PROMPT: &str = r#"$global:__ember_prompt = $function:prompt
function global:prompt {
  $__ember_ok = $?
  $__ember_code = $executionContext.SessionState.PSVariable.GetValue('global:LASTEXITCODE')
  $__ember_h = Get-History -Count 1
  $__ember_err = $global:Error | Select-Object -First 1
  if (-not $__ember_ok) { Write-Error 'ember' -ErrorAction Ignore }
  $o = & $global:__ember_prompt
  $p = $executionContext.SessionState.Path.CurrentFileSystemLocation.ProviderPath
  $e = ($p -split '\\' | ForEach-Object { [uri]::EscapeDataString($_) }) -join '/'
  [Console]::Write("$([char]27)]7;file://localhost/$e$([char]27)\")
  [Console]::Write("$([char]27)]133;ember-prompt$([char]27)\")
  $h = $__ember_h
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
      $s = "$($h.ExecutionStatus)"
      $psErr = $__ember_err -and -not [object]::ReferenceEquals($__ember_err, $global:__ember_seen) -and $__ember_err.InvocationInfo.HistoryId -eq $id -and $__ember_err.FullyQualifiedErrorId -notmatch '^NativeCommandError|^ProgramExitedWithNonZeroCode'
      $c = if ($s -eq 'Stopped') { 130 } elseif ($__ember_ok) { 0 } elseif ($psErr -or $s -eq 'Failed' -or -not $__ember_code) { 1 } else { $__ember_code }
      $ms = [long][Math]::Max(0, ($h.EndExecutionTime - $h.StartExecutionTime).TotalMilliseconds)
      [Console]::Write("$([char]27)]133;ember-done;$global:__ember_nonce;$c;$ms$([char]27)\")
    }
  }
  $global:__ember_seen = $global:Error | Select-Object -First 1
  $o
}"#;

#[cfg(test)]
#[path = "pwsh_hook_test.rs"]
mod tests;

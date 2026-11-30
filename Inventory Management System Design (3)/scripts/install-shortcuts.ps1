# scripts/install-shortcuts.ps1
# Creates (or removes) the "Felta Inventory" shortcut on the Desktop and, optionally, in the Windows
# Startup folder so Felta is already running when you sit down.
#
# Normally started through install-shortcut.bat / remove-shortcuts.bat — just double-click those.
#
#   -Startup   also start Felta (quietly, without opening the browser) whenever you sign in to Windows
#   -Remove    delete the shortcuts instead of creating them
#
# Moved or renamed the Felta folder? Run install-shortcut.bat again so the shortcuts point to the new place.

param(
  [switch]$Startup,
  [switch]$Remove,
  [string]$DesktopDir = [Environment]::GetFolderPath('Desktop'),
  [string]$StartupDir = [Environment]::GetFolderPath('Startup')
)

$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$launcher = Join-Path $root 'start-felta.bat'
$icon = Join-Path $PSScriptRoot 'felta.ico'
$linkName = 'Felta Inventory.lnk'
$desktopLink = Join-Path $DesktopDir $linkName
$startupLink = Join-Path $StartupDir $linkName

if ($Remove) {
  $removed = $false
  foreach ($link in @($desktopLink, $startupLink)) {
    if (Test-Path $link) {
      Remove-Item $link -Force
      Write-Host "Removed: $link"
      $removed = $true
    }
  }
  if (-not $removed) { Write-Host 'There were no Felta shortcuts to remove.' }
  return
}

if (-not (Test-Path $launcher)) {
  throw "Cannot find start-felta.bat at $launcher. Run this from inside the Felta folder."
}

function New-FeltaShortcut([string]$Path, [string]$Arguments, [int]$WindowStyle) {
  $shell = New-Object -ComObject WScript.Shell
  $link = $shell.CreateShortcut($Path)
  $link.TargetPath = $launcher
  $link.Arguments = $Arguments
  $link.WorkingDirectory = $root
  $link.Description = 'Felta Inventory'
  $link.WindowStyle = $WindowStyle   # 1 = normal window, 7 = minimised
  if (Test-Path $icon) { $link.IconLocation = "$icon,0" }
  $link.Save()
}

New-Item -ItemType Directory -Force -Path $DesktopDir | Out-Null
New-FeltaShortcut -Path $desktopLink -Arguments '' -WindowStyle 1
Write-Host "Desktop shortcut created: $desktopLink"

if ($Startup) {
  New-Item -ItemType Directory -Force -Path $StartupDir | Out-Null
  # /background: start the server but don't pop the browser open every time Windows starts
  New-FeltaShortcut -Path $startupLink -Arguments '/background' -WindowStyle 7
  Write-Host "Will start automatically when you sign in to Windows: $startupLink"
}

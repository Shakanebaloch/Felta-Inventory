@echo off
rem ---------------------------------------------------------------------------
rem  Removes the Felta Inventory shortcuts (Desktop and Windows Startup) created by install-shortcut.bat.
rem  Your data is not touched.
rem ---------------------------------------------------------------------------
setlocal
cd /d "%~dp0"
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\install-shortcuts.ps1" -Remove
echo.
pause

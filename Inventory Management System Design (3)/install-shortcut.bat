@echo off
rem ---------------------------------------------------------------------------
rem  Puts a "Felta Inventory" icon on your Desktop.
rem  Run this once (double-click it). Run remove-shortcuts.bat to undo it.
rem ---------------------------------------------------------------------------
setlocal
cd /d "%~dp0"

echo.
echo   This puts a "Felta Inventory" icon on your Desktop.
echo.
choice /C YN /M "  Also start Felta automatically whenever you sign in to Windows"
if errorlevel 2 (set "STARTUP_OPTION=") else (set "STARTUP_OPTION=-Startup")
echo.

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\install-shortcuts.ps1" %STARTUP_OPTION%
if errorlevel 1 (
  echo.
  echo   The shortcut could not be created. Please read the message above.
  echo.
  pause
  exit /b 1
)

echo.
echo   Done. Double-click "Felta Inventory" on your Desktop to start the system.
echo.
pause

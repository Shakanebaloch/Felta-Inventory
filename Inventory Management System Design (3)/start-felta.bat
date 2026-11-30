@echo off
rem ---------------------------------------------------------------------------
rem  Felta Inventory launcher.  Double-click this file to start the system.
rem
rem  It checks that Node.js is installed, builds the app the first time if needed,
rem  starts the server and opens Felta in your web browser.
rem
rem    start-felta.bat              start and open the browser
rem    start-felta.bat /background  start without opening the browser
rem                                 (this is what the Windows Startup shortcut uses)
rem ---------------------------------------------------------------------------
setlocal
title Felta Inventory
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 goto no_node

if exist "dist\index.html" goto start
if not exist "node_modules\vite\bin\vite.js" goto not_built

echo.
echo   Preparing Felta for first use. This only happens once and takes a moment...
echo.
node "node_modules\vite\bin\vite.js" build
if errorlevel 1 goto build_failed

:start
rem A leftover marker from an earlier stop must not hide a genuine failure this time
del "%TEMP%\felta-stopped.flag" >nul 2>nul
if /i "%~1"=="/background" (set "FELTA_OPEN_BROWSER=0") else (set "FELTA_OPEN_BROWSER=1")
node --disable-warning=ExperimentalWarning "server\index.js"
set "NODE_EXIT=%errorlevel%"

rem stop-felta.bat leaves this marker, so a deliberate stop is not reported as a problem
if exist "%TEMP%\felta-stopped.flag" (
  del "%TEMP%\felta-stopped.flag" >nul 2>nul
  exit /b 0
)
if not "%NODE_EXIT%"=="0" goto failed
exit /b 0

:no_node
echo.
echo   Felta Inventory needs Node.js, and it is not installed on this computer.
echo.
echo     1. Go to https://nodejs.org and download the LTS version.
echo     2. Install it. The default options are fine.
echo     3. Double-click this file again.
echo.
pause
exit /b 1

:not_built
echo.
echo   This copy of Felta has not been built yet, and it does not have the files needed to build it.
echo   Please use the complete Felta folder you were given, which includes the "dist" folder.
echo.
pause
exit /b 1

:build_failed
echo.
echo   Felta could not be prepared for first use. Please read the messages above.
echo.
pause
exit /b 1

:failed
echo.
echo   Felta stopped because of a problem. Please read the messages above.
echo.
pause
exit /b 1

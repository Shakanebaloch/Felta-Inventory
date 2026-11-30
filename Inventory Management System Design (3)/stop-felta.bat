@echo off
rem ---------------------------------------------------------------------------
rem  Stops Felta Inventory if it is running in the background.
rem  (If its window is open you can simply close that window instead.)
rem ---------------------------------------------------------------------------
setlocal

rem Which port is Felta on? Standard is 3001; a PORT line in the ".env" settings file changes it
set "P=3001"
if not exist "%~dp0.env" goto after_env
for /f "usebackq eol=# tokens=1,* delims==" %%A in ("%~dp0.env") do if /i "%%A"=="PORT" set "P=%%B"
set P=%P: =%
set P=%P:"=%
:after_env
if defined PORT set "P=%PORT%"

rem Only stop the program on that port if it really is Felta
curl.exe -s --max-time 2 "http://127.0.0.1:%P%/api/health" 2>nul | findstr /C:"felta-inventory" >nul
if errorlevel 1 goto not_running

rem Tell the launcher window this is a deliberate stop, so it closes quietly instead of reporting a problem
echo stopped> "%TEMP%\felta-stopped.flag"

set "STOPPED="
for /f "tokens=5" %%A in ('netstat -ano ^| findstr /R /C:":%P% .*LISTENING"') do (
  taskkill /PID %%A /F >nul 2>nul
  set "STOPPED=1"
)

if defined STOPPED (
  echo.
  echo   Felta Inventory has been stopped.
  echo.
  exit /b 0
)
del "%TEMP%\felta-stopped.flag" >nul 2>nul

:not_running
echo.
echo   Felta Inventory is not running.
echo.
exit /b 0

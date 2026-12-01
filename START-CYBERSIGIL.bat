@echo off
setlocal
title CYBERSIGIL launcher
cd /d "%~dp0desktop"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js was not found. Install the LTS version from https://nodejs.org, restart the PC, and run this again.
  pause & exit /b 1
)

where py >nul 2>nul && goto :pyok
where python >nul 2>nul && goto :pyok
echo Python 3.10+ was not found. Install it from https://www.python.org/downloads/ ^(tick "Add python.exe to PATH"^), restart the PC, and run this again.
pause & exit /b 1
:pyok

if not exist "node_modules\electron\package.json" (
  echo First run: installing the desktop shell ^(one time, needs internet^)...
  call npm install --no-audit --no-fund --ignore-scripts=false
)

rem npm can finish without downloading the Electron program itself (network/antivirus hiccup) - repair that.
if not exist "node_modules\electron\dist\electron.exe" (
  echo Downloading the Electron runtime...
  if exist "node_modules\electron\install.js" (
    pushd node_modules\electron
    node install.js
    popd
  )
)
if not exist "node_modules\electron\dist\electron.exe" (
  echo.
  echo Electron could not be downloaded. Check your internet / antivirus / VPN, then run this file again.
  echo If it keeps failing, delete the folder desktop\node_modules and run this file again.
  pause & exit /b 1
)

if not exist "..\frontend\dist\index.html" (
  echo Building the interface...
  call npm run build-ui
  if errorlevel 1 ( echo UI build failed. & pause & exit /b 1 )
)

rem The app creates its own Python environment on first launch (needs Python 3.10+ installed once).
start "" "node_modules\electron\dist\electron.exe" .
exit /b 0

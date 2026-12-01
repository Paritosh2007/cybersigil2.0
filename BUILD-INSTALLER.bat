@echo off
rem Builds a real installer (release\CYBERSIGIL Setup x.y.z.exe) that bundles Python, so end users need nothing installed.
setlocal
cd /d "%~dp0"
where python >nul 2>nul || ( echo Python 3.10+ is required to build. & pause & exit /b 1 )
where node   >nul 2>nul || ( echo Node.js is required to build. & pause & exit /b 1 )

echo [1/4] Building interface...
cd desktop && call npm install --no-audit --no-fund && call npm run build-ui || goto :fail
cd ..

echo [2/4] Freezing the backend with PyInstaller...
cd backend
if not exist .buildenv ( python -m venv .buildenv || goto :fail )
call .buildenv\Scripts\python.exe -m pip install -q -r requirements.txt pyinstaller || goto :fail
call .buildenv\Scripts\pyinstaller.exe --noconfirm --clean --name cybersigil-backend --distpath ..\desktop\_pyi --workpath ..\desktop\_pyi_work ^
  --collect-all ytmusicapi --collect-all yt_dlp --collect-all yt_dlp_ejs --collect-all certifi ^
  --hidden-import uvicorn.logging --hidden-import uvicorn.loops.asyncio --hidden-import uvicorn.protocols.http.h11_impl ^
  --hidden-import uvicorn.lifespan.on main.py || goto :fail
cd ..

echo [3/4] Staging...
if exist desktop\backend-bin rmdir /s /q desktop\backend-bin
xcopy /e /i /q desktop\_pyi\cybersigil-backend desktop\backend-bin >nul || goto :fail

echo [4/4] Packaging installer...
cd desktop && call npm run dist || goto :fail
echo.
echo Done. Installer is in desktop\release
if not "%CI%"=="true" pause
exit /b 0

:fail
echo.
echo BUILD FAILED - see the messages above.
if not "%CI%"=="true" pause
exit /b 1

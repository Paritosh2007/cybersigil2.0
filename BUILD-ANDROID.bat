@echo off
rem Builds the Android APK locally. Needs Node 20+, JDK 17 and the Android SDK (set ANDROID_HOME).
rem Easiest: let GitHub build it for you (Actions > Build & release > Run workflow).
cd /d "%~dp0mobile"
where bash >nul 2>nul || ( echo This script needs bash ^(Git for Windows includes it^). & pause & exit /b 1 )
bash build-android.sh
pause

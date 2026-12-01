@echo off
title CYBERSIGIL
cd /d "%~dp0"
where py >nul 2>nul && ( py -3 lite\launcher.py & exit /b )
where python >nul 2>nul && ( python lite\launcher.py & exit /b )
echo Python 3.10+ was not found. Install it from https://www.python.org/downloads/ (tick "Add python.exe to PATH"), restart the PC, and run this again.
pause

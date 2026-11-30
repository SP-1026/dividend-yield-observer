@echo off
setlocal
title Dividend Yield Observer
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0app\scripts\open-dashboard.ps1"
if errorlevel 1 (
  echo.
  echo Startup failed. Make sure Node.js is installed and the app folder is intact.
  pause
)
endlocal

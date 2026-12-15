@echo off
rem TaskBridge - one-time setup: start at sign-in, show tasks on unlock, desktop shortcut.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\windows\install.ps1"
echo.
pause

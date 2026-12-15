@echo off
rem TaskBridge - remove auto-start, the unlock task and the desktop shortcut. Your tasks are kept.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\windows\uninstall.ps1"
echo.
pause

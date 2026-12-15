@echo off
rem TaskBridge - run the hub in this window (close the window to stop it).
cd /d "%~dp0"
if exist "%~dp0python\python.exe" (
  "%~dp0python\python.exe" hub\server.py --open
  goto end
)
where py >nul 2>nul
if errorlevel 1 (
  python hub\server.py --open
) else (
  py -3 hub\server.py --open
)
:end
pause

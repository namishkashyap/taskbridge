@echo off
rem Double-click this to run share-signing-key.ps1. The window stays open so that the result can be read.
title Share the signing key with GitHub
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0share-signing-key.ps1"
echo.
pause

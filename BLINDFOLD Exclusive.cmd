@echo off
setlocal
set "BLINDFOLD_EXCLUSIVE_96=1"
start "" "%~dp0src-tauri\target\release\blindfold.exe"

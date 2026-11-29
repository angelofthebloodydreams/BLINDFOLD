@echo off
setlocal
set "BLINDFOLD_EXCLUSIVE_96=1"
start "" "%~dp0target\release\blindfold.exe"

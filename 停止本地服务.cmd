@echo off
cd /d "%~dp0"
if exist ".venv\Scripts\python.exe" (
  ".venv\Scripts\python.exe" -X utf8 launch.py stop
) else (
  python -X utf8 launch.py stop
)
if errorlevel 1 pause

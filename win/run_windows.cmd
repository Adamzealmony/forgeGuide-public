@echo off
setlocal
cd /d "%~dp0.."
where py >nul 2>nul
if not errorlevel 1 goto use_py
where python >nul 2>nul
if not errorlevel 1 goto use_python
echo Python 3.11+ not found. Install 64-bit Python from https://www.python.org/downloads/
set "RC=1"
goto done
:use_py
py -3 "win\windows_ready.py" %*
set "RC=%ERRORLEVEL%"
goto done
:use_python
python "win\windows_ready.py" %*
set "RC=%ERRORLEVEL%"
:done
if not "%RC%"=="0" pause
exit /b %RC%

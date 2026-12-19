@echo off
title Church presenter
cd /d "%~dp0"
set PORT=8765
set URL=http://localhost:%PORT%/
echo.
echo Church presenter
echo ================
echo.
echo This starts the app on this computer at %URL%
echo (microphone, output screens, camera, OBS and AI work there).
echo Keep this window open while you use the app.
echo Close this window when you are finished.
echo.

rem --- Prefer Python if it is installed (no installs needed otherwise) ---
set PY=
py -3 --version >nul 2>&1 && set PY=py -3
if not defined PY powershell -NoProfile -Command "$p=Get-Command python -ErrorAction SilentlyContinue; if ($p -and $p.Source -notlike '*WindowsApps*') { exit 0 } else { exit 1 }" && set PY=python
if defined PY goto runpython

rem --- No Python: use the bundled PowerShell server ---
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0server.ps1" -Port %PORT%
if errorlevel 1 goto failed
goto done

:runpython
%PY% -c "import socket,sys; s=socket.socket(); s.bind(('127.0.0.1', %PORT%)); s.close()" >nul 2>&1
if errorlevel 1 goto failed
rem Open the browser a moment after the server starts.
start /b cmd /c "timeout /t 2 >nul & start %URL%"
%PY% -m http.server %PORT% --bind 127.0.0.1
if errorlevel 1 goto failed
goto done

:failed
echo.
echo The app could not start. Port %PORT% may already be in use -
echo another copy may already be running. Try opening %URL%
echo in Chrome or Edge; if the Church presenter appears, use that tab.
echo Otherwise close the other program and double-click this file again.
echo.
pause

:done

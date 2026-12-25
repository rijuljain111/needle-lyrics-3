@echo off
cd /d "%~dp0"
wscript.exe //B //NoLogo "%~dp0Start-Needle3-Silent.vbs"
timeout /t 2 /nobreak >nul
if exist "C:\Program Files\Google\Chrome\Application\chrome.exe" (
  start "" "C:\Program Files\Google\Chrome\Application\chrome.exe" --app=http://127.0.0.1:4724 --start-maximized
) else if exist "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" (
  start "" "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --app=http://127.0.0.1:4724 --start-maximized
) else (
  start "" "http://127.0.0.1:4724"
)

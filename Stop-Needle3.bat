@echo off
title Stop Needle Lyrics 3
powershell -NoProfile -Command "$me = $PID; Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -ne $me -and $_.Name -eq 'node.exe' -and $_.CommandLine -like '*needle-lyrics-3*server.mjs*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }; Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -ne $me -and $_.Name -eq 'powershell.exe' -and $_.CommandLine -like '*needle-lyrics-3*smtc-watcher.ps1*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }"
echo Needle Lyrics 3 stopped.
pause

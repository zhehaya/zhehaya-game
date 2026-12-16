@echo off
chcp 65001 >nul
title 疯狂水世界 · 离线版
cd /d "%~dp0game"
set PORT=8765
where py >nul 2>nul
if %errorlevel%==0 (
  start "" "http://127.0.0.1:%PORT%/"
  py -m http.server %PORT% --bind 127.0.0.1
  goto :eof
)
where python >nul 2>nul
if %errorlevel%==0 (
  start "" "http://127.0.0.1:%PORT%/"
  python -m http.server %PORT% --bind 127.0.0.1
  goto :eof
)
echo 未检测到 Python。请直接双击 crazy-water-world-offline.html 游玩（无需服务器）。
pause

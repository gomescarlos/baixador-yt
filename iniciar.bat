@echo off
chcp 65001 >nul
title Baixador YT
cd /d "%~dp0"
where python >nul 2>nul
if errorlevel 1 (
  echo Python nao encontrado. Instale em https://www.python.org/downloads/ e marque "Add Python to PATH".
  pause
  exit /b 1
)
echo Verificando o yt-dlp...
python -m pip install -q -U -r servidor\requirements.txt
python servidor\servidor.py %*
pause

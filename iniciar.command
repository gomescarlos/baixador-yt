#!/bin/bash
# Mac: dê dois cliques neste arquivo. Linux: rode ./iniciar.command no terminal.
cd "$(dirname "$0")"
if ! command -v python3 >/dev/null 2>&1; then
  echo "Python 3 não encontrado. Instale em https://www.python.org/downloads/"
  read -r -p "Aperte Enter para fechar."
  exit 1
fi
echo "Verificando o yt-dlp..."
python3 -m pip install -q -U -r servidor/requirements.txt 2>/dev/null \
  || python3 -m pip install -q -U --user -r servidor/requirements.txt \
  || python3 -m pip install -q -U --break-system-packages -r servidor/requirements.txt
python3 servidor/servidor.py "$@"

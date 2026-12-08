#!/usr/bin/env sh
# SISMO - Linux/macOS: cria o ambiente na primeira vez e inicia o painel,
# a coleta do Bluesky em tempo real e a agenda de tarefas.
# Requer Python 3.12 instalado (python3.12 ou python3).
set -e
cd "$(dirname "$0")"

PY_BASE=$(command -v python3.12 || command -v python3 || true)
if [ -z "$PY_BASE" ]; then echo "Instale o Python 3.12."; exit 1; fi

if [ ! -x .venv-unix/bin/python ]; then
  echo "Primeira execução: criando o ambiente (precisa de internet, alguns minutos)..."
  "$PY_BASE" -m venv .venv-unix
  .venv-unix/bin/pip install --upgrade pip
  .venv-unix/bin/pip install torch --index-url https://download.pytorch.org/whl/cpu
  .venv-unix/bin/pip install -r requirements.txt
fi
PY=.venv-unix/bin/python

export HF_HOME="$PWD/modelos/huggingface"
export NLTK_DATA="$PWD/modelos/nltk_data"
if [ -d modelos/huggingface/hub ]; then export HF_HUB_OFFLINE=1 TRANSFORMERS_OFFLINE=1; fi
export PYTHONUTF8=1

"$PY" manage.py migrate --noinput
"$PY" manage.py run_jetstream & J=$!
"$PY" manage.py agenda_local & A=$!
trap 'kill $J $A 2>/dev/null' EXIT INT TERM
echo "SISMO rodando em http://127.0.0.1:8000/  (Ctrl+C para parar)"
"$PY" manage.py runserver 127.0.0.1:8000 --noreload

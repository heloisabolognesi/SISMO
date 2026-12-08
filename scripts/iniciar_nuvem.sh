#!/bin/sh
# SISMO na nuvem (Docker): aplica as migrações e sobe painel + coleta do Bluesky + agenda
# num só processo (core/management/commands/rodar_nuvem.py).
set -e
cd "$(dirname "$0")/.."
python manage.py migrate --noinput
exec python manage.py rodar_nuvem --porta "${PORT:-8000}"

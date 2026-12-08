"""
Sobe o SISMO inteiro num só processo, para caber em hospedagens gratuitas com pouca RAM
(Render free: 512 MB):

- painel/API/WebSocket (Daphne) na thread principal;
- coleta do Bluesky em tempo real (Jetstream) numa thread;
- agenda de tarefas (YouTube, análise, tópicos, abalos) noutra thread;
- "auto-visita" periódica ao endereço público, para o plano gratuito não dormir.

Cada thread de fundo se reinicia sozinha se cair.
"""
import asyncio
import logging
import os
import threading
import time
import urllib.request

from django.core.management import call_command
from django.core.management.base import BaseCommand
from django.db import close_old_connections

log = logging.getLogger("sismo.nuvem")


def _para_sempre(nome, fn):
    def laco():
        while True:
            try:
                fn()
            except Exception:
                log.exception("%s_caiu", nome)
            finally:
                close_old_connections()
            time.sleep(10)
    threading.Thread(target=laco, name=nome, daemon=True).start()


def _jetstream():
    from sources.bluesky.cliente import resolver_handle
    from sources.bluesky.jetstream import ConsumidorJetstream
    from sources.casamento import Casador

    asyncio.run(ConsumidorJetstream(casador=Casador(resolver_dids=resolver_handle)).rodar())


def _manter_acordado(url, intervalo=240):
    def laco():
        while True:
            time.sleep(intervalo)
            try:
                urllib.request.urlopen(url, timeout=30).read(1)
            except Exception as exc:
                log.warning("auto_visita_falhou url=%s erro=%r", url, exc)
    threading.Thread(target=laco, name="acordado", daemon=True).start()


class Command(BaseCommand):
    help = "Painel + coleta do Bluesky + agenda num só processo (hospedagem gratuita)."

    def add_arguments(self, parser):
        parser.add_argument("--porta", default=os.environ.get("PORT", "8000"))

    def handle(self, *args, porta="8000", **opts):
        _para_sempre("jetstream", _jetstream)
        _para_sempre("agenda", lambda: call_command("agenda_local"))
        url = os.environ.get("RENDER_EXTERNAL_URL") or os.environ.get("SITE_URL", "")
        if url.startswith("https://"):
            _manter_acordado(url.rstrip("/") + "/healthz")

        from daphne.cli import CommandLineInterface

        CommandLineInterface().run(["-b", "0.0.0.0", "-p", str(porta), "sismo.asgi:application"])

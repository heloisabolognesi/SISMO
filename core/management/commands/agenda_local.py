"""
Agendador local para rodar sem Docker/Redis (desenvolvimento e apresentação).

Lê o mesmo CELERY_BEAT_SCHEDULE do settings e executa cada tarefa no seu
intervalo, em sequência, neste processo. Em produção quem faz isso é o
Celery Beat + worker (docker compose: serviços beat e worker).
"""
import time

from celery import current_app
from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import close_old_connections


class Command(BaseCommand):
    help = "Executa as tarefas periódicas do Celery Beat sem Redis (modo local)."

    def add_arguments(self, parser):
        parser.add_argument("--sem-coleta", action="store_true", help="Não chama as APIs externas (só análise, tópicos e abalos).")
        parser.add_argument("--uma-vez", action="store_true", help="Executa cada tarefa uma vez e sai.")

    def handle(self, sem_coleta=False, uma_vez=False, **o):
        # autodiscover_tasks() é preguiçoso: só importa os tasks.py quando um worker
        # sobe. Sem worker, é preciso forçar a importação para registrar as tarefas.
        current_app.loader.import_default_modules()
        agenda = {nome: cfg for nome, cfg in settings.CELERY_BEAT_SCHEDULE.items()
                  if not (sem_coleta and cfg["task"].startswith("sources."))}
        faltando = [cfg["task"] for cfg in agenda.values() if cfg["task"] not in current_app.tasks]
        if faltando:
            raise CommandError(f"Tarefas não registradas no Celery: {', '.join(faltando)}")
        proxima = {nome: 0.0 for nome in agenda}
        self.escrever(self.style.SUCCESS(f"Agenda local com {len(agenda)} tarefas: {', '.join(agenda)}"))
        while True:
            agora = time.monotonic()
            for nome, cfg in agenda.items():
                if agora < proxima[nome]:
                    continue
                inicio = time.monotonic()
                try:
                    # apply() não propaga a exceção da tarefa: ela fica no resultado.
                    resultado = current_app.tasks[cfg["task"]].apply()
                    if resultado.failed():
                        raise resultado.result
                    self.escrever(f"{time.strftime('%H:%M:%S')} ok   {nome} ({time.monotonic() - inicio:.1f}s)")
                except Exception as exc:
                    self.escrever(f"{time.strftime('%H:%M:%S')} erro {nome}: {exc!r}", erro=True)
                proxima[nome] = time.monotonic() + cfg["schedule"]
            if uma_vez:
                return
            # Descarta conexões quebradas (pooler da nuvem pode fechá-las) antes da próxima volta.
            close_old_connections()
            time.sleep(5)

    def escrever(self, msg, erro=False):
        # flush explícito: com a saída redirecionada para arquivo, o log não fica preso no buffer.
        saida = self.stderr if erro else self.stdout
        saida.write(msg)
        saida.flush()

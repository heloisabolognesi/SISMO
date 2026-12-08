import json

from django.core.management.base import BaseCommand

from sources import tasks
from sources.youtube.cota import situacao


class Command(BaseCommand):
    help = "Executa uma coleta sob demanda (as mesmas tarefas do Celery Beat)."

    ALVOS = {
        "bluesky-busca": lambda o: tasks.bluesky_busca(o["estacao"], horas=o["horas"]),
        "bluesky-metricas": lambda o: tasks.bluesky_metricas(),
        "youtube-descoberta": lambda o: tasks.youtube_descoberta(o["estacao"]),
        "youtube-comentarios": lambda o: tasks.youtube_comentarios(o["estacao"]),
        "youtube-metricas": lambda o: tasks.youtube_metricas(o["estacao"]),
    }

    def add_arguments(self, parser):
        parser.add_argument("alvo", choices=[*self.ALVOS, "cota"])
        parser.add_argument("--estacao", help="slug da estação (padrão: todas as ativas)")
        parser.add_argument("--horas", type=int, default=24, help="janela da busca retroativa do Bluesky")

    def handle(self, alvo, **opcoes):
        if alvo != "cota":
            resultado = self.ALVOS[alvo](opcoes)
            self.stdout.write(json.dumps(resultado, ensure_ascii=False, indent=2, default=str))
        s = situacao()
        self.stdout.write(self.style.SUCCESS(
            f"Cota YouTube {s['dia']}: {s['usado']} de {s['cota']} un. (limite de coleta {s['limite']}) · "
            f"{'BLOQUEADA' if s['bloqueada'] else 'liberada'}"))

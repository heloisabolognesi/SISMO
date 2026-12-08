"""
Gera as janelas de 15 min e os tópicos por fonte (Bluesky, YouTube) a partir
dos posts já salvos. Idempotente: pode ser rodado de novo sem duplicar nada.
Também recalcula a linha combinada de cada janela (com os mesmos números).
"""
from django.core.management.base import BaseCommand
from django.db.models import Count

from analysis import topicos
from analysis.metricas import FONTES, inicio_janela, recalcular_janela
from analysis.models import MetricWindow, Topic
from core.models import Station
from sources.models import Post


class Command(BaseCommand):
    help = "Recalcula janelas de métricas e tópicos separados por fonte a partir do histórico de posts."

    def add_arguments(self, parser):
        parser.add_argument("--estacao", help="slug da estação (padrão: todas)")
        parser.add_argument("--sem-topicos", action="store_true", help="Não recalcula os tópicos por fonte.")

    def handle(self, estacao=None, sem_topicos=False, **o):
        estacoes = Station.objects.all()
        if estacao:
            estacoes = estacoes.filter(slug=estacao)
        for st in estacoes:
            datas = Post.objects.filter(station=st).values_list("created_at", flat=True)
            janelas = sorted({inicio_janela(d) for d in datas})
            for ini in janelas:
                recalcular_janela(st.id, ini, por_fonte=True)
            por_fonte = dict(MetricWindow.todas.filter(station=st, source__isnull=False)
                             .values_list("source").annotate(n=Count("id")))
            linha = f"{st.slug}: {len(janelas)} janelas recalculadas · por fonte {por_fonte or '{}'}"
            if not sem_topicos:
                criados = {str(f.value): len(topicos.descobrir(st, fonte=f.value)) for f in FONTES}
                linha += f" · tópicos por fonte {criados}"
            self.stdout.write(linha)
        total = MetricWindow.todas.filter(source__isnull=False).count()
        self.stdout.write(self.style.SUCCESS(
            f"Concluído: {total} janelas por fonte; {Topic.objects.filter(source__isnull=False).count()} tópicos por fonte."))

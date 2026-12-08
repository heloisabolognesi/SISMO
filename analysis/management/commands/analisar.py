from django.core.management.base import BaseCommand

from analysis import tendencias as mod_tendencias
from analysis.models import Topic
from analysis.tasks import analisar, descobrir_topicos
from core.models import Station
from sources.models import Post


class Command(BaseCommand):
    help = "Analisa os posts pendentes (sentimento + métricas) e, opcionalmente, tópicos e tendências."

    def add_arguments(self, parser):
        parser.add_argument("--estacao")
        parser.add_argument("--topicos", action="store_true", help="Também descobre tópicos (TF-IDF + NMF).")
        parser.add_argument("--tendencias", action="store_true", help="Mostra hashtags e termos em ascensão.")
        parser.add_argument("--refazer", action="store_true", help="Apaga e refaz o sentimento dos posts.")

    def handle(self, estacao=None, topicos=False, tendencias=False, refazer=False, **o):
        qs = Post.objects.select_related("station")
        if estacao:
            qs = qs.filter(station__slug=estacao)
        if refazer:
            from analysis.models import Sentiment
            Sentiment.objects.filter(post__in=qs).delete()
        pendentes = list(qs.filter(sentiment__isnull=True))
        total = 0
        for i in range(0, len(pendentes), 256):
            total += analisar(pendentes[i:i + 256], publicar_eventos=False)
            self.stdout.write(f"  {min(i + 256, len(pendentes))}/{len(pendentes)} analisados")
        self.stdout.write(self.style.SUCCESS(f"Sentimento: {total} posts analisados."))

        if topicos:
            descobrir_topicos(estacao)
            for st in Station.objects.filter(active=True, **({"slug": estacao} if estacao else {})):
                ultimos = Topic.objects.filter(station=st, source__isnull=True).order_by("-window_end", "-volume")
                if ultimos:
                    fim = ultimos[0].window_end
                    for t in ultimos.filter(window_end=fim):
                        self.stdout.write(f"  [{st.slug}] {t.label:<45} vol={t.volume:<4} sent={t.avg_sentiment:+.2f}")
        if tendencias:
            for st in Station.objects.filter(active=True, **({"slug": estacao} if estacao else {})):
                r = mod_tendencias.calcular(st, limite=6)
                termos = ", ".join(f"{x['termo']}({x['atual']}, {x['crescimento']:+.0%}{'*' if x['emergente'] else ''})" for x in r["termos"])
                self.stdout.write(f"  [{st.slug}] termos: {termos or '—'}")

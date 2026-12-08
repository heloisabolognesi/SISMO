"""
Tarefas de análise (Celery).

analisar_posts: pré-processa, classifica em lote, salva Sentiment, recalcula
as janelas de 15 min e publica 'post.novo' com o sentimento no WebSocket.
"""
import logging
from datetime import timedelta

from celery import shared_task
from django.utils import timezone

from core.models import Station
from realtime.publicar import post_para_evento, publicar
from sources.models import Post

from . import metricas, topicos
from .models import Sentiment
from .preprocessamento import preprocessar
from .sentimento import classificar_lote

log = logging.getLogger("sismo.analise")


def analisar(posts, publicar_eventos=True):
    """Análise síncrona de uma lista de Posts sem sentimento. Retorna quantos foram analisados."""
    if not posts:
        return 0
    marcas = {}
    preps = []
    for p in posts:
        if p.station_id not in marcas:
            marcas[p.station_id] = p.station.brand_stopwords()
        preps.append(preprocessar(p.text, p.language, marcas[p.station_id]))
    resultados = classificar_lote(preps)

    novos = []
    for p, prep, r in zip(posts, preps, resultados):
        novos.append(Sentiment(post=p, label=r.label, prob_pos=r.prob_pos, prob_neu=r.prob_neu, prob_neg=r.prob_neg,
                               score=r.score, model_name=r.modelo))
        if not p.language and prep.idioma:
            p.language = prep.idioma
    Sentiment.objects.bulk_create(novos, ignore_conflicts=True)
    Post.objects.bulk_update([p for p in posts if p.language], ["language"])
    metricas.recalcular_para_posts(posts)

    if publicar_eventos:
        recentes = timezone.now() - timedelta(minutes=10)  # histórico retroativo não vai para o sismograma ao vivo
        for p in Post.objects.filter(id__in=[p.id for p in posts], created_at__gte=recentes).select_related("station", "sentiment"):
            publicar(p.station.slug, "post.novo", post_para_evento(p))
    return len(novos)


@shared_task(name="analysis.analisar_posts", ignore_result=True)
def analisar_posts(post_ids):
    posts = list(Post.objects.filter(id__in=post_ids, sentiment__isnull=True).select_related("station"))
    n = analisar(posts)
    log.info("analise_concluida posts=%s", n)
    return n


@shared_task(name="analysis.reprocessar_pendentes", ignore_result=True)
def reprocessar_pendentes(lote=500):
    """Rede de segurança: posts que ficaram sem sentimento (broker fora do ar, erro)."""
    limite = timezone.now() - timedelta(minutes=2)
    ids = list(Post.objects.filter(sentiment__isnull=True, collected_at__lt=limite).values_list("id", flat=True)[:lote])
    if ids:
        posts = list(Post.objects.filter(id__in=ids).select_related("station"))
        n = analisar(posts, publicar_eventos=False)
        log.info("pendentes_reprocessados posts=%s", n)
        return n
    return 0


@shared_task(name="analysis.descobrir_topicos", ignore_result=True)
def descobrir_topicos(slug=None):
    estacoes = Station.objects.filter(active=True)
    if slug:
        estacoes = estacoes.filter(slug=slug)
    resultado = {}
    for st in estacoes:
        try:
            criados = topicos.descobrir(st)
            resultado[st.slug] = [t.label for t in criados]
            for fonte in ("bluesky", "youtube"):
                resultado[f"{st.slug}:{fonte}"] = [t.label for t in topicos.descobrir(st, fonte=fonte)]
            if criados:
                publicar(st.slug, "topicos.atualizados", {"topicos": [
                    {"id": t.id, "rotulo": t.label, "volume": t.volume, "sentimento": t.avg_sentiment, "crescimento": t.growth}
                    for t in criados]})
        except Exception:
            log.exception("topicos_falharam estacao=%s", st.slug)
    return resultado

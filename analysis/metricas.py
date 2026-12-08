"""
Agregação em janelas de 15 minutos (MetricWindow).

Para cada janela grava a linha combinada (source vazio, comportamento
original) e uma linha por fonte (bluesky, youtube) que tenha posts.
"""
from datetime import timedelta

from django.db.models import Avg, Count, F, Q, Sum

from sources.models import Post

from .models import MetricWindow

JANELA = timedelta(minutes=15)
FONTES = [Post.Source.BLUESKY, Post.Source.YOUTUBE]


def inicio_janela(dt):
    return dt.replace(minute=dt.minute - dt.minute % 15, second=0, microsecond=0)


def _recalcular(station_id, inicio, fonte):
    qs = Post.objects.filter(station_id=station_id, created_at__gte=inicio, created_at__lt=inicio + JANELA)
    if fonte:
        qs = qs.filter(source=fonte)
    ag = qs.aggregate(
        volume=Count("id"),
        pos=Count("id", filter=Q(sentiment__label="pos")),
        neu=Count("id", filter=Q(sentiment__label="neu")),
        neg=Count("id", filter=Q(sentiment__label="neg")),
        engajamento=Sum(F("likes") + 2 * F("reposts") + F("replies")),
        score=Avg("sentiment__score"),
    )
    chave = {"station_id": station_id, "window_start": inicio}
    filtro_fonte = {"source": fonte} if fonte else {"source__isnull": True}
    if not ag["volume"]:
        MetricWindow.todas.filter(**chave, **filtro_fonte).delete()
        return None
    janela, _ = MetricWindow.todas.update_or_create(
        **chave, **filtro_fonte,
        defaults=dict(
            source=fonte, volume=ag["volume"], pos_count=ag["pos"], neu_count=ag["neu"], neg_count=ag["neg"],
            engagement=ag["engajamento"] or 0, avg_score=round(ag["score"] or 0.0, 4),
        ),
    )
    return janela


def recalcular_janela(station_id, inicio, por_fonte=True):
    """
    Recalcula (idempotente) a janela [inicio, inicio + 15 min) da estação.
    Retorna a linha combinada, como antes; com `por_fonte`, grava também as linhas por fonte.
    """
    combinada = _recalcular(station_id, inicio, None)
    if por_fonte:
        for fonte in FONTES:
            _recalcular(station_id, inicio, fonte)
    return combinada


def recalcular_para_posts(posts):
    """Recalcula cada janela tocada por uma lista de posts (sem repetir)."""
    janelas = {(p.station_id, inicio_janela(p.created_at)) for p in posts}
    return [recalcular_janela(sid, ini) for sid, ini in sorted(janelas)]


def combinadas():
    """Linhas combinadas (o que todo código anterior ao passo 5 enxergava)."""
    return MetricWindow.objects.all()  # o gerenciador padrão já é só o combinado


def da_fonte(fonte):
    """Linhas de uma fonte; `None` = combinado."""
    return MetricWindow.todas.filter(source=fonte) if fonte else combinadas()

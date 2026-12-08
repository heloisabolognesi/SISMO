"""
Gestão da cota diária da YouTube Data API v3 (10.000 unidades por padrão).

Custos: search.list = 100; commentThreads.list, videos.list, channels.list,
playlistItems.list = 1. Cada chamada é registrada em QuotaUsage ANTES de ser
feita (o Google cobra a cota mesmo em erro). A coleta para ao atingir
YOUTUBE_QUOTA_STOP_RATIO (90%) da cota, e também se a própria API responder
quotaExceeded.
"""
import logging

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from sources.cota import dia_da_cota
from sources.models import CollectorState, QuotaUsage

log = logging.getLogger("sismo.youtube")

CUSTOS = {**QuotaUsage.COSTS, "playlistItems.list": 1}
CHAVE_ESGOTADA = "youtube.cota_esgotada"


class CotaEsgotada(RuntimeError):
    pass


def limite():
    return int(settings.YOUTUBE_DAILY_QUOTA * settings.YOUTUBE_QUOTA_STOP_RATIO)


def situacao(momento=None):
    dia = dia_da_cota(momento or timezone.now())
    usado = QuotaUsage.used_on(dia)
    esgotada_pela_api = (CollectorState.objects.filter(key=CHAVE_ESGOTADA).values_list("value", flat=True).first() or {}).get("dia") == str(dia)
    return {"dia": dia, "usado": usado, "limite": limite(), "cota": settings.YOUTUBE_DAILY_QUOTA,
            "restante": max(0, limite() - usado), "bloqueada": esgotada_pela_api or usado >= limite()}


def reservar(endpoint, station=None, detalhe=""):
    """Registra o custo da chamada ou levanta CotaEsgotada se passar do limite."""
    custo = CUSTOS[endpoint]
    with transaction.atomic():
        # Trava a linha de controle para dois workers não estourarem a cota juntos (PostgreSQL).
        CollectorState.objects.select_for_update().get_or_create(key="youtube.trava")
        s = situacao()
        if s["bloqueada"] or s["usado"] + custo > s["limite"]:
            raise CotaEsgotada(f"cota do dia {s['dia']}: {s['usado']}/{s['limite']} un. (pedido: {endpoint} = {custo})")
        QuotaUsage.objects.create(endpoint=endpoint, units=custo, date=s["dia"], station=station, detail=detalhe[:200])
    return custo


def marcar_esgotada_pela_api():
    dia = dia_da_cota(timezone.now())
    CollectorState.objects.update_or_create(key=CHAVE_ESGOTADA, defaults={"value": {"dia": str(dia)}})
    log.error("cota_esgotada_pela_api dia=%s", dia)

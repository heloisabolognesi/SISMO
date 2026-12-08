"""
Tarefas periódicas de coleta (Celery Beat).

Cada estação é processada isoladamente: erro, rate limit ou cota esgotada
numa estação é registrado em log e não derruba o worker nem as demais.
"""
import logging

from celery import shared_task

from core.models import Station

from .bluesky import busca
from .bluesky.cliente import CredenciaisAusentes
from .youtube import coleta as yt
from .youtube.cota import CotaEsgotada, situacao

log = logging.getLogger("sismo.coleta")


def _por_estacao(nome, funcao, slug=None):
    estacoes = Station.objects.filter(active=True)
    if slug:
        estacoes = estacoes.filter(slug=slug)
    resultado = {}
    for st in estacoes:
        try:
            resultado[st.slug] = funcao(st)
        except (CotaEsgotada, CredenciaisAusentes, yt.ChaveAusente) as exc:
            log.warning("%s_interrompida motivo=%s", nome, exc)
            resultado[st.slug] = f"interrompida: {exc}"
            break  # vale para todas as estações
        except Exception as exc:
            log.exception("%s_falhou estacao=%s", nome, st.slug)
            resultado[st.slug] = f"erro: {exc}"
    return resultado


@shared_task(name="sources.bluesky_busca", ignore_result=True)
def bluesky_busca(slug=None, horas=6):
    return _por_estacao("bluesky_busca", lambda st: busca.buscar_estacao(st, horas=horas), slug)


@shared_task(name="sources.bluesky_metricas", ignore_result=True)
def bluesky_metricas():
    try:
        return busca.atualizar_metricas()
    except Exception:
        log.exception("bluesky_metricas_falhou")


@shared_task(name="sources.youtube_descoberta", ignore_result=True)
def youtube_descoberta(slug=None):
    def fn(st):
        return {"busca": yt.descobrir_videos(st), "fixos_e_canais": yt.videos_fixos_e_canais(st)}
    return _por_estacao("youtube_descoberta", fn, slug)


@shared_task(name="sources.youtube_comentarios", ignore_result=True)
def youtube_comentarios(slug=None):
    if situacao()["bloqueada"]:
        log.warning("youtube_comentarios_pulado cota_bloqueada")
        return "cota bloqueada"
    return _por_estacao("youtube_comentarios", yt.coletar_comentarios, slug)


@shared_task(name="sources.youtube_metricas", ignore_result=True)
def youtube_metricas(slug=None):
    return _por_estacao("youtube_metricas", yt.atualizar_metricas_videos, slug)

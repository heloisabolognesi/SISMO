"""Publicação de eventos no channel layer (grupo por estação). Consumido pelo front na etapa 7."""
import logging

from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer

log = logging.getLogger("sismo.realtime")


def grupo(slug):
    return f"estacao.{slug}"


def publicar(slug, tipo, dados):
    """Envia {tipo, dados} para quem assiste a estação."""
    publicar_grupo(grupo(slug), tipo, dados)


def publicar_grupo(nome, tipo, dados):
    """Envia para um grupo pelo nome. Falha no Redis não interrompe a análise nem a detecção."""
    camada = get_channel_layer()
    if camada is None:
        return
    try:
        async_to_sync(camada.group_send)(nome, {"type": "evento", "tipo": tipo, "dados": dados})
    except Exception as exc:
        log.warning("publicacao_falhou grupo=%s tipo=%s erro=%s", nome, tipo, exc)


def post_para_evento(post):
    """Mesmo formato da API (api/painel.py), que é o formato que o front usa."""
    from api.painel import post as serializar  # import tardio: evita ciclo entre apps

    return serializar(post)

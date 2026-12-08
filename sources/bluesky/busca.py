"""
Coleta retroativa (app.bsky.feed.searchPosts) e atualização de métricas
(app.bsky.feed.getPosts). Cobre o histórico e o que o Jetstream perdeu.
"""
import logging
from datetime import timedelta

from django.utils import timezone

from core.models import Station
from sources.casamento import Casador
from sources.models import CollectorState, Post
from sources.pipeline import PostColetado, data_iso, enfileirar_analise, registrar

from .cliente import autenticado, publico, status_http

log = logging.getLogger("sismo.bluesky")
COLECAO = "app.bsky.feed.post"


def _para_coletado(pv):
    """PostView do SDK -> PostColetado."""
    rec = pv.record
    langs = list(getattr(rec, "langs", None) or [])
    did = pv.author.did
    rkey = pv.uri.rsplit("/", 1)[-1]
    return PostColetado(
        source=Post.Source.BLUESKY,
        external_id=pv.uri,
        text=getattr(rec, "text", "") or "",
        author_id=did,
        created_at=data_iso(getattr(rec, "created_at", None)),
        kind=Post.Kind.REPLY if getattr(rec, "reply", None) else Post.Kind.POST,
        language=(langs[0] if langs else "")[:8],
        url=f"https://bsky.app/profile/{did}/post/{rkey}",
        likes=pv.like_count or 0, reposts=pv.repost_count or 0, replies=pv.reply_count or 0,
        raw={"cid": pv.cid, "langs": langs, "busca": True},
    ), langs, did


def buscar_estacao(station: Station, horas=24, max_paginas=5, cliente=None):
    """Busca cada termo da estação nas últimas `horas`, paginando pelo cursor."""
    cliente = cliente or autenticado()
    casador = Casador()
    casador.carregar()
    desde = (timezone.now() - timedelta(hours=horas)).isoformat().replace("+00:00", "Z")
    stats = {"termos": 0, "recebidos": 0, "novos": 0, "paginas": 0}
    consultas = list(dict.fromkeys([*station.terms, *station.hashtags]))
    for termo in consultas:
        stats["termos"] += 1
        cursor = None
        for _ in range(max_paginas):
            params = {"q": termo, "limit": 100, "sort": "latest", "since": desde}
            if cursor:
                params["cursor"] = cursor
            if len(station.languages) == 1:
                params["lang"] = station.languages[0]
            try:
                resp = cliente.app.bsky.feed.search_posts(params=params)
            except Exception as exc:
                st = status_http(exc)
                log.warning("busca_falhou estacao=%s termo=%r status=%s erro=%s", station.slug, termo, st, exc)
                if st == 429:  # rate limit: para esta rodada, a próxima tenta de novo
                    return stats
                break
            stats["paginas"] += 1
            novos_pagina = []
            for pv in resp.posts:
                stats["recebidos"] += 1
                coletado, langs, did = _para_coletado(pv)
                # A busca do Bluesky é aproximada: confirma o casamento com as regras da estação.
                if station.id in casador.casar(coletado.text, langs, did):
                    novos_pagina += registrar(coletado, [station.id], analisar=False)
            stats["novos"] += len(novos_pagina)
            enfileirar_analise(novos_pagina)  # uma análise em lote por página
            cursor = resp.cursor
            if not cursor or not resp.posts:
                break
    CollectorState.objects.update_or_create(key=f"bluesky.busca.{station.slug}", defaults={"value": {**stats, "em": timezone.now().isoformat()}})
    log.info("busca_concluida estacao=%s %s", station.slug, stats)
    return stats


def atualizar_metricas(horas=48, lote=25):
    """Atualiza curtidas, reposts e respostas dos posts recentes (getPosts aceita 25 URIs)."""
    recentes = Post.objects.filter(source=Post.Source.BLUESKY, created_at__gte=timezone.now() - timedelta(hours=horas))
    uris = list(recentes.values_list("external_id", flat=True).distinct())
    atualizados = 0
    for i in range(0, len(uris), lote):
        parte = uris[i:i + lote]
        try:
            resp = publico().app.bsky.feed.get_posts(params={"uris": parte})
        except Exception as exc:
            log.warning("metricas_falharam lote=%s status=%s erro=%s", i // lote, status_http(exc), exc)
            if status_http(exc) == 429:
                break
            continue
        agora = timezone.now()
        for pv in resp.posts:
            atualizados += Post.objects.filter(source=Post.Source.BLUESKY, external_id=pv.uri).update(
                likes=pv.like_count or 0, reposts=pv.repost_count or 0, replies=pv.reply_count or 0, metrics_updated_at=agora,
            )
    log.info("metricas_bluesky uris=%s atualizados=%s", len(uris), atualizados)
    return atualizados

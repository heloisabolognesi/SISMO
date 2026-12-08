"""
Coleta do YouTube (Data API v3) com gestão de cota.

Orçamento diário com 5 estações (padrão do beat):
- descoberta a cada 6 h: 1 search.list por estação (termos unidos com "|")
  = 5 × 4 × 100 = 2.000 un.
- comentários a cada 20 min: até 8 vídeos por estação, 1 página cada
  = 5 × 8 × 72 = 2.880 un. (páginas extras só quando há comentários novos)
- métricas a cada 3 h: videos.list em lotes de 50 = poucas dezenas de un.
Total típico ≈ 5.000 un./dia, abaixo do limite de 9.000 (90%).
"""
import logging
from datetime import timedelta

from django.conf import settings
from django.utils import timezone
from googleapiclient.discovery import build
from googleapiclient.errors import HttpError

from core.models import Station
from sources.models import CollectorState, Post
from sources.pipeline import PostColetado, data_iso, enfileirar_analise, registrar

from .cota import CotaEsgotada, marcar_esgotada_pela_api, reservar

log = logging.getLogger("sismo.youtube")

VIDEOS_POR_ESTACAO = 8
PAGINAS_MAX_COMENTARIOS = 3
DIAS_MONITORANDO_VIDEO = 14


class ChaveAusente(RuntimeError):
    pass


_servico = None


def servico():
    global _servico
    if not settings.YOUTUBE_API_KEY:
        raise ChaveAusente("Defina YOUTUBE_API_KEY no .env.")
    if _servico is None:
        _servico = build("youtube", "v3", developerKey=settings.YOUTUBE_API_KEY, cache_discovery=False)
    return _servico


def motivo(exc: HttpError):
    try:
        return exc.error_details[0].get("reason", "")
    except (AttributeError, IndexError, TypeError):
        return ""


def executar(requisicao, endpoint, station=None, detalhe=""):
    """Reserva a cota e executa. quotaExceeded bloqueia o resto do dia."""
    reservar(endpoint, station, detalhe)
    try:
        return requisicao.execute(num_retries=2)
    except HttpError as exc:
        if motivo(exc) in {"quotaExceeded", "dailyLimitExceeded", "rateLimitExceeded"}:
            marcar_esgotada_pela_api()
            raise CotaEsgotada(motivo(exc)) from exc
        raise


# --- Vídeos ----------------------------------------------------------------
def _salvar_video(station, video_id, snippet, stats=None):
    stats = stats or {}
    coletado = PostColetado(
        source=Post.Source.YOUTUBE, external_id=video_id, kind=Post.Kind.VIDEO,
        text=f"{snippet.get('title', '')}\n{snippet.get('description', '')}".strip(),
        author_id=snippet.get("channelId", ""),
        created_at=data_iso(snippet.get("publishedAt")),
        language=(snippet.get("defaultAudioLanguage") or snippet.get("defaultLanguage") or "")[:8],
        url=f"https://www.youtube.com/watch?v={video_id}",
        likes=int(stats.get("likeCount", 0) or 0), replies=int(stats.get("commentCount", 0) or 0),
        views=int(stats["viewCount"]) if stats.get("viewCount") else None,
        raw={"titulo": snippet.get("title"), "canal": snippet.get("channelTitle")},
    )
    return registrar(coletado, [station.id])


def descobrir_videos(station: Station, dias=7):
    """search.list (100 un.) com os termos da estação unidos por '|' (OU)."""
    termos = list(dict.fromkeys([*station.terms, *(h.lstrip("#") for h in station.hashtags)]))[:6]
    if not termos:
        return 0
    q = "|".join(f'"{t}"' if " " in t else t for t in termos)
    resp = executar(servico().search().list(
        part="snippet", q=q, type="video", order="date", maxResults=25, regionCode="BR", relevanceLanguage="pt",
        publishedAfter=(timezone.now() - timedelta(days=dias)).strftime("%Y-%m-%dT%H:%M:%SZ"),
    ), "search.list", station, f"q={q}")
    novos = sum(len(_salvar_video(station, it["id"]["videoId"], it["snippet"])) for it in resp.get("items", []))
    log.info("descoberta estacao=%s q=%s resultados=%s novos=%s", station.slug, q, len(resp.get("items", [])), novos)
    return novos


def videos_fixos_e_canais(station: Station):
    """Vídeos cadastrados manualmente (videos.list) e uploads recentes dos canais (channels + playlistItems)."""
    novos = 0
    ids = list(station.youtube_video_ids)
    for canal in station.youtube_channel_ids:
        r = executar(servico().channels().list(part="contentDetails", id=canal), "channels.list", station, canal)
        for it in r.get("items", []):
            uploads = it["contentDetails"]["relatedPlaylists"]["uploads"]
            pl = executar(servico().playlistItems().list(part="contentDetails", playlistId=uploads, maxResults=10), "playlistItems.list", station, uploads)
            ids += [x["contentDetails"]["videoId"] for x in pl.get("items", [])]
    for i in range(0, len(ids), 50):
        r = executar(servico().videos().list(part="snippet,statistics", id=",".join(ids[i:i + 50])), "videos.list", station, "fixos")
        for it in r.get("items", []):
            novos += len(_salvar_video(station, it["id"], it["snippet"], it.get("statistics")))
    return novos


def videos_monitorados(station: Station):
    recentes = Post.objects.filter(station=station, kind=Post.Kind.VIDEO, created_at__gte=timezone.now() - timedelta(days=DIAS_MONITORANDO_VIDEO))
    fixos = Post.objects.filter(station=station, kind=Post.Kind.VIDEO, external_id__in=station.youtube_video_ids)
    return list((fixos | recentes).distinct().order_by("-created_at")[:VIDEOS_POR_ESTACAO])


# --- Comentários -----------------------------------------------------------
def _salvar_comentario(station, video, c, kind, reply_count=0):
    sn = c["snippet"]
    autor = (sn.get("authorChannelId") or {}).get("value") or sn.get("authorDisplayName", "")
    coletado = PostColetado(
        source=Post.Source.YOUTUBE, external_id=c["id"], kind=kind,
        text=sn.get("textOriginal") or sn.get("textDisplay") or "",
        author_id=autor, created_at=data_iso(sn.get("publishedAt")),
        url=f"https://www.youtube.com/watch?v={video.external_id}&lc={c['id']}",
        likes=int(sn.get("likeCount", 0) or 0), replies=reply_count, parent_video_id=video.id,
        raw={"video": video.external_id},
    )
    return registrar(coletado, [station.id], analisar=False)


def coletar_comentarios(station: Station):
    """commentThreads.list (1 un./página, 100 por página, mais recentes primeiro) com respostas."""
    stats = {"videos": 0, "paginas": 0, "novos": 0, "desativados": 0}
    for video in videos_monitorados(station):
        stats["videos"] += 1
        chave = f"youtube.comentarios.{video.external_id}"
        estado = CollectorState.objects.filter(key=chave).first()
        ultimo = data_iso(estado.value["ultimo"]) if estado and estado.value.get("ultimo") else None
        if estado and estado.value.get("desativados"):
            continue
        mais_novo = ultimo
        token = None
        for _ in range(PAGINAS_MAX_COMENTARIOS):
            try:
                params = dict(part="snippet,replies", videoId=video.external_id, maxResults=100, order="time", textFormat="plainText")
                if token:
                    params["pageToken"] = token
                resp = executar(servico().commentThreads().list(**params), "commentThreads.list", station, video.external_id)
            except HttpError as exc:
                if motivo(exc) in {"commentsDisabled", "videoNotFound", "forbidden"}:
                    CollectorState.objects.update_or_create(key=chave, defaults={"value": {"desativados": True, "motivo": motivo(exc)}})
                    stats["desativados"] += 1
                else:
                    log.warning("comentarios_falharam video=%s erro=%s", video.external_id, exc)
                break
            stats["paginas"] += 1
            chegou_no_conhecido = False
            da_pagina = []
            for th in resp.get("items", []):
                top = th["snippet"]["topLevelComment"]
                publicado = data_iso(top["snippet"].get("publishedAt"))
                if ultimo and publicado <= ultimo:
                    chegou_no_conhecido = True
                    continue
                mais_novo = max(mais_novo or publicado, publicado)
                da_pagina += (_salvar_comentario(station, video, top, Post.Kind.COMMENT, th["snippet"].get("totalReplyCount", 0)))
                for rp in (th.get("replies") or {}).get("comments", []):
                    da_pagina += (_salvar_comentario(station, video, rp, Post.Kind.REPLY))
            stats["novos"] += len(da_pagina)
            enfileirar_analise(da_pagina)  # uma análise em lote por página
            token = resp.get("nextPageToken")
            if not token or chegou_no_conhecido:
                break
        if mais_novo:
            CollectorState.objects.update_or_create(key=chave, defaults={"value": {"ultimo": mais_novo.isoformat()}})
    log.info("comentarios estacao=%s %s", station.slug, stats)
    return stats


# --- Métricas dos vídeos ---------------------------------------------------
def atualizar_metricas_videos(station: Station):
    videos = videos_monitorados(station)
    por_id = {v.external_id: v for v in videos}
    ids = list(por_id)
    agora = timezone.now()
    for i in range(0, len(ids), 50):
        r = executar(servico().videos().list(part="statistics", id=",".join(ids[i:i + 50])), "videos.list", station, "metricas")
        for it in r.get("items", []):
            st = it.get("statistics", {})
            Post.objects.filter(pk=por_id[it["id"]].pk).update(
                views=int(st.get("viewCount", 0) or 0), likes=int(st.get("likeCount", 0) or 0),
                replies=int(st.get("commentCount", 0) or 0), metrics_updated_at=agora,
            )
    return len(ids)


__all__ = ["CotaEsgotada", "ChaveAusente", "descobrir_videos", "videos_fixos_e_canais", "coletar_comentarios", "atualizar_metricas_videos"]

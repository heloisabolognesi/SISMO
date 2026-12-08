"""
Entrada única de posts no sistema, usada por todos os coletores.

Salva com deduplicação (estação, fonte, external_id) e, após o commit,
enfileira a análise de sentimento. A publicação no WebSocket acontece depois
da análise (o front precisa do sentimento para desenhar o traço).
"""
import logging
from dataclasses import dataclass, field
from datetime import datetime, timedelta

from django.db import IntegrityError, transaction
from django.utils import timezone

from core.textos import hash_autor

from .models import Post

log = logging.getLogger("sismo.coleta")


@dataclass
class PostColetado:
    source: str
    external_id: str
    text: str
    author_id: str  # handle/DID/canal em claro: só usado para gerar o hash, nunca salvo
    created_at: datetime
    kind: str = Post.Kind.POST
    language: str = ""
    url: str = ""
    likes: int = 0
    reposts: int = 0
    replies: int = 0
    views: int | None = None
    parent_video_id: int | None = None
    raw: dict = field(default_factory=dict)


def data_iso(valor):
    """Converte datas ISO das APIs; datas no futuro (relógio errado do cliente) viram 'agora'."""
    agora = timezone.now()
    try:
        dt = datetime.fromisoformat(str(valor).replace("Z", "+00:00"))
        if timezone.is_naive(dt):
            dt = timezone.make_aware(dt, timezone.utc)
    except (TypeError, ValueError):
        return agora
    return agora if dt > agora + timedelta(minutes=5) else dt


def registrar(coletado: PostColetado, station_ids, analisar=True):
    """Salva o post para cada estação casada. Retorna os Posts criados (sem duplicatas)."""
    if not coletado.text.strip() or not station_ids:
        return []
    autor = hash_autor(coletado.author_id)
    criados = []
    for sid in station_ids:
        try:
            with transaction.atomic():
                post, novo = Post.objects.get_or_create(
                    station_id=sid, source=coletado.source, external_id=coletado.external_id,
                    defaults=dict(
                        kind=coletado.kind, text=coletado.text[:5000], language=coletado.language[:8],
                        author_hash=autor, url=coletado.url[:500], created_at=coletado.created_at,
                        likes=coletado.likes, reposts=coletado.reposts, replies=coletado.replies,
                        views=coletado.views, parent_video_id=coletado.parent_video_id, raw=coletado.raw,
                    ),
                )
        except IntegrityError:  # corrida entre dois coletores: o outro já salvou
            continue
        if novo:
            criados.append(post)
    if analisar:
        enfileirar_analise(criados)
    return criados


def enfileirar_analise(posts):
    """Agenda a análise de vários posts numa única tarefa, depois do commit."""
    ids = [p.id for p in posts]
    if ids:
        transaction.on_commit(lambda: _enfileirar_analise(ids))


def _enfileirar_analise(ids):
    from analysis.tasks import analisar_posts  # import tardio: evita ciclo entre apps

    try:
        analisar_posts.delay(ids)
    except Exception as exc:  # broker fora do ar não pode perder o post já salvo
        log.error("falha_enfileirar_analise ids=%s erro=%s", ids, exc)

"""
Consumidor do Jetstream (firehose do Bluesky em JSON).

- Assina só app.bsky.feed.post.
- Casa cada post com as estações ativas (texto normalizado, idioma, autor).
- Persiste o cursor time_us a cada poucos segundos; ao reconectar, retoma de
  5 s antes do último cursor para não perder eventos (duplicatas são
  descartadas pela chave única do Post).
- Reconexão automática com backoff exponencial e jitter.
"""
import asyncio
import json
import logging
import random
import time
from urllib.parse import urlencode

import websockets
from asgiref.sync import sync_to_async
from django.conf import settings

from sources.casamento import Casador
from sources.models import CollectorState, Post
from sources.pipeline import PostColetado, data_iso, registrar

log = logging.getLogger("sismo.jetstream")

CHAVE_CURSOR = "jetstream.cursor"
RECUO_US = 5_000_000  # 5 s
COLECAO = "app.bsky.feed.post"


def montar_url(base, cursor=None):
    params = [("wantedCollections", COLECAO)]
    if cursor:
        params.append(("cursor", str(cursor)))
    return f"{base}?{urlencode(params)}"


def ler_cursor():
    st = CollectorState.objects.filter(key=CHAVE_CURSOR).first()
    return (st.value or {}).get("time_us") if st else None


def salvar_cursor(time_us, stats):
    CollectorState.objects.update_or_create(key=CHAVE_CURSOR, defaults={"value": {"time_us": time_us, **stats}})


def evento_para_post(ev):
    """Converte um evento 'commit/create' do Jetstream em PostColetado (ou None)."""
    if ev.get("kind") != "commit":
        return None
    c = ev.get("commit") or {}
    if c.get("operation") != "create" or c.get("collection") != COLECAO:
        return None
    rec = c.get("record") or {}
    texto = rec.get("text") or ""
    if not texto.strip():
        return None
    did, rkey = ev.get("did"), c.get("rkey")
    langs = rec.get("langs") or []
    return PostColetado(
        source=Post.Source.BLUESKY,
        external_id=f"at://{did}/{COLECAO}/{rkey}",
        text=texto,
        author_id=did,
        created_at=data_iso(rec.get("createdAt")),
        kind=Post.Kind.REPLY if rec.get("reply") else Post.Kind.POST,
        language=(langs[0] if langs else "")[:8],
        url=f"https://bsky.app/profile/{did}/post/{rkey}",
        raw={"record": rec, "cid": c.get("cid"), "time_us": ev.get("time_us")},
    ), langs, did


class ConsumidorJetstream:
    def __init__(self, url=None, casador=None, duracao=None):
        self.url = url or settings.JETSTREAM_URL
        self.casador = casador or Casador()
        self.duracao = duracao  # segundos (para testes); None = para sempre
        self.stats = {"eventos": 0, "casados": 0, "salvos": 0, "reconexoes": 0}
        self._ultimo_cursor = None
        self._cursor_salvo_em = 0.0

    async def _processar(self, ev):
        self.stats["eventos"] += 1
        self._ultimo_cursor = ev.get("time_us") or self._ultimo_cursor
        convertido = evento_para_post(ev)
        if not convertido:
            return
        coletado, langs, did = convertido
        estacoes = self.casador.casar(coletado.text, langs, did)
        if not estacoes:
            return
        self.stats["casados"] += 1
        criados = await sync_to_async(registrar, thread_sensitive=True)(coletado, estacoes)
        self.stats["salvos"] += len(criados)
        if criados:
            log.info("post_salvo estacoes=%s texto=%r", estacoes, coletado.text[:70])

    async def _talvez_salvar_cursor(self, forcar=False):
        if self._ultimo_cursor and (forcar or time.monotonic() - self._cursor_salvo_em > 5):
            await sync_to_async(salvar_cursor, thread_sensitive=True)(self._ultimo_cursor, self.stats)
            self._cursor_salvo_em = time.monotonic()

    async def rodar(self):
        await sync_to_async(self.casador.carregar, thread_sensitive=True)()
        cursor = await sync_to_async(ler_cursor, thread_sensitive=True)()
        backoff = 1
        fim = time.monotonic() + self.duracao if self.duracao else None
        while fim is None or time.monotonic() < fim:
            retomar = cursor - RECUO_US if cursor else None
            url = montar_url(self.url, retomar)
            try:
                log.info("conectando url=%s cursor=%s", self.url, retomar)
                async with websockets.connect(url, max_size=2**21, ping_interval=20, ping_timeout=20, open_timeout=15) as ws:
                    backoff = 1
                    while fim is None or time.monotonic() < fim:
                        restante = None if fim is None else max(0.1, fim - time.monotonic())
                        try:
                            msg = await asyncio.wait_for(ws.recv(), timeout=min(30, restante or 30))
                        except asyncio.TimeoutError:
                            continue
                        try:
                            await self._processar(json.loads(msg))
                        except Exception:  # um evento ruim nunca derruba o consumidor
                            log.exception("erro_processando_evento")
                        await self._talvez_salvar_cursor()
                        # Só pula para a thread do ORM quando as regras realmente venceram.
                        if self.casador.vencido():
                            await sync_to_async(self.casador.carregar, thread_sensitive=True)()
            except Exception as exc:
                # Rede, handshake, mensagem inválida ou banco ocupado: nada disso pode
                # derrubar a coleta em tempo real; reconecta com backoff.
                self.stats["reconexoes"] += 1
                espera = min(60, backoff) * (0.5 + random.random())
                esperado = isinstance(exc, (websockets.ConnectionClosed, OSError, websockets.InvalidStatus, asyncio.TimeoutError))
                (log.warning if esperado else log.exception)("conexao_perdida erro=%r reconectando_em=%.1fs", exc, espera)
                try:
                    await self._talvez_salvar_cursor(forcar=True)
                except Exception:
                    log.exception("cursor_nao_salvo")
                cursor = self._ultimo_cursor or cursor
                await asyncio.sleep(espera)
                backoff *= 2
        await self._talvez_salvar_cursor(forcar=True)
        return self.stats

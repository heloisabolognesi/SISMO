"""
Consumers WebSocket.

ws/estacao/<slug>/  eventos: conexao, recentes, post.novo, metricas.tick (5 s),
                    abalo.novo, abalo.atualizado, topicos.atualizados
ws/alertas/         eventos: conexao, abalos.ativos, abalo.novo, abalo.atualizado
                    (alimenta o contador, o toast e o carimbo em todas as telas)

Dois modos de entrega:
- push: com Redis (Docker/produção), os eventos chegam pelos grupos do
  channel layer, publicados pela análise e pelo detector de abalos.
- polling: sem Redis o channel layer é em memória e não atravessa processos
  (o coletor roda separado do servidor web). O consumer então consulta o
  banco a cada 2 s. O front recebe exatamente os mesmos eventos.
"""
import asyncio
import logging
from datetime import timedelta

from channels.db import database_sync_to_async
from channels.generic.websocket import AsyncJsonWebsocketConsumer
from channels.layers import InMemoryChannelLayer
from django.db.models import Count, Q
from django.utils import timezone

from alerts.models import Quake
from analysis.sismologia import medir
from api import painel
from core.models import Station
from sources.models import Post

from .publicar import grupo

log = logging.getLogger("sismo.realtime")

TICK_METRICAS = 5
TICK_POLLING = 2


def modo_polling(camada):
    return isinstance(camada, InMemoryChannelLayer)


class VigiaAbalos:
    """Detecta mudanças em abalos consultando o banco (modo polling)."""

    def __init__(self, station_id=None):
        self.station_id = station_id
        self.desde = timezone.now()
        self.vistos = {}

    def _qs(self):
        qs = Quake.objects.select_related("station").prefetch_related("replicas", "topics")
        return qs.filter(station_id=self.station_id) if self.station_id else qs

    def iniciar(self):
        for q in self._qs().filter(status__in=["ativo", "monitorando"]):
            self.vistos[q.pk] = (q.status, q.replicas.count(), q.magnitude)

    def novidades(self):
        eventos = []
        for q in self._qs().filter(updated_at__gt=self.desde - timedelta(seconds=1)).order_by("updated_at"):
            estado = (q.status, q.replicas.count(), q.magnitude)
            anterior = self.vistos.get(q.pk)
            if anterior == estado:
                continue
            if anterior is None and q.started_at >= self.desde - timedelta(minutes=20):
                tipo, evento = "abalo.novo", "novo"
            elif anterior and estado[1] > anterior[1]:
                tipo, evento = "abalo.atualizado", "replica"
            elif anterior and estado[0] != anterior[0]:
                tipo, evento = "abalo.atualizado", estado[0]
            else:
                tipo, evento = "abalo.atualizado", "intensificou"
            self.vistos[q.pk] = estado
            notificado = evento not in ("novo", "replica", "encerrado") or q.notifications.filter(channel="interno").exists()
            eventos.append((tipo, {**painel.abalo(q), "evento": evento, "epicentro": painel.epicentro(q)[:5], "notificar": notificado}))
        self.desde = timezone.now()
        return eventos


class ConsumerBase(AsyncJsonWebsocketConsumer):
    grupos: list = []

    async def enviar(self, tipo, dados):
        await self.send_json({"tipo": tipo, "dados": dados})

    async def evento(self, msg):
        """Handler dos eventos publicados no grupo (modo push)."""
        await self.enviar(msg["tipo"], msg["dados"])

    async def disconnect(self, code):
        # O connect pode ainda estar esperando o banco quando a aba fecha: a marca
        # "fechado" impede que ele crie laços depois daqui (ficariam rodando para sempre).
        self.fechado = True
        for t in getattr(self, "tarefas", []):
            t.cancel()
        for g in self.grupos:
            await self.channel_layer.group_discard(g, self.channel_name)

    def iniciar_laco(self, intervalo, fn):
        if getattr(self, "fechado", False):
            return
        self.tarefas = getattr(self, "tarefas", [])
        self.tarefas.append(asyncio.create_task(self._laco(intervalo, fn)))

    async def _laco(self, intervalo, fn):
        try:
            while True:
                await asyncio.sleep(intervalo)
                await fn()
        except asyncio.CancelledError:
            pass
        except Exception:
            log.exception("laco_ws_falhou")


class EstacaoConsumer(ConsumerBase):
    async def connect(self):
        self.slug = self.scope["url_route"]["kwargs"]["slug"]
        self.station = await database_sync_to_async(Station.objects.filter(slug=self.slug).first)()
        if not self.station:
            await self.close(code=4404)
            return
        self.grupos = [grupo(self.slug)]
        for g in self.grupos:
            await self.channel_layer.group_add(g, self.channel_name)
        await self.accept()
        self.polling = modo_polling(self.channel_layer)
        await self.enviar("conexao", {"estado": "aberta", "modo": "polling" if self.polling else "push", "estacao": self.slug})
        await self.enviar("recentes", await database_sync_to_async(painel.recentes)(self.station))
        await self.tick_metricas()
        self.iniciar_laco(TICK_METRICAS, self.tick_metricas)
        if self.polling:
            self.ultimo_post = await database_sync_to_async(
                lambda: Post.objects.filter(station=self.station).order_by("-id").values_list("id", flat=True).first() or 0)()
            self.vigia = VigiaAbalos(self.station.id)
            await database_sync_to_async(self.vigia.iniciar)()
            self.iniciar_laco(TICK_POLLING, self.consultar_banco)

    def _metricas(self):
        agora = timezone.now()
        leitura = medir(self.station, agora)
        ultimo_min = Post.objects.filter(station=self.station, created_at__gt=agora - timedelta(seconds=60)).count()
        comp = Post.objects.filter(station=self.station, created_at__gt=agora - timedelta(minutes=15)).aggregate(
            pos=Count("id", filter=Q(sentiment__label="pos")), neu=Count("id", filter=Q(sentiment__label="neu")),
            neg=Count("id", filter=Q(sentiment__label="neg")))
        tot = sum(comp.values())
        return {
            "t": painel.ms(agora), "volume": leitura.volume, "porMinuto": ultimo_min, "taxaNeg": leitura.taxa_neg,
            "z": leitura.z, "zVolume": leitura.z_volume, "zNegativos": leitura.z_negativos, "magnitude": leitura.magnitude,
            "baseVolume": leitura.base_volume, "baseTaxaNeg": leitura.base_taxa_neg, "janelaMin": 15,
            "composicao": {k: v / tot for k, v in comp.items()} if tot else None,
            # Campo adicionado no passo 5: a mesma leitura separada por rede.
            "por_fonte": {f: self._leitura_fonte(agora, f) for f in ("bluesky", "youtube")},
        }

    def _leitura_fonte(self, agora, fonte):
        l = medir(self.station, agora, fonte)
        return {"volume": l.volume, "taxaNeg": l.taxa_neg, "z": l.z, "magnitude": l.magnitude,
                "baseVolume": l.base_volume, "baseTaxaNeg": l.base_taxa_neg}

    async def tick_metricas(self):
        await self.enviar("metricas.tick", await database_sync_to_async(self._metricas)())

    def _novos_posts(self):
        novos = list(painel.posts_qs().filter(station=self.station, id__gt=self.ultimo_post, sentiment__isnull=False)
                     .order_by("id")[:200])
        if novos:
            self.ultimo_post = novos[-1].id
        return [painel.post(p) for p in novos]

    async def consultar_banco(self):
        for p in await database_sync_to_async(self._novos_posts)():
            await self.enviar("post.novo", p)
        for tipo, dados in await database_sync_to_async(self.vigia.novidades)():
            await self.enviar(tipo, dados)


class AlertasConsumer(ConsumerBase):
    async def connect(self):
        self.grupos = ["alertas"]
        await self.channel_layer.group_add("alertas", self.channel_name)
        await self.accept()
        self.polling = modo_polling(self.channel_layer)
        await self.enviar("conexao", {"estado": "aberta", "modo": "polling" if self.polling else "push"})
        await self.enviar("abalos.ativos", await database_sync_to_async(self._ativos)())
        if self.polling:
            self.vigia = VigiaAbalos()
            await database_sync_to_async(self.vigia.iniciar)()
            self.iniciar_laco(TICK_POLLING * 2, self.consultar_banco)

    def _ativos(self):
        qs = list(Quake.objects.filter(status__in=["ativo", "monitorando"]).select_related("station").prefetch_related("replicas", "topics"))
        com_combinado = {q.station_id for q in qs if q.source is None}
        unicos = [q for q in qs if q.source is None or q.station_id not in com_combinado]
        return {"total": len(unicos), "abalos": [painel.abalo(q) for q in unicos]}

    async def consultar_banco(self):
        eventos = await database_sync_to_async(self.vigia.novidades)()
        for tipo, dados in eventos:
            await self.enviar(tipo, dados)
        if eventos:
            await self.enviar("abalos.ativos", await database_sync_to_async(self._ativos)())

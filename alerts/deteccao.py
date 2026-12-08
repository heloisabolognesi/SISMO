"""
Detecção de abalos (executada a cada 5 min pelo Celery Beat).

Máquina de estados por estação:

    (sem abalo) --z ≥ limiar, fora do cooldown--> ATIVO
    ATIVO       --z volta ao normal-----------------> MONITORANDO
    MONITORANDO --novo pico em até 6 h do início---> ATIVO  (+ réplica)
    MONITORANDO --1 h sem janela anômala----------> ENCERRADO

Cada estação tem uma máquina combinada (source vazio, comportamento original)
e, com QUAKE_PER_SOURCE, uma por fonte (bluesky, youtube), independentes.
"""
import logging
from datetime import timedelta

from django.db import transaction
from django.db.models import Count
from django.utils import timezone

from analysis.models import Topic
from analysis.sismologia import Leitura, impacto, medir
from core.models import Station
from sources.models import Post

from . import laudo
from .models import Quake, Replica
from .notificar import notificar

log = logging.getLogger("sismo.abalos")

JANELA_REPLICA = timedelta(hours=6)
NORMAL_PARA_ENCERRAR = timedelta(hours=1)
TAMANHO_EPICENTRO = 10


def _filtro_fonte(fonte):
    return {"source": fonte} if fonte else {"source__isnull": True}


def calcular_participacao(quake, agora):
    """Proporção das menções de cada rede no período do abalo (todas as redes)."""
    contagem = dict(Post.objects.filter(station=quake.station, created_at__gte=quake.started_at - timedelta(minutes=15),
                                        created_at__lte=agora).values_list("source").annotate(n=Count("id")))
    total = sum(contagem.values())
    return {f: round(contagem.get(f, 0) / total, 4) for f in ("bluesky", "youtube")} if total else {}


def calcular_epicentro(quake, agora):
    """Posts negativos do período do abalo, ordenados por engajamento × intensidade (da fonte do abalo, se houver)."""
    candidatos = (Post.objects.filter(station=quake.station, sentiment__label="neg",
                                      created_at__gte=quake.started_at - timedelta(minutes=15), created_at__lte=agora,
                                      **({"source": quake.source} if quake.source else {}))
                  .select_related("sentiment"))
    ordenados = sorted(candidatos, key=impacto, reverse=True)[:TAMANHO_EPICENTRO]
    quake.epicenter.set(ordenados)
    topicos = (Topic.objects.filter(posttopic__post__in=ordenados, **_filtro_fonte(quake.source)).annotate(n=Count("posttopic"))
               .order_by("-n", "-volume")[:3])
    quake.topics.set(topicos)
    quake.participation = calcular_participacao(quake, agora)


def _atualizar_pico(quake, leitura: Leitura):
    if leitura.magnitude > quake.magnitude:
        quake.magnitude = leitura.magnitude
        quake.peak_z = round(leitura.z, 3)
        quake.trigger_metric = leitura.metrica
    quake.volume_peak = max(quake.volume_peak, leitura.volume)
    quake.neg_rate_peak = max(quake.neg_rate_peak, leitura.taxa_neg)


def _fechar_laudo(quake):
    quake.report = laudo.texto(quake)
    quake.save()


@transaction.atomic
def avaliar(station: Station, agora=None, fonte=None):
    """
    Avalia uma estação; retorna (evento, abalo, leitura). evento ∈ {None, novo, intensificou, replica, monitorando, encerrado}.
    `fonte` None = combinado (comportamento original); "bluesky"/"youtube" = máquina daquela rede.
    """
    agora = agora or timezone.now()
    leitura = medir(station, agora, fonte)
    anomala = leitura.anomala(station.alert_z_threshold)
    aberto = (Quake.objects.select_for_update().filter(station=station, status__in=[Quake.Status.ACTIVE, Quake.Status.MONITORING],
                                                       **_filtro_fonte(fonte))
              .order_by("-started_at").first())

    # Abalo antigo em monitoramento que passou da janela de réplicas: encerra antes de abrir outro.
    if aberto and anomala and aberto.status == Quake.Status.MONITORING and agora - aberto.started_at > JANELA_REPLICA:
        aberto.status, aberto.ended_at = Quake.Status.CLOSED, aberto.last_anomalous_at + timedelta(minutes=15)
        _fechar_laudo(aberto)
        notificar(aberto, "encerrado")
        aberto = None

    if anomala:
        if aberto is None:
            ultimo = Quake.objects.filter(station=station, **_filtro_fonte(fonte)).order_by("-started_at").first()
            fim_ultimo = (ultimo.ended_at or ultimo.started_at) if ultimo else None
            if fim_ultimo and agora - fim_ultimo < timedelta(minutes=station.alert_cooldown_minutes):
                log.info("abalo_em_cooldown estacao=%s fonte=%s z=%.2f", station.slug, fonte or "combinado", leitura.z)
                return None, ultimo, leitura
            # Início = primeiro post da janela anômala (não o começo da janela de 15 min).
            primeiro = (Post.objects.filter(station=station, created_at__gt=agora - timedelta(minutes=15), created_at__lte=agora,
                                            **({"source": fonte} if fonte else {}))
                        .order_by("created_at").values_list("created_at", flat=True).first())
            quake = Quake.objects.create(
                station=station, source=fonte, started_at=primeiro or agora - timedelta(minutes=15), magnitude=leitura.magnitude,
                peak_z=round(leitura.z, 3), trigger_metric=leitura.metrica, status=Quake.Status.ACTIVE,
                volume_peak=leitura.volume, volume_baseline=round(leitura.base_volume, 3),
                neg_rate_peak=leitura.taxa_neg, neg_rate_baseline=leitura.base_taxa_neg, last_anomalous_at=agora,
            )
            calcular_epicentro(quake, agora)
            _fechar_laudo(quake)
            log.warning("abalo_novo estacao=%s fonte=%s M=%.1f z=%.2f metrica=%s", station.slug, fonte or "combinado",
                        quake.magnitude, leitura.z, leitura.metrica)
            notificar(quake, "novo")
            return "novo", quake, leitura

        evento = "intensificou"
        if aberto.status == Quake.Status.MONITORING:
            Replica.objects.create(quake=aberto, occurred_at=agora, magnitude=leitura.magnitude, peak_z=round(leitura.z, 3))
            aberto.status = Quake.Status.ACTIVE
            evento = "replica"
        _atualizar_pico(aberto, leitura)
        aberto.last_anomalous_at = agora
        calcular_epicentro(aberto, agora)
        _fechar_laudo(aberto)
        notificar(aberto, evento)
        return evento, aberto, leitura

    if aberto:
        if aberto.status == Quake.Status.ACTIVE:
            aberto.status = Quake.Status.MONITORING
            _fechar_laudo(aberto)
            notificar(aberto, "monitorando")
            return "monitorando", aberto, leitura
        if agora - aberto.last_anomalous_at >= NORMAL_PARA_ENCERRAR:
            aberto.status = Quake.Status.CLOSED
            aberto.ended_at = aberto.last_anomalous_at + timedelta(minutes=15)
            _fechar_laudo(aberto)
            notificar(aberto, "encerrado")
            return "encerrado", aberto, leitura
    return None, aberto, leitura

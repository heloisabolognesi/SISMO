"""
Avisos de abalo.

- Interno: registro em Notification + evento no WebSocket (grupo da estação e
  grupo global "alertas", que alimenta o contador do cabeçalho em todas as telas).
- E-mail: para abalo novo e réplica, se a estação pedir. Enviado por tarefa
  Celery depois do commit, para não travar a detecção.
"""
import logging

from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from realtime.publicar import publicar, publicar_grupo

from .models import Notification, Quake

log = logging.getLogger("sismo.alertas")

GRUPO_GLOBAL = "alertas"
EVENTOS_REGISTRADOS = {"novo": Notification.Event.NEW, "replica": Notification.Event.REPLICA, "encerrado": Notification.Event.CLOSED}
EVENTOS_EMAIL = {"novo", "replica"}


def abalo_para_evento(q: Quake, evento=None):
    from api.painel import abalo, epicentro  # import tardio: evita ciclo entre apps

    return {**abalo(q), "evento": evento, "epicentro": epicentro(q)[:5]}


def destinatarios(station):
    return [e for e in (station.alert_recipients or settings.ALERT_EMAIL_TO) if e]


JANELA_DEDUP = timedelta(minutes=30)


def gemeo_notificado(quake: Quake, evento: str):
    """
    Deduplicação de alertas: o abalo combinado e um abalo por fonte da mesma
    estação, na mesma janela, são o mesmo acontecimento. Se o outro já foi
    notificado (mesmo evento, últimos 30 min, ainda aberto ou acabou de fechar),
    este não gera nova notificação. Retorna o abalo já notificado, ou None.
    """
    if evento not in EVENTOS_REGISTRADOS:
        return None
    n = (Notification.objects.filter(
            channel=Notification.Channel.INTERNAL, event=EVENTOS_REGISTRADOS[evento],
            sent_at__gte=timezone.now() - JANELA_DEDUP, quake__station=quake.station)
         .exclude(quake=quake).select_related("quake").order_by("-sent_at").first())
    if not n:
        return None
    outro = n.quake
    perto = abs(outro.started_at - quake.started_at) <= JANELA_DEDUP or evento != "novo"
    return outro if outro.source != quake.source and perto else None


def notificar(quake: Quake, evento: str):
    tipo = "abalo.novo" if evento == "novo" else "abalo.atualizado"
    gemeo = gemeo_notificado(quake, evento)
    dados = {**abalo_para_evento(quake, evento), "notificar": gemeo is None, "duplicadoDe": gemeo.code if gemeo else None}
    # O evento WebSocket sempre sai (as listas precisam do abalo); o front só mostra aviso se "notificar".
    transaction.on_commit(lambda: (publicar(quake.station.slug, tipo, dados), publicar_grupo(GRUPO_GLOBAL, tipo, dados)))
    if gemeo:
        log.info("notificacao_deduplicada abalo=%s fonte=%s gemeo=%s evento=%s", quake.code, quake.source or "combinado", gemeo.code, evento)
        return

    if evento in EVENTOS_REGISTRADOS:
        Notification.objects.create(quake=quake, channel=Notification.Channel.INTERNAL,
                                    event=EVENTOS_REGISTRADOS[evento], sent_at=timezone.now())
    if evento in EVENTOS_EMAIL and quake.station.alert_email and destinatarios(quake.station):
        from .tasks import enviar_email_abalo

        transaction.on_commit(lambda: enviar_email_abalo.delay(quake.id, evento))

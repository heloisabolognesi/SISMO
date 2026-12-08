import logging

from celery import shared_task
from django.conf import settings
from django.core.mail import EmailMultiAlternatives
from django.template.loader import render_to_string
from django.utils import timezone

from core.models import Station

from . import deteccao, laudo
from .models import Notification, Quake
from .notificar import destinatarios

log = logging.getLogger("sismo.alertas")


@shared_task(name="alerts.detectar_abalos", ignore_result=True)
def detectar_abalos():
    """A cada 5 min: avalia todas as estações ativas. Erro numa estação não afeta as outras."""
    resumo = {}
    # Combinado primeiro (comportamento original); depois cada fonte, se ligado.
    fontes = [None] + (["bluesky", "youtube"] if settings.QUAKE_PER_SOURCE else [])
    for st in Station.objects.filter(active=True):
        for fonte in fontes:
            chave = st.slug if fonte is None else f"{st.slug}:{fonte}"
            try:
                evento, quake, leitura = deteccao.avaliar(st, fonte=fonte)
                resumo[chave] = {"z": round(leitura.z, 2), "M": leitura.magnitude, "evento": evento}
            except Exception:
                log.exception("deteccao_falhou estacao=%s fonte=%s", st.slug, fonte or "combinado")
    log.info("deteccao %s", resumo)
    return resumo


@shared_task(name="alerts.enviar_email_abalo", ignore_result=True, autoretry_for=(OSError,), retry_backoff=60, max_retries=3)
def enviar_email_abalo(quake_id, evento="novo"):
    q = Quake.objects.select_related("station").get(pk=quake_id)
    para = destinatarios(q.station)
    if not para:
        return
    titulo = "Abalo registrado" if evento == "novo" else "Réplica registrada"
    ctx = {
        "q": q, "evento": evento, "titulo": titulo, "classe": laudo.classe(q.magnitude),
        "magnitude": laudo.num(q.magnitude), "laudo": laudo.gerar(q),
        "epicentro": q.epicenter.select_related("sentiment").all()[:5],
        "url": f"{settings.SITE_URL}/abalos/{q.code}/",
    }
    assunto = f"[SISMO] {titulo}: M {ctx['magnitude']} · {q.station.name}"
    texto = f"{titulo} na estação {q.station.name}\n\n" + "\n\n".join(ctx["laudo"]) + f"\n\nBoletim: {ctx['url']}"
    msg = EmailMultiAlternatives(assunto, texto, settings.DEFAULT_FROM_EMAIL, para)
    msg.attach_alternative(render_to_string("alerts/email_abalo.html", ctx), "text/html")
    notif = Notification(quake=q, channel=Notification.Channel.EMAIL, recipient=", ".join(para)[:254],
                         event=Notification.Event.NEW if evento == "novo" else Notification.Event.REPLICA)
    try:
        msg.send()
        notif.sent_at = timezone.now()
    except Exception as exc:
        notif.error = str(exc)[:1000]
        log.error("email_falhou abalo=%s erro=%s", q.code, exc)
    notif.save()

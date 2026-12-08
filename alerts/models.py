"""Alertas: abalos (anomalias), réplicas e notificações."""
from django.conf import settings
from django.db import models

from analysis.models import Topic
from core.models import Station
from sources.models import Post


class Quake(models.Model):
    """Abalo: pico anômalo de volume ou de negatividade numa estação."""

    class Status(models.TextChoices):
        ACTIVE = "ativo", "ativo"
        MONITORING = "monitorando", "monitorando"
        CLOSED = "encerrado", "encerrado"

    class Metric(models.TextChoices):
        VOLUME = "volume", "volume"
        NEG_RATE = "neg_rate", "taxa de negativos"

    station = models.ForeignKey(Station, verbose_name="estação", on_delete=models.CASCADE, related_name="quakes")
    source = models.CharField(
        "fonte", max_length=10, choices=[("bluesky", "Bluesky"), ("youtube", "YouTube")], null=True, blank=True, db_index=True,
        help_text="Vazio = detectado no combinado (todas as redes). Preenchido = detecção por fonte (QUAKE_PER_SOURCE).",
    )
    started_at = models.DateTimeField("início", db_index=True)
    ended_at = models.DateTimeField("fim", null=True, blank=True)
    magnitude = models.FloatField("magnitude", help_text="0 a 10: M = min(10, 2,6 · ln(1 + z)).")
    peak_z = models.FloatField("z-score de pico")
    trigger_metric = models.CharField("métrica que disparou", max_length=10, choices=Metric.choices)
    status = models.CharField("status", max_length=12, choices=Status.choices, default=Status.ACTIVE, db_index=True)

    volume_peak = models.PositiveIntegerField("volume de pico", default=0)
    volume_baseline = models.FloatField("volume de base", default=0)
    neg_rate_peak = models.FloatField("taxa de negativos no pico", default=0)
    neg_rate_baseline = models.FloatField("taxa de negativos de base", default=0)
    last_anomalous_at = models.DateTimeField(
        "última janela anômala", null=True, blank=True,
        help_text="O abalo é encerrado após 1 h sem janelas anômalas.",
    )

    epicenter = models.ManyToManyField(Post, verbose_name="epicentro", blank=True, related_name="epicenter_of")
    topics = models.ManyToManyField(Topic, verbose_name="tópicos envolvidos", blank=True, related_name="quakes")
    report = models.TextField("laudo", blank=True)
    participation = models.JSONField(
        "participação por fonte", default=dict, blank=True,
        help_text='Proporção das menções de cada rede no período do abalo, ex.: {"bluesky": 0.82, "youtube": 0.18}.',
    )
    updated_at = models.DateTimeField("atualizado em", auto_now=True)

    class Meta:
        verbose_name = "abalo"
        verbose_name_plural = "abalos"
        ordering = ["-started_at"]

    def __str__(self):
        return f"{self.code} · M {self.magnitude:.1f}"

    @property
    def code(self):
        """Código do boletim, ex.: AB-01-261130-0042."""
        return f"AB-{self.station.code}-{self.started_at:%y%m%d}-{self.pk or 0:04d}"

    @property
    def dominant_source(self):
        """Rede com maior participação (ou a própria fonte, num abalo por fonte)."""
        if self.participation:
            return max(self.participation, key=self.participation.get)
        return self.source

    @property
    def duration(self):
        return (self.ended_at - self.started_at) if self.ended_at else None


class Replica(models.Model):
    """Réplica: novo pico dentro de 6 h de um abalo."""

    quake = models.ForeignKey(Quake, verbose_name="abalo", on_delete=models.CASCADE, related_name="replicas")
    occurred_at = models.DateTimeField("ocorreu em")
    magnitude = models.FloatField("magnitude")
    peak_z = models.FloatField("z-score")

    class Meta:
        verbose_name = "réplica"
        verbose_name_plural = "réplicas"
        ordering = ["occurred_at"]

    def __str__(self):
        return f"Réplica M {self.magnitude:.1f} em {self.occurred_at:%d/%m %H:%M}"


class Notification(models.Model):
    """Aviso de um abalo, interno (tempo real) ou por e-mail."""

    class Channel(models.TextChoices):
        INTERNAL = "interno", "interno"
        EMAIL = "email", "e-mail"

    class Event(models.TextChoices):
        NEW = "novo", "abalo novo"
        REPLICA = "replica", "réplica"
        CLOSED = "encerrado", "encerrado"

    quake = models.ForeignKey(Quake, verbose_name="abalo", on_delete=models.CASCADE, related_name="notifications")
    channel = models.CharField("canal", max_length=8, choices=Channel.choices)
    event = models.CharField("evento", max_length=10, choices=Event.choices, default=Event.NEW)
    recipient = models.CharField("destinatário", max_length=254, blank=True)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, verbose_name="usuário", null=True, blank=True, on_delete=models.CASCADE)
    sent_at = models.DateTimeField("enviada em", null=True, blank=True)
    read = models.BooleanField("lida", default=False)
    error = models.TextField("erro", blank=True)

    class Meta:
        verbose_name = "notificação"
        verbose_name_plural = "notificações"
        ordering = ["-sent_at"]

    def __str__(self):
        return f"{self.get_channel_display()} · {self.quake}"

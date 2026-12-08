"""Coleta: posts/comentários das redes, uso de cota e estado dos coletores."""
from django.db import models
from django.db.models import Sum
from django.utils import timezone

from core.models import Station


class Post(models.Model):
    """Uma vibração: post do Bluesky ou comentário/vídeo do YouTube."""

    class Source(models.TextChoices):
        BLUESKY = "bluesky", "Bluesky"
        YOUTUBE = "youtube", "YouTube"

    class Kind(models.TextChoices):
        POST = "post", "post"
        REPLY = "reply", "resposta"
        COMMENT = "comment", "comentário"
        VIDEO = "video", "vídeo"

    source = models.CharField("fonte", max_length=10, choices=Source.choices)
    external_id = models.CharField(
        "ID externo", max_length=300,
        help_text="URI at:// no Bluesky; ID do comentário ou do vídeo no YouTube.",
    )
    station = models.ForeignKey(Station, verbose_name="estação", on_delete=models.CASCADE, related_name="posts")
    kind = models.CharField("tipo", max_length=10, choices=Kind.choices, default=Kind.POST)
    text = models.TextField("texto")
    language = models.CharField("idioma", max_length=8, blank=True)
    author_hash = models.CharField(
        "autor (hash)", max_length=64, db_index=True,
        help_text="SHA-256 com salt. O handle nunca é armazenado (LGPD).",
    )
    url = models.URLField("URL", max_length=500, blank=True)
    created_at = models.DateTimeField("publicado em", db_index=True)
    collected_at = models.DateTimeField("coletado em", default=timezone.now)

    likes = models.PositiveIntegerField("curtidas", default=0)
    reposts = models.PositiveIntegerField("compartilhamentos", default=0)
    replies = models.PositiveIntegerField("respostas", default=0)
    views = models.PositiveBigIntegerField("visualizações", null=True, blank=True)
    metrics_updated_at = models.DateTimeField("métricas atualizadas em", null=True, blank=True)

    parent_video = models.ForeignKey(
        "self", verbose_name="vídeo pai", null=True, blank=True, on_delete=models.SET_NULL,
        related_name="comments", limit_choices_to={"kind": "video"},
    )
    raw = models.JSONField("dados brutos", default=dict, blank=True)

    class Meta:
        verbose_name = "post"
        verbose_name_plural = "posts"
        ordering = ["-created_at"]
        constraints = [
            # Deduplicação por estação: um post que cita duas marcas conta nas duas.
            models.UniqueConstraint(fields=["station", "source", "external_id"], name="post_unico_por_estacao_fonte"),
        ]
        indexes = [
            models.Index(fields=["station", "created_at"], name="post_estacao_data"),
            models.Index(fields=["source", "created_at"], name="post_fonte_data"),
        ]

    def __str__(self):
        return f"[{self.get_source_display()}] {self.text[:60]}"

    @property
    def author_short(self):
        """Únicos 4 caracteres do autor exibidos na interface."""
        return self.author_hash[:4]

    @property
    def engagement(self):
        return self.likes + 2 * self.reposts + self.replies


class QuotaUsage(models.Model):
    """Cada chamada à YouTube Data API v3 e as unidades de cota que custou."""

    COSTS = {"search.list": 100, "commentThreads.list": 1, "videos.list": 1, "channels.list": 1}

    api = models.CharField("API", max_length=20, default="youtube")
    endpoint = models.CharField("método", max_length=40)
    units = models.PositiveIntegerField("unidades")
    date = models.DateField("dia (horário do Pacífico)", db_index=True,
                            help_text="A cota do YouTube zera à meia-noite no horário do Pacífico.")
    called_at = models.DateTimeField("chamada em", default=timezone.now)
    station = models.ForeignKey(Station, verbose_name="estação", null=True, blank=True, on_delete=models.SET_NULL)
    detail = models.CharField("detalhe", max_length=200, blank=True)

    class Meta:
        verbose_name = "uso de cota"
        verbose_name_plural = "uso de cota"
        ordering = ["-called_at"]

    def __str__(self):
        return f"{self.date} {self.endpoint} ({self.units} un.)"

    @classmethod
    def used_on(cls, date, api="youtube"):
        return cls.objects.filter(api=api, date=date).aggregate(t=Sum("units"))["t"] or 0


class CollectorState(models.Model):
    """Estado persistente dos coletores (ex.: cursor time_us do Jetstream)."""

    key = models.CharField("chave", max_length=80, unique=True)
    value = models.JSONField("valor", default=dict)
    updated_at = models.DateTimeField("atualizado em", auto_now=True)

    class Meta:
        verbose_name = "estado de coletor"
        verbose_name_plural = "estados dos coletores"

    def __str__(self):
        return self.key

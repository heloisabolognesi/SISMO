"""Modelos base do SISMO: a Estação (marca monitorada)."""
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models

from .textos import normalizar


class Timestamped(models.Model):
    """Base abstrata com datas de criação e atualização."""

    criado_em = models.DateTimeField("criado em", auto_now_add=True)
    atualizado_em = models.DateTimeField("atualizado em", auto_now=True)

    class Meta:
        abstract = True


class Station(Timestamped):
    """Estação: uma marca monitorada e as regras de alerta dela."""

    class Artigo(models.TextChoices):
        O = "o", "o (masculino)"
        A = "a", "a (feminino)"
        OS = "os", "os (masculino plural)"
        AS = "as", "as (feminino plural)"

    name = models.CharField("nome", max_length=80)
    slug = models.SlugField("identificador", max_length=60, unique=True)
    code = models.CharField("código", max_length=2, help_text="Dois dígitos exibidos na interface, ex.: 01.")
    article = models.CharField(
        "artigo", max_length=2, choices=Artigo.choices, default=Artigo.O,
        help_text="Usado nos textos automáticos: 'ao iFood', 'à VoaBem', 'dos Correios'.",
    )
    sector = models.CharField("setor", max_length=60, blank=True)

    terms = models.JSONField("termos", default=list, blank=True, help_text="Lista de termos monitorados.")
    hashtags = models.JSONField("hashtags", default=list, blank=True)
    bluesky_handles = models.JSONField("perfis no Bluesky", default=list, blank=True)
    youtube_channel_ids = models.JSONField("canais do YouTube", default=list, blank=True)
    youtube_video_ids = models.JSONField("vídeos fixos do YouTube", default=list, blank=True)
    languages = models.JSONField("idiomas", default=list, blank=True, help_text="Códigos ISO 639-1, ex.: ['pt'].")

    active = models.BooleanField("ativa", default=True)
    alert_z_threshold = models.FloatField(
        "sensibilidade (limiar z)", default=2.5,
        validators=[MinValueValidator(1.0), MaxValueValidator(6.0)],
        help_text="Um abalo é declarado quando o z-score passa deste valor.",
    )
    alert_cooldown_minutes = models.PositiveIntegerField(
        "cooldown do alerta (min)", default=45,
        help_text="Intervalo mínimo entre dois abalos novos da mesma estação.",
    )
    alert_email = models.BooleanField("alertar por e-mail", default=True)
    alert_recipients = models.JSONField(
        "destinatários do e-mail", default=list, blank=True,
        help_text="Vazio = usa ALERT_EMAIL_TO do .env.",
    )

    class Meta:
        verbose_name = "estação"
        verbose_name_plural = "estações"
        ordering = ["code", "name"]

    def __str__(self):
        return f"{self.code} · {self.name}"

    def matching_terms(self):
        """Termos, hashtags (sem #) e handles normalizados para o casamento na coleta."""
        brutos = [*self.terms, *(h.lstrip("#") for h in self.hashtags), *self.bluesky_handles]
        return sorted({normalizar(t) for t in brutos if t and normalizar(t)})

    def brand_stopwords(self):
        """Palavras da própria marca, removidas antes da descoberta de tópicos."""
        palavras = set()
        for t in [self.name, *self.terms, *(h.lstrip("#") for h in self.hashtags)]:
            palavras.update(normalizar(t).split())
        return palavras

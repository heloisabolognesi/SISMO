"""Análise: sentimento por post, tópicos (placas) e métricas agregadas."""
from django.db import models

from core.models import Station
from sources.models import Post

# Fonte de uma linha agregada: None = combinado (todas as redes, comportamento original).
FONTES = [("bluesky", "Bluesky"), ("youtube", "YouTube")]


class Sentiment(models.Model):
    """Classificação de sentimento de um post."""

    class Label(models.TextChoices):
        POS = "pos", "positivo"
        NEU = "neu", "neutro"
        NEG = "neg", "negativo"

    post = models.OneToOneField(Post, verbose_name="post", on_delete=models.CASCADE, related_name="sentiment")
    label = models.CharField("rótulo", max_length=3, choices=Label.choices, db_index=True)
    prob_pos = models.FloatField("prob. positivo")
    prob_neu = models.FloatField("prob. neutro")
    prob_neg = models.FloatField("prob. negativo")
    score = models.FloatField("score composto", help_text="De −1 (negativo) a +1 (positivo): prob_pos − prob_neg.")
    model_name = models.CharField("modelo", max_length=80)
    analyzed_at = models.DateTimeField("analisado em", auto_now=True)

    class Meta:
        verbose_name = "sentimento"
        verbose_name_plural = "sentimentos"

    def __str__(self):
        return f"{self.get_label_display()} ({self.score:+.2f})"


class Topic(models.Model):
    """Placa tectônica: tópico descoberto por TF-IDF + NMF numa janela de tempo."""

    station = models.ForeignKey(Station, verbose_name="estação", on_delete=models.CASCADE, related_name="topics")
    source = models.CharField("fonte", max_length=10, choices=FONTES, null=True, blank=True, db_index=True,
                              help_text="Vazio = tópicos de todas as redes (combinado).")
    label = models.CharField("rótulo", max_length=120, help_text="Os 3 termos de maior peso: 'entrega · atraso · pedido'.")
    terms = models.JSONField("termos-chave", default=list, help_text="[{'term': 'entrega', 'weight': 0.42}, ...]")
    window_start = models.DateTimeField("início da janela", db_index=True)
    window_end = models.DateTimeField("fim da janela")
    volume = models.PositiveIntegerField("volume", default=0)
    avg_sentiment = models.FloatField("sentimento médio", default=0)
    previous = models.ForeignKey(
        "self", verbose_name="placa anterior", null=True, blank=True, on_delete=models.SET_NULL,
        related_name="next_versions", help_text="Mesma placa na janela anterior (similaridade de cosseno).",
    )
    growth = models.FloatField("crescimento", null=True, blank=True, help_text="Volume atual ÷ volume anterior − 1.")
    posts = models.ManyToManyField(Post, through="PostTopic", related_name="topics", verbose_name="posts")

    class Meta:
        verbose_name = "placa (tópico)"
        verbose_name_plural = "placas (tópicos)"
        ordering = ["-window_end", "-volume"]
        indexes = [models.Index(fields=["station", "window_end"], name="topico_estacao_janela")]

    def __str__(self):
        return f"{self.station.name}: {self.label}"

    def term_vector(self):
        return {t["term"]: t["weight"] for t in self.terms}


class PostTopic(models.Model):
    post = models.ForeignKey(Post, on_delete=models.CASCADE)
    topic = models.ForeignKey(Topic, on_delete=models.CASCADE)
    weight = models.FloatField("peso", default=0)

    class Meta:
        verbose_name = "post da placa"
        verbose_name_plural = "posts das placas"
        constraints = [models.UniqueConstraint(fields=["post", "topic"], name="post_topico_unico")]


class CombinadoManager(models.Manager):
    """
    Gerenciador padrão de MetricWindow: só as linhas combinadas (source vazio).
    Mantém o comportamento anterior ao passo 5 para todo código existente
    (ex.: .get(station, window_start) continua achando uma linha só).
    """

    def get_queryset(self):
        return super().get_queryset().filter(source__isnull=True)


class MetricWindow(models.Model):
    """Agregado de 15 minutos por estação: base das séries e da detecção de abalos."""

    objects = CombinadoManager()   # combinado (padrão, retrocompatível)
    todas = models.Manager()       # combinado + linhas por fonte

    station = models.ForeignKey(Station, verbose_name="estação", on_delete=models.CASCADE, related_name="metric_windows")
    source = models.CharField("fonte", max_length=10, choices=FONTES, null=True, blank=True,
                              help_text="Vazio = todas as redes (combinado).")
    window_start = models.DateTimeField("início da janela")
    volume = models.PositiveIntegerField("volume", default=0)
    pos_count = models.PositiveIntegerField("positivos", default=0)
    neu_count = models.PositiveIntegerField("neutros", default=0)
    neg_count = models.PositiveIntegerField("negativos", default=0)
    engagement = models.PositiveBigIntegerField("engajamento total", default=0)
    avg_score = models.FloatField("score médio", default=0)

    class Meta:
        verbose_name = "janela de métricas"
        verbose_name_plural = "janelas de métricas"
        ordering = ["-window_start"]
        # Uma linha combinada (source vazio) e uma por fonte para cada janela.
        # Duas restrições porque NULL não é comparado como igual em índices únicos.
        constraints = [
            models.UniqueConstraint(fields=["station", "window_start"], condition=models.Q(source__isnull=True),
                                    name="janela_unica_por_estacao"),
            models.UniqueConstraint(fields=["station", "window_start", "source"], condition=models.Q(source__isnull=False),
                                    name="janela_unica_por_estacao_fonte"),
        ]

    def __str__(self):
        return f"{self.station.name} {self.window_start:%d/%m %H:%M} {self.source or 'combinado'} ({self.volume})"

    @property
    def neg_rate(self):
        return self.neg_count / self.volume if self.volume else 0.0

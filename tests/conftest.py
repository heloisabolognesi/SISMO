"""Fixtures compartilhadas da suíte de regressão."""
import random
from datetime import timedelta

import pytest
from django.utils import timezone

from analysis.metricas import JANELA, inicio_janela
from analysis.models import MetricWindow, Sentiment
from core.models import Station
from core.textos import hash_autor
from sources.models import Post


@pytest.fixture(autouse=True)
def _ambiente_de_teste(settings):
    # Sem modelo pesado nos testes padrão; o léxico cobre o pipeline inteiro.
    settings.SENTIMENT_BACKEND = "textblob"
    settings.ALERT_EMAIL_TO = []


@pytest.fixture
def estacao(db):
    return Station.objects.create(
        name="Teste", slug="teste", code="98", article="o", terms=["teste", "marca teste"],
        hashtags=["#teste"], languages=["pt"], alert_z_threshold=2.5, alert_cooldown_minutes=180,
    )


@pytest.fixture
def criar_post(estacao):
    contador = {"n": 0}

    def _criar(texto="post de teste", rotulo=None, quando=None, estacao_=None, fonte="bluesky", likes=0):
        contador["n"] += 1
        p = Post.objects.create(
            station=estacao_ or estacao, source=fonte, external_id=f"teste/{contador['n']}",
            author_hash=hash_autor(f"autor{contador['n']}"), text=texto, language="pt",
            created_at=quando or timezone.now(), likes=likes,
        )
        if rotulo:
            score = {"pos": 0.8, "neu": 0.0, "neg": -0.9}[rotulo]
            Sentiment.objects.create(post=p, label=rotulo, prob_pos=max(0, score), prob_neg=max(0, -score),
                                     prob_neu=1 - abs(score), score=score, model_name="teste")
        return p

    return _criar


@pytest.fixture
def linha_de_base(estacao):
    """8 dias de janelas de 15 min com ~2 posts e ~25% negativos (como no teste da etapa 6)."""
    rnd = random.Random(7)
    agora = timezone.now()
    Post.objects.create(station=estacao, source="bluesky", external_id="teste/antigo", author_hash="x" * 64,
                        text="primeiro registro", created_at=agora - timedelta(days=9))
    ini, janelas = inicio_janela(agora - timedelta(days=8)), []
    while ini < inicio_janela(agora) - JANELA:
        v = sum(rnd.random() < 0.5 for _ in range(4))
        neg = sum(rnd.random() < 0.25 for _ in range(v))
        janelas.append(MetricWindow(station=estacao, window_start=ini, volume=v, neg_count=neg, neu_count=v - neg, pos_count=0))
        ini += JANELA
    MetricWindow.objects.bulk_create(janelas)
    return agora

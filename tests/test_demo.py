"""Etapa 9: modo demonstração (`simular` e `popular_demo`)."""
import pytest
from django.core.management import CommandError, call_command

from alerts.management.commands.simular import segundos
from alerts.models import Quake
from analysis.models import MetricWindow, Topic
from core import demo
from core.models import Station
from sources.models import Post


@pytest.mark.parametrize("texto,esperado", [("90s", 90), ("2m", 120), ("1m30s", 90), ("45", 45)])
def test_duracoes(texto, esperado):
    assert segundos(texto) == esperado


def test_duracao_invalida():
    with pytest.raises(CommandError):
        segundos("rapido")


@pytest.mark.django_db(transaction=True)
def test_simular_youtube_pelo_pipeline_real(estacao):
    # Janela curta: em ~4 s a rajada do YouTube (ritmo/60 × intensidade = 12 posts/s) passa do limite.
    # Ritmo baixo mantém o tráfego normal do Bluesky perto de zero; com mais posts de fundo, uma
    # máquina lenta chegava a abrir crise também no Bluesky (o simulador segue o relógio real).
    call_command("simular", estacao="teste", abalo_em="0s", fonte="youtube", duracao="4s",
                 ritmo=15, intensidade=48, intervalo="2s", semente=1)
    sim = Post.objects.filter(external_id__startswith="sim:")
    assert sim.filter(source="youtube").count() > sim.filter(source="bluesky").count()
    assert sim.filter(sentiment__isnull=False).count() == sim.count()  # analisados pelo pipeline
    assert MetricWindow.todas.filter(station=estacao, source="youtube").exists()
    assert Quake.objects.filter(station=estacao, source="youtube").exists()
    assert not Quake.objects.filter(station=estacao, source="bluesky").exists()
    comb = Quake.objects.get(station=estacao, source__isnull=True)
    assert comb.dominant_source == "youtube"
    call_command("simular", limpar=True)
    assert not Post.objects.filter(external_id__startswith="sim:").exists()
    assert not Quake.objects.exists()


def test_simular_exige_estacao_valida(db):
    with pytest.raises(CommandError):
        call_command("simular", estacao="nao-existe")


def test_popular_demo_cria_e_limpa(db, monkeypatch):
    # Uma estação só, para o teste ficar rápido.
    monkeypatch.setattr("core.management.commands.popular_demo.ESTACOES_DEMO", [demo.ESTACOES_DEMO[0]])
    call_command("popular_demo", semente=1)
    st = Station.objects.get(slug="pao-dourado")
    posts = Post.objects.filter(station=st, external_id__startswith="demo:")
    assert posts.count() > 500
    assert set(posts.values_list("source", flat=True).distinct()) == {"bluesky", "youtube"}
    assert MetricWindow.objects.filter(station=st).exists() and MetricWindow.todas.filter(station=st, source="youtube").exists()
    assert Topic.objects.filter(station=st, source__isnull=True).exists()
    crises = Quake.objects.filter(station=st)
    assert crises.filter(source="bluesky").exists()          # crise planejada só no Bluesky
    assert not crises.filter(source="youtube").exists()
    assert all(q.status == "encerrado" and q.report for q in crises)
    call_command("popular_demo", limpar=True)
    assert not Post.objects.filter(external_id__startswith="demo:").exists()
    assert not Quake.objects.filter(station=st).exists() and not MetricWindow.todas.filter(station=st).exists()


def test_simular_sem_ritmo_segue_o_volume_real_da_marca(estacao):
    # Marca sem menções reais: antes da crise, a simulação não pode inventar tráfego
    # (num volume baixo, o próprio "normal" abria crise antes da hora e na rede errada).
    call_command("simular", estacao="teste", abalo_em="60s", fonte="youtube", duracao="3s", intervalo="1s", semente=1)
    assert not Post.objects.filter(external_id__startswith="sim:").exists()
    assert not Quake.objects.exists()

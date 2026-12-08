"""Passo 5: separação por fonte (métricas, tópicos, tendências, abalos, alertas e tempo real)."""
import random
from datetime import timedelta

import pytest
from channels.testing import WebsocketCommunicator
from django.core import mail
from django.core.management import call_command
from django.utils import timezone

from alerts.deteccao import avaliar
from alerts.models import Notification, Quake
from alerts.tasks import detectar_abalos
from analysis import tendencias, topicos
from analysis.metricas import inicio_janela, recalcular_janela, recalcular_para_posts
from analysis.models import MetricWindow
from analysis.sismologia import medir
from sismo.asgi import application


def rajada(criar_post, fim, n, fonte, neg=0.85, semente=1):
    rnd = random.Random(semente)
    posts = []
    for _ in range(n):
        rot = "neg" if rnd.random() < neg else "pos"
        posts.append(criar_post("o app travou de novo, pedido perdido" if rot == "neg" else "chegou certinho", rotulo=rot,
                                quando=fim - timedelta(seconds=rnd.randint(5, 600)), fonte=fonte, likes=rnd.randint(0, 50)))
    return posts


# --- Métricas --------------------------------------------------------------------
def test_janela_grava_combinado_e_por_fonte(estacao, criar_post):
    agora = timezone.now()
    for f, r in [("bluesky", "neg"), ("bluesky", "pos"), ("youtube", "neg")]:
        criar_post(rotulo=r, quando=agora, fonte=f)
    ini = inicio_janela(agora)
    recalcular_janela(estacao.id, ini)
    recalcular_janela(estacao.id, ini)  # idempotente
    comb = MetricWindow.objects.get(station=estacao, window_start=ini)  # retrocompatível: .objects = combinado
    assert (comb.source, comb.volume, comb.neg_count) == (None, 3, 2)
    bsky = MetricWindow.todas.get(station=estacao, window_start=ini, source="bluesky")
    yt = MetricWindow.todas.get(station=estacao, window_start=ini, source="youtube")
    assert (bsky.volume, bsky.neg_count, yt.volume, yt.neg_count) == (2, 1, 1, 1)
    assert MetricWindow.todas.filter(station=estacao).count() == 3


def test_janela_sem_posts_de_uma_fonte_nao_cria_linha(estacao, criar_post):
    p = criar_post(rotulo="neg", fonte="bluesky")
    recalcular_para_posts([p])
    assert not MetricWindow.todas.filter(station=estacao, source="youtube").exists()


def test_comando_recalcular_metricas_por_fonte(estacao, criar_post):
    for i in range(4):
        criar_post(rotulo="neg", fonte="youtube" if i % 2 else "bluesky", quando=timezone.now() - timedelta(hours=i))
    assert not MetricWindow.todas.exists()  # posts criados sem agregação
    call_command("recalcular_metricas_por_fonte", "--sem-topicos")
    call_command("recalcular_metricas_por_fonte", "--sem-topicos")
    assert MetricWindow.objects.count() == 4
    assert MetricWindow.todas.filter(source__isnull=False).count() == 4
    assert sum(MetricWindow.todas.filter(source="youtube").values_list("volume", flat=True)) == 2


# --- Tópicos e tendências --------------------------------------------------------
def test_topicos_e_tendencias_por_fonte(estacao, criar_post):
    textos = ["entrega atrasada pedido frio motoboy", "pedido atrasado entrega demorou motoboy",
              "cupom desconto promoção frete", "cupom expirou desconto promoção"]
    for i in range(16):
        criar_post(textos[i % 4], rotulo="neg", fonte="youtube", quando=timezone.now() - timedelta(hours=i))
    criar_post("motoboy sumiu #motoboy", rotulo="neg", fonte="bluesky")
    assert topicos.descobrir(estacao, fonte="youtube")
    assert topicos.descobrir(estacao, fonte="bluesky") == []   # só 1 post no Bluesky
    combinado = topicos.descobrir(estacao)
    assert combinado and all(t.source is None for t in combinado)
    yt = tendencias.calcular(estacao, fonte="youtube")
    bs = tendencias.calcular(estacao, fonte="bluesky")
    assert yt["fonte"] == "youtube" and any(x["termo"] == "cupom" for x in yt["termos"])
    assert not any(x["termo"] == "cupom" for x in bs["termos"])


# --- Abalos por fonte ----------------------------------------------------------------
def test_medicao_por_fonte(estacao, linha_de_base, criar_post):
    rajada(criar_post, linha_de_base, 25, "youtube")
    assert medir(estacao, linha_de_base, "youtube").z > 10
    assert medir(estacao, linha_de_base, "bluesky").z == 0
    assert medir(estacao, linha_de_base).z > 10  # combinado também sente


def test_abalo_por_fonte_e_participacao(estacao, criar_post, django_capture_on_commit_callbacks):
    agora = timezone.now()
    rajada(criar_post, agora, 16, "youtube")
    rajada(criar_post, agora, 4, "bluesky", semente=2)  # abaixo do volume mínimo de alerta (5)
    with django_capture_on_commit_callbacks(execute=True):
        ev, q, _ = avaliar(estacao, agora, fonte="youtube")
        ev_b, q_b, _ = avaliar(estacao, agora, fonte="bluesky")
    assert ev == "novo" and q.source == "youtube"
    assert all(p.source == "youtube" for p in q.epicenter.all())
    assert q.participation == {"bluesky": 0.2, "youtube": 0.8} and q.dominant_source == "youtube"
    assert "detectado apenas no YouTube" in q.report and "Fonte dominante: YouTube (80%" in q.report
    assert ev_b is None and q_b is None


def test_deduplicacao_de_alertas(estacao, linha_de_base, criar_post, django_capture_on_commit_callbacks, settings):
    estacao.alert_recipients = ["equipe@exemplo.com"]
    estacao.save()
    rajada(criar_post, linha_de_base, 30, "youtube")
    with django_capture_on_commit_callbacks(execute=True):
        ev1, combinado, _ = avaliar(estacao, linha_de_base)
        ev2, por_fonte, _ = avaliar(estacao, linha_de_base, fonte="youtube")
    assert (ev1, ev2) == ("novo", "novo")
    assert combinado.source is None and por_fonte.source == "youtube"
    # Um acontecimento, uma notificação e um e-mail (o do combinado, citando a fonte dominante).
    assert Notification.objects.filter(channel="interno", event="novo").count() == 1
    assert not Notification.objects.filter(quake=por_fonte).exists()
    assert len(mail.outbox) == 1 and "Fonte dominante: YouTube" in mail.outbox[0].body


def test_quake_per_source_desligado(estacao, linha_de_base, criar_post, settings, django_capture_on_commit_callbacks):
    rajada(criar_post, timezone.now(), 30, "youtube")
    settings.QUAKE_PER_SOURCE = False
    with django_capture_on_commit_callbacks(execute=True):
        resumo = detectar_abalos()
    assert set(resumo) == {"teste"}
    assert not Quake.objects.filter(source__isnull=False).exists()
    settings.QUAKE_PER_SOURCE = True
    with django_capture_on_commit_callbacks(execute=True):
        resumo = detectar_abalos()
    assert {"teste", "teste:bluesky", "teste:youtube"} <= set(resumo)


# --- API e tempo real (retrocompatibilidade) ------------------------------------------
def test_api_sem_fonte_lista_so_o_combinado(client, estacao):
    agora = timezone.now()
    comb = Quake.objects.create(station=estacao, started_at=agora, magnitude=6, peak_z=9, trigger_metric="volume",
                                participation={"bluesky": 0.3, "youtube": 0.7})
    yt = Quake.objects.create(station=estacao, source="youtube", started_at=agora, magnitude=7, peak_z=12, trigger_metric="volume")
    lista = client.get("/api/abalos/").json()
    assert [a["id"] for a in lista] == [comb.code]
    assert lista[0]["fonte"] == "combinado" and lista[0]["fonteDominante"] == "youtube"
    assert lista[0]["participacao"] == {"bluesky": 0.3, "youtube": 0.7}
    detalhe = client.get(f"/api/abalos/{yt.code}/").json()  # abalo por fonte continua acessível pelo código
    assert detalhe["fonte"] == "youtube"
    hist = client.get("/api/estacoes/teste/historico/").json()
    assert [a["id"] for a in hist["abalos"]] == [comb.code]


@pytest.mark.django_db(transaction=True)
@pytest.mark.asyncio
async def test_ws_metricas_com_por_fonte_e_ativos_deduplicados(estacao):
    from asgiref.sync import sync_to_async

    agora = timezone.now()
    await sync_to_async(Quake.objects.create)(station=estacao, started_at=agora, magnitude=6, peak_z=9, trigger_metric="volume")
    await sync_to_async(Quake.objects.create)(station=estacao, source="youtube", started_at=agora, magnitude=7, peak_z=12, trigger_metric="volume")
    com = WebsocketCommunicator(application, "/ws/estacao/teste/")
    assert (await com.connect())[0]
    msgs = [await com.receive_json_from(timeout=5) for _ in range(3)]
    tick = msgs[2]
    assert tick["tipo"] == "metricas.tick"
    antigos = {"t", "volume", "porMinuto", "taxaNeg", "z", "zVolume", "zNegativos", "magnitude", "baseVolume", "baseTaxaNeg", "janelaMin", "composicao"}
    assert antigos <= set(tick["dados"])  # nenhum campo antigo removido
    assert set(tick["dados"]["por_fonte"]) == {"bluesky", "youtube"}
    await com.disconnect()
    com = WebsocketCommunicator(application, "/ws/alertas/")
    assert (await com.connect())[0]
    await com.receive_json_from(timeout=5)
    ativos = (await com.receive_json_from(timeout=5))["dados"]
    assert ativos["total"] == 1  # combinado + por fonte da mesma estação = um acontecimento
    await com.disconnect()


def test_api_historico_e_abalos_com_parametro_fonte(client, estacao, criar_post):
    from analysis.metricas import recalcular_para_posts
    posts = [criar_post(rotulo="neg", fonte="youtube"), criar_post(rotulo="pos", fonte="youtube"), criar_post(rotulo="neg", fonte="bluesky")]
    recalcular_para_posts(posts)
    agora = timezone.now()
    yt = Quake.objects.create(station=estacao, source="youtube", started_at=agora, magnitude=7, peak_z=12, trigger_metric="volume")
    comb = Quake.objects.create(station=estacao, started_at=agora, magnitude=6, peak_z=9, trigger_metric="volume")
    soma = lambda h: sum(x["vol"] for x in h["horas"])  # noqa: E731
    h_comb = client.get("/api/estacoes/teste/historico/").json()
    h_yt = client.get("/api/estacoes/teste/historico/?fonte=youtube").json()
    h_bs = client.get("/api/estacoes/teste/historico/?fonte=bluesky").json()
    assert (soma(h_comb), soma(h_yt), soma(h_bs)) == (3, 2, 1)
    assert (h_comb["fonte"], h_yt["fonte"]) == ("combinado", "youtube")
    assert [a["id"] for a in h_yt["abalos"]] == [yt.code] and h_bs["abalos"] == []
    assert [a["id"] for a in h_comb["abalos"]] == [comb.code]
    assert h_yt["composicao"]["volume"] == 2
    assert [a["id"] for a in client.get("/api/abalos/?fonte=youtube").json()] == [yt.code]
    assert client.get("/api/abalos/?fonte=bluesky").json() == []
    assert [a["id"] for a in client.get("/api/abalos/").json()] == [comb.code]
    assert client.get("/api/abalos/?fonte=combinado").json()[0]["id"] == comb.code
    assert client.get("/api/abalos/?fonte=twitter").status_code == 400


@pytest.mark.django_db(transaction=True)
@pytest.mark.asyncio
async def test_jetstream_sobrevive_a_erro_inesperado(monkeypatch):
    # Um erro fora da lista de erros de rede (ex.: handshake inválido) não pode encerrar a coleta.
    from sources.bluesky import jetstream

    tentativas = []

    def conectar_falho(*a, **k):
        tentativas.append(1)
        raise ValueError("handshake inesperado")

    async def sem_espera(_):
        return None

    monkeypatch.setattr(jetstream.websockets, "connect", conectar_falho)
    monkeypatch.setattr(jetstream.asyncio, "sleep", sem_espera)
    consumidor = jetstream.ConsumidorJetstream(url="wss://exemplo.invalido/subscribe", duracao=0.3)
    stats = await consumidor.rodar()
    assert len(tentativas) > 1 and stats["reconexoes"] == len(tentativas)

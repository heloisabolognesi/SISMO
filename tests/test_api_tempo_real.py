"""Regressão da etapa 7: rotas do front, API usada pelo front e consumers WebSocket."""
import pytest
from channels.testing import WebsocketCommunicator
from django.contrib.auth import get_user_model
from django.utils import timezone

from alerts.models import Quake
from sismo.asgi import application

ROTAS = ["/", "/estacoes/", "/topicos/", "/abalos/", "/abalos/AB-01-000000-0001/", "/comparativo/", "/laudo/teste/"]


@pytest.mark.parametrize("rota", ROTAS)
def test_paginas_respondem(client, estacao, rota):
    assert client.get(rota).status_code == 200


def test_laudo_sem_estacao_redireciona(client, db):
    assert client.get("/laudo/").status_code == 302


def test_api_estacoes_e_historico(client, estacao, criar_post):
    criar_post("teste ruim", rotulo="neg")
    r = client.get("/api/estacoes/")
    assert r.status_code == 200 and r.json()[0]["slug"] == "teste"
    assert set(r.json()[0]) >= {"slug", "nome", "codigo", "termos", "hashtags", "handles", "canais", "videos",
                                "idiomas", "ativa", "sensibilidade", "cooldown"}
    h = client.get("/api/estacoes/teste/historico/").json()
    assert set(h) >= {"estacao", "horas", "dias", "abalos", "placas", "hashtags", "composicao", "negEsperado"}
    assert len(h["horas"]) == 720 and len(h["dias"]) == 30
    rec = client.get("/api/estacoes/teste/recentes/").json()
    assert rec[0]["sentimento"]["rotulo"] == "neg" and len(rec[0]["autor"]) == 4


def test_api_estacoes_escrita_exige_login(client, estacao):
    corpo = {"nome": "Nova", "codigo": "7", "termos": ["nova"]}
    assert client.post("/api/estacoes/", corpo, content_type="application/json").status_code == 403
    admin = get_user_model().objects.create_superuser("adm", "adm@x.com", "senha-forte-123")
    client.force_login(admin)
    r = client.post("/api/estacoes/", corpo, content_type="application/json")
    assert r.status_code == 201 and r.json()["slug"] == "nova" and r.json()["codigo"] == "07"
    assert client.patch("/api/estacoes/nova/", {"sensibilidade": 3.1}, content_type="application/json").json()["sensibilidade"] == 3.1


def test_api_abalos_status_e_boletim(client, estacao):
    q = Quake.objects.create(station=estacao, started_at=timezone.now(), magnitude=5.4, peak_z=6.9,
                             trigger_metric="neg_rate", status="ativo", last_anomalous_at=timezone.now())
    lista = client.get("/api/abalos/").json()
    assert lista[0]["id"] == q.code and lista[0]["metrica"] == "taxa de negativos"
    d = client.get(f"/api/abalos/{q.code}/").json()
    assert set(d) >= {"curva", "epicentro", "topicos", "laudo", "replicas"}
    assert client.get("/api/abalos/AB-98-000000-9999/").status_code == 404
    s = client.get("/api/status/").json()
    assert set(s) == {"agora", "bluesky", "youtube"}


@pytest.mark.django_db(transaction=True)
@pytest.mark.asyncio
async def test_ws_estacao_e_alertas(estacao):
    com = WebsocketCommunicator(application, "/ws/estacao/teste/")
    assert (await com.connect())[0]
    tipos = [(await com.receive_json_from(timeout=5))["tipo"] for _ in range(3)]
    assert tipos == ["conexao", "recentes", "metricas.tick"]
    await com.disconnect()

    com = WebsocketCommunicator(application, "/ws/alertas/")
    assert (await com.connect())[0]
    assert (await com.receive_json_from(timeout=5))["tipo"] == "conexao"
    assert (await com.receive_json_from(timeout=5))["dados"]["total"] == 0
    await com.disconnect()

    com = WebsocketCommunicator(application, "/ws/estacao/nao-existe/")
    conectou, codigo = await com.connect()
    assert not conectou and codigo == 4404


def test_catalogo_de_componentes_so_em_debug(client, settings, db):
    settings.DEBUG = True
    r = client.get("/_componentes/")
    assert r.status_code == 200 and b"Cat\xc3\xa1logo de componentes" in r.content
    settings.DEBUG = False
    assert client.get("/_componentes/").status_code == 404


@pytest.mark.asyncio
async def test_ws_nao_cria_laco_depois_de_desconectar():
    # Aba fechada enquanto o connect ainda esperava o banco: nenhum laço pode sobrar rodando.
    from realtime.consumers import ConsumerBase

    consumer = ConsumerBase()
    consumer.channel_layer = None
    await consumer.disconnect(1000)

    async def nunca():
        raise AssertionError("o laço não deveria rodar")

    consumer.iniciar_laco(0, nunca)
    assert getattr(consumer, "tarefas", []) == []

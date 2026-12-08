"""Etapa 8: endpoints de consulta da API, parâmetro `fonte`, filtros, paginação, token e documentação."""
from datetime import timedelta

import pytest
from django.contrib.auth import get_user_model
from django.utils import timezone

from alerts.models import Quake
from analysis.metricas import recalcular_para_posts
from core.models import Station


@pytest.fixture
def dados(estacao, criar_post):
    agora = timezone.now()
    posts = [
        criar_post("o teste atrasou o pedido", rotulo="neg", fonte="bluesky", quando=agora - timedelta(minutes=5)),
        criar_post("o teste foi ótimo", rotulo="pos", fonte="bluesky", quando=agora - timedelta(minutes=6)),
        criar_post("comentário do teste no vídeo", rotulo="neg", fonte="youtube", quando=agora - timedelta(minutes=7)),
    ]
    recalcular_para_posts(posts)
    return posts


# --- Posts ------------------------------------------------------------------------
def test_posts_paginados_e_filtrados(client, dados):
    r = client.get("/api/posts/").json()
    assert r["count"] == 3 and len(r["results"]) == 3 and "next" in r
    p = r["results"][0]
    assert set(p) >= {"id", "estacao", "fonte", "texto", "autor", "publicado_em", "sentimento"}
    assert len(p["autor"]) == 4  # LGPD
    assert client.get("/api/posts/?fonte=youtube").json()["count"] == 1
    assert client.get("/api/posts/?sentimento=neg").json()["count"] == 2
    assert client.get("/api/posts/?fonte=bluesky&sentimento=neg").json()["count"] == 1
    assert client.get("/api/posts/?busca=ótimo").json()["count"] == 1
    assert client.get("/api/posts/?estacao=teste").json()["count"] == 3
    assert client.get("/api/posts/?estacao=outra").json()["count"] == 0
    assert client.get(f"/api/posts/{dados[0].id}/").json()["texto"] == "o teste atrasou o pedido"


def test_posts_sao_somente_leitura(client, dados):
    assert client.post("/api/posts/", {"texto": "x"}).status_code in (403, 405)


# --- Métricas ---------------------------------------------------------------------
def test_metricas_combinado_e_por_fonte(client, dados):
    soma = lambda r: sum(j["volume"] for j in r["janelas"])  # noqa: E731
    comb = client.get("/api/metricas/?estacao=teste").json()
    assert comb["fonte"] == "combinado" and soma(comb) == 3
    assert soma(client.get("/api/metricas/?estacao=teste&fonte=bluesky").json()) == 2
    assert soma(client.get("/api/metricas/?estacao=teste&fonte=youtube").json()) == 1
    dia = client.get("/api/metricas/?estacao=teste&passo=1440").json()
    assert dia["passo_min"] == 1440 and soma(dia) == 3


def test_metricas_validacao(client, dados):
    assert client.get("/api/metricas/").status_code == 400
    assert client.get("/api/metricas/?estacao=naoexiste").status_code == 400
    assert client.get("/api/metricas/?estacao=teste&passo=7").status_code == 400
    assert client.get("/api/metricas/?estacao=teste&fonte=tiktok").status_code == 400


# --- Tópicos e tendências ---------------------------------------------------------
def test_topicos_e_tendencias(client, estacao, criar_post):
    from analysis import topicos as mod

    textos = ["entrega atrasada pedido frio motoboy", "pedido atrasado entrega demorou motoboy",
              "cupom desconto promoção frete", "cupom expirou desconto promoção"]
    for i in range(16):
        criar_post(textos[i % 4], rotulo="neg", fonte="youtube", quando=timezone.now() - timedelta(hours=i))
    mod.descobrir(estacao)
    mod.descobrir(estacao, fonte="youtube")
    comb = client.get("/api/topicos/?estacao=teste").json()
    yt = client.get("/api/topicos/?estacao=teste&fonte=youtube").json()
    assert comb and all(t["fonte"] == "combinado" for t in comb)
    assert yt and all(t["fonte"] == "youtube" for t in yt)
    assert client.get("/api/topicos/?estacao=teste&fonte=bluesky").json() == []
    tend = client.get("/api/tendencias/?estacao=teste&fonte=youtube").json()
    assert tend["fonte"] == "youtube" and any(x["termo"] == "cupom" for x in tend["termos"])
    assert client.get("/api/tendencias/?estacao=teste&fonte=bluesky").json()["termos"] == []


# --- Comparativo -------------------------------------------------------------------
def test_comparativo(client, dados):
    Station.objects.create(name="Outra", slug="outra", code="09", terms=["outra"])
    Quake.objects.create(station=Station.objects.get(slug="teste"), started_at=timezone.now(), magnitude=6, peak_z=9, trigger_metric="volume")
    r = client.get("/api/comparativo/?estacoes=teste,outra").json()
    linhas = {l["estacao"]: l for l in r["estacoes"]}
    assert linhas["teste"]["mencoes"] == 3 and linhas["teste"]["participacao"] == 1.0 and linhas["teste"]["abalos"] == 1
    assert linhas["outra"]["mencoes"] == 0
    yt = {l["estacao"]: l for l in client.get("/api/comparativo/?estacoes=teste,outra&fonte=youtube").json()["estacoes"]}
    assert yt["teste"]["mencoes"] == 1 and yt["teste"]["abalos"] == 0
    assert client.get("/api/comparativo/?estacoes=teste").status_code == 400
    assert client.get("/api/comparativo/?estacoes=teste,naoexiste").status_code == 400


# --- Autenticação por token e documentação ----------------------------------------
def test_token_permite_escrita(client, estacao):
    get_user_model().objects.create_user("api", password="senha-forte-123")
    token = client.post("/api/token/", {"username": "api", "password": "senha-forte-123"}).json()["token"]
    r = client.patch("/api/estacoes/teste/", {"sensibilidade": 3.0}, content_type="application/json",
                     HTTP_AUTHORIZATION=f"Token {token}")
    assert r.status_code == 200 and r.json()["sensibilidade"] == 3.0
    sem = client.patch("/api/estacoes/teste/", {"sensibilidade": 3.1}, content_type="application/json")
    assert sem.status_code in (401, 403)


def test_documentacao_openapi(client, db):
    schema = client.get("/api/schema/?format=json").json()
    caminhos = set(schema["paths"])
    for c in ["/api/posts/", "/api/metricas/", "/api/topicos/", "/api/tendencias/", "/api/abalos/", "/api/comparativo/", "/api/estacoes/"]:
        assert c in caminhos
    params = {p["name"] for p in schema["paths"]["/api/metricas/"]["get"]["parameters"]}
    assert {"estacao", "fonte"} <= params
    assert "fonte" in schema["info"]["description"]
    assert client.get("/api/docs/").status_code == 200
    assert client.get("/api/redoc/").status_code == 200

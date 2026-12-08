"""Regressão das etapas 3 e 4: modelos, LGPD, deduplicação, casamento de termos e cota."""
import pytest
from django.db import IntegrityError, transaction
from django.utils import timezone

from core.models import Station
from core.textos import hash_autor, normalizar
from sources.casamento import Casador
from sources.cota import dia_da_cota
from sources.models import Post, QuotaUsage
from sources.pipeline import PostColetado, registrar
from sources.youtube.cota import CotaEsgotada, marcar_esgotada_pela_api, reservar, situacao


def test_normalizacao_e_termos_da_estacao(db):
    st = Station.objects.create(name="Pão Dourado", slug="pd", code="04", terms=["Pão Dourado", "paodourado"],
                                hashtags=["#PaoDourado"], bluesky_handles=["paodourado.bsky.social"])
    assert normalizar("  Ação   ÚNICA ") == "acao unica"
    assert st.matching_terms() == ["pao dourado", "paodourado", "paodourado.bsky.social"]
    assert "dourado" in st.brand_stopwords()


def test_hash_do_autor_lgpd():
    h = hash_autor("Fulano.bsky.social")
    assert len(h) == 64
    assert h == hash_autor(" fulano.bsky.social ")  # estável
    assert "fulano" not in h


def test_deduplicacao_por_estacao_fonte_e_id(estacao, criar_post, db):
    p = criar_post("primeiro")
    with pytest.raises(IntegrityError), transaction.atomic():
        Post.objects.create(station=estacao, source=p.source, external_id=p.external_id, text="dup",
                            author_hash="x" * 64, created_at=timezone.now())
    outra = Station.objects.create(name="Outra", slug="outra", code="09", terms=["outra"])
    Post.objects.create(station=outra, source=p.source, external_id=p.external_id, text="mesmo post, outra marca",
                        author_hash="x" * 64, created_at=timezone.now())  # aceito


def test_registrar_nao_duplica(estacao, db):
    c = PostColetado(source="bluesky", external_id="at://x/1", text="o teste chegou", author_id="did:plc:x",
                     created_at=timezone.now())
    assert len(registrar(c, [estacao.id], analisar=False)) == 1
    assert len(registrar(c, [estacao.id], analisar=False)) == 0
    assert Post.objects.get().author_hash == hash_autor("did:plc:x")


@pytest.mark.parametrize("texto,idiomas,esperado", [
    ("O iFood atrasou meu pedido de novo", ["pt"], ["ifood"]),
    ("#ifood cancelou kkkk", ["pt"], ["ifood"]),
    ("sou ifoodie de carteirinha", ["pt"], []),
    ("I FOOD  é bom", [], ["ifood"]),
    ("pix do NUBANK caiu e o Sedex não chegou", ["pt-BR"], ["correios", "nubank"]),
    ("comprei na pao   dourado", ["pt"], ["pao-dourado"]),
    ("ifood is great", ["en"], []),
])
def test_casamento_de_termos(db, texto, idiomas, esperado):
    for slug, nome, termos in [("ifood", "iFood", ["ifood", "i food"]), ("nubank", "Nubank", ["nubank"]),
                               ("correios", "Correios", ["correios", "sedex"]), ("pao-dourado", "Pão Dourado", ["pão dourado"])]:
        Station.objects.create(name=nome, slug=slug, code="0", terms=termos, languages=["pt"])
    c = Casador()
    c.carregar()
    ids = {s.id: s.slug for s in Station.objects.all()}
    assert sorted(ids[i] for i in c.casar(texto, idiomas)) == sorted(esperado)


def test_cota_do_youtube_bloqueia_em_90_porcento(db, settings):
    settings.YOUTUBE_DAILY_QUOTA = 10000
    settings.YOUTUBE_QUOTA_STOP_RATIO = 0.9
    QuotaUsage.objects.create(endpoint="search.list", units=8950, date=dia_da_cota(timezone.now()))
    with pytest.raises(CotaEsgotada):
        reservar("search.list")  # 100 un. passaria de 9000
    for _ in range(50):
        reservar("commentThreads.list")
    assert situacao()["usado"] == 9000 and situacao()["bloqueada"]
    with pytest.raises(CotaEsgotada):
        reservar("commentThreads.list")


def test_quota_exceeded_da_api_bloqueia_o_dia(db):
    assert not situacao()["bloqueada"]
    marcar_esgotada_pela_api()
    assert situacao()["bloqueada"]

"""Regressão da etapa 5: pré-processamento, sentimento (léxico), métricas, tópicos e tendências."""
from datetime import timedelta

from django.utils import timezone

from analysis import tendencias, topicos
from analysis.metricas import inicio_janela, recalcular_janela
from analysis.models import MetricWindow, Sentiment
from analysis.preprocessamento import preprocessar
from analysis.sentimento import classificar_lote
from analysis.tasks import analisar


def test_preprocessamento():
    p = preprocessar("VC viu?? o @fulano.bsky.social disse q o #iFood atrasou MUITOOOO 😡😡 https://x.com/a kkkkk", "", {"ifood"})
    assert p.idioma == "pt"
    assert p.hashtags == ["ifood"]
    assert p.sinais_emoji == {"pos": 0, "neg": 2}
    assert "atrasou" in p.tokens and "muito" not in p.tokens  # "muito" é stopword
    assert "ifood" not in p.tokens  # nome da marca removido
    assert "url" in p.limpo and "fulano" not in p.limpo
    assert preprocessar("this is the worst delivery app I have ever used").idioma == "en"


def test_sentimento_lexico_pt_e_en():
    casos = [("péssimo atendimento, nunca mais peço nada", "neg"), ("amei, excelente e rápido", "pos"),
             ("the app keeps crashing, terrible", "neg")]
    res = classificar_lote([preprocessar(t) for t, _ in casos])
    assert [r.label for r in res] == [e for _, e in casos]
    assert all(-1 <= r.score <= 1 for r in res)


def test_analisar_grava_sentimento_e_janela(estacao, criar_post):
    p = criar_post("o teste chegou atrasado e frio, péssimo")
    assert analisar([p], publicar_eventos=False) == 1
    assert Sentiment.objects.get(post=p).label == "neg"
    w = MetricWindow.objects.get(station=estacao, window_start=inicio_janela(p.created_at))
    assert (w.volume, w.neg_count) == (1, 1)


def test_recalcular_janela_e_idempotente(estacao, criar_post):
    agora = timezone.now()
    for r in ["neg", "neg", "pos"]:
        criar_post(rotulo=r, quando=agora)
    ini = inicio_janela(agora)
    recalcular_janela(estacao.id, ini)
    recalcular_janela(estacao.id, ini)
    w = MetricWindow.objects.get(station=estacao, window_start=ini)
    assert (w.volume, w.neg_count, w.pos_count) == (3, 2, 1)
    assert abs(w.neg_rate - 2 / 3) < 1e-9


def test_topicos_tf_idf_nmf(estacao, criar_post):
    textos = ["entrega atrasada pedido frio motoboy", "pedido atrasado entrega demorou motoboy sumiu",
              "cupom desconto promoção frete grátis", "cupom expirou desconto promoção falsa"]
    for i in range(16):
        criar_post(textos[i % 4] + f" número{i % 3}", rotulo="neg" if i % 2 else "pos", quando=timezone.now() - timedelta(hours=i))
    criados = topicos.descobrir(estacao)
    assert 2 <= len(criados) <= 8
    assert sum(t.volume for t in criados) <= 16
    rotulos = " ".join(t.label for t in criados)
    assert "cupom" in rotulos or "entrega" in rotulos or "pedido" in rotulos


def test_tendencias_suavizadas(estacao, criar_post):
    for _ in range(4):
        criar_post("motoboy sumiu com o pedido #motoboy")
    r = tendencias.calcular(estacao)
    termo = next(x for x in r["termos"] if x["termo"] == "motoboy")
    assert termo["atual"] == 4 and termo["crescimento"] == (4 + 5) / 5 - 1 and termo["emergente"] is False
    assert r["hashtags"][0]["termo"] == "motoboy"

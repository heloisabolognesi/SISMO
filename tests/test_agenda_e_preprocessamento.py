"""Regressão: agendador local sem worker do Celery e pré-processamento sem os dados do nltk."""
from unittest import mock

import pytest
from celery import current_app
from django.conf import settings
from django.core.management import call_command

from analysis import preprocessamento


def test_toda_tarefa_da_agenda_esta_registrada():
    # Sem worker, autodiscover_tasks() não importa os tasks.py; o agenda_local força a importação.
    current_app.loader.import_default_modules()
    faltando = [cfg["task"] for cfg in settings.CELERY_BEAT_SCHEDULE.values() if cfg["task"] not in current_app.tasks]
    assert faltando == []


def test_agenda_local_reporta_falha_da_tarefa(db, capsys):
    def falha():
        raise RuntimeError("quebrou")

    tarefa = current_app.task(name="tests.falha")(falha)
    agenda = {"falha": {"task": tarefa.name, "schedule": 60}}
    with mock.patch.object(settings, "CELERY_BEAT_SCHEDULE", agenda):
        call_command("agenda_local", "--uma-vez")
    saida = capsys.readouterr()
    assert "erro falha" in saida.err and "quebrou" in saida.err
    assert "ok   falha" not in saida.out


def test_stopwords_sem_dados_do_nltk_nao_quebra():
    preprocessamento._stopwords.cache_clear()
    try:
        with mock.patch("nltk.corpus.stopwords.words", side_effect=LookupError("sem dados")), \
             mock.patch("nltk.download", return_value=False):
            sw = preprocessamento._stopwords()
        assert {"pt", "en", "es"} <= set(sw)
        assert "que" in sw["pt"]
        assert preprocessamento.detectar_idioma(["eu", "acho", "que", "o", "pedido", "não", "chegou"]) == "pt"
    finally:
        preprocessamento._stopwords.cache_clear()


@pytest.mark.parametrize("texto", ["o pedido chegou frio de novo", "péssimo atendimento kkkk"])
def test_preprocessar_funciona(texto):
    assert preprocessamento.preprocessar(texto, "pt", ("teste",)).tokens


def test_migrar_para_postgres_exige_database_url(db):
    from django.core.management.base import CommandError
    with pytest.raises(CommandError, match="DATABASE_URL"):
        call_command("migrar_para_postgres")


def test_sentimento_poucos_textos_vai_texto_a_texto(settings, monkeypatch):
    # predict(lista) do pysentimiento custa ~4,5 s fixos (Dataset + Trainer); poucos textos vão um a um.
    from types import SimpleNamespace

    from analysis import sentimento

    chamadas = []

    class Modelo:
        def predict(self, x):
            chamadas.append(type(x).__name__)
            saida = SimpleNamespace(output="NEG", probas={"POS": 0.1, "NEU": 0.2, "NEG": 0.7})
            return [saida] * len(x) if isinstance(x, list) else saida

    settings.SENTIMENT_BACKEND = "pysentimiento"
    monkeypatch.setattr(sentimento, "analisador_pt", lambda: Modelo())
    preps = [preprocessamento.preprocessar("o pedido não chegou", "pt", ("teste",)) for _ in range(3)]
    resultados = sentimento.classificar_lote(preps)
    assert chamadas == ["str", "str", "str"]
    assert [r.label for r in resultados] == ["neg", "neg", "neg"]

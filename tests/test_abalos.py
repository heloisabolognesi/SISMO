"""Regressão da etapa 6: magnitude, z-score e ciclo de vida do abalo (cenário validado na etapa 6)."""
import random
from datetime import timedelta

import pytest
from django.core import mail

from alerts.deteccao import avaliar
from alerts.models import Notification, Quake
from analysis.sismologia import magnitude, medir


@pytest.mark.parametrize("z,m", [(0, 0.0), (-3, 0.0), (1, 1.8), (2.5, 3.26), (6, 5.06), (12, 6.67), (45, 9.95), (500, 10.0)])
def test_formula_da_magnitude(z, m):
    assert magnitude(z) == pytest.approx(m, abs=0.01)


def rajada(criar_post, fim, n, neg=0.8, semente=1):
    rnd = random.Random(semente)
    for _ in range(n):
        rot = "neg" if rnd.random() < neg else "pos"
        criar_post("o app travou de novo, pedido perdido" if rot == "neg" else "chegou certinho", rotulo=rot,
                   quando=fim - timedelta(seconds=rnd.randint(5, 880)), likes=rnd.randint(0, 80))


def test_linha_de_base_e_normal_sem_abalo(estacao, linha_de_base):
    leitura = medir(estacao, linha_de_base - timedelta(hours=3))
    assert leitura.tipo_base == "mesmo horário" and leitura.amostras == 21
    assert leitura.z == 0
    ev, q, _ = avaliar(estacao, linha_de_base - timedelta(hours=3))
    assert ev is None and not Quake.objects.exists()


def test_ciclo_de_vida_completo(estacao, linha_de_base, criar_post, django_capture_on_commit_callbacks, settings):
    estacao.alert_recipients = ["equipe@exemplo.com"]
    estacao.save()
    T0 = linha_de_base

    def rodar(t):
        with django_capture_on_commit_callbacks(execute=True):
            return avaliar(estacao, t)

    rajada(criar_post, T0, 30, semente=1)
    ev, q, lt = rodar(T0)
    assert ev == "novo" and q.status == "ativo" and q.magnitude > 6
    assert q.epicenter.count() == 10 and all(p.sentiment.label == "neg" for p in q.epicenter.all())
    assert "Abalo de magnitude" in q.report
    assert Notification.objects.filter(quake=q, channel="interno", event="novo").exists()
    assert len(mail.outbox) == 1 and "Abalo registrado" in mail.outbox[0].subject

    rajada(criar_post, T0 + timedelta(minutes=5), 20, neg=0.95, semente=2)
    assert rodar(T0 + timedelta(minutes=5))[0] == "intensificou"

    ev, q, _ = rodar(T0 + timedelta(minutes=25))
    assert ev == "monitorando" and q.status == "monitorando"

    rajada(criar_post, T0 + timedelta(minutes=70), 18, semente=3)
    ev, q, _ = rodar(T0 + timedelta(minutes=70))
    assert ev == "replica" and q.replicas.count() == 1 and q.status == "ativo"
    assert len(mail.outbox) == 2 and "Réplica" in mail.outbox[1].subject

    rodar(T0 + timedelta(minutes=90))
    ev, q, _ = rodar(T0 + timedelta(minutes=135))
    assert ev == "encerrado" and q.ended_at is not None

    rajada(criar_post, T0 + timedelta(minutes=160), 30, semente=4)
    ev, _, lt = rodar(T0 + timedelta(minutes=160))
    assert ev is None and lt.z > estacao.alert_z_threshold  # anomalia barrada pelo cooldown
    assert Quake.objects.count() == 1


def test_indice_do_grafico_coincide_com_o_detector(estacao, linha_de_base, criar_post, client):
    """horas[].indice (API) usa a mesma regra do detector: mesma magnitude na mesma janela."""
    from analysis.metricas import inicio_janela, recalcular_janela

    ini = inicio_janela(linha_de_base)
    t = ini + timedelta(minutes=14)
    if t > linha_de_base:  # janela corrente ainda não fechou: usa a anterior
        ini -= timedelta(minutes=15)
        t = ini + timedelta(minutes=14)
    rnd = random.Random(5)
    for _ in range(25):
        criar_post("o app travou de novo", rotulo="neg", quando=ini + timedelta(seconds=rnd.randint(1, 800)))
    recalcular_janela(estacao.id, ini)
    detector = medir(estacao, t).magnitude
    horas = client.get("/api/estacoes/teste/historico/").json()["horas"]
    assert detector > 5
    assert max(h["indice"] for h in horas[-3:]) == pytest.approx(detector, abs=0.35)
    assert all("eng" in h for h in horas)

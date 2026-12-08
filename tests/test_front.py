"""Etapa 10: telas do novo front respondem e trazem a estrutura acessível básica."""
import pytest
from django.urls import reverse


@pytest.mark.parametrize("nome,kwargs", [
    ("sala", {}), ("estacoes", {}), ("topicos", {}), ("abalos", {}), ("comparativo", {}),
    ("laudo", {"estacao": "teste"}),  # o catálogo (_componentes) só existe com DEBUG
])
def test_telas_respondem_com_marcos_acessiveis(client, estacao, nome, kwargs):
    r = client.get(reverse(f"dashboard:{nome}", kwargs=kwargs))
    assert r.status_code == 200
    html = r.content.decode()
    assert '<html lang="pt-BR">' in html
    assert 'name="viewport"' in html
    assert 'href="#conteudo"' in html          # link "Pular para o conteúdo"
    assert '<main class="conteudo" id="conteudo"' in html
    assert '<header class="topo">' in html      # barra de filtros dentro de um marco
    assert 'aria-label="Navegação principal"' in html


def test_laudo_sem_marca_redireciona(client, estacao):
    r = client.get(reverse("dashboard:laudo_indice"))
    assert r.status_code == 302 and r["Location"].startswith("/laudo/")


def test_front_legado_fora_das_rotas(client, db):
    assert client.get("/legado/").status_code == 404

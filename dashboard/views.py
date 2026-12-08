"""
Views das telas do SISMO.

As telas são "cascas": o conteúdo é montado no navegador pela camada de dados
em static/js/dados/fonte.js (API REST + WebSocket, ou simulador de reserva).

Transição de front (branch etapa8-front-fontes): todas as telas usam o novo
front (templates/app/). O front anterior ficou em templates/legacy/ e
static/legacy/, fora das rotas, como referência.
"""
from django.conf import settings
from django.http import Http404
from django.shortcuts import redirect, render
from django.urls import reverse

SECOES = [
    ("sala", "Sala do Sismógrafo", "dashboard:sala"),
    ("estacoes", "Estações", "dashboard:estacoes"),
    ("topicos", "Placas", "dashboard:topicos"),
    ("abalos", "Abalos", "dashboard:abalos"),
    ("comparativo", "Comparativo", "dashboard:comparativo"),
    ("laudo", "Laudo", "dashboard:laudo_indice"),
]


# Navegação do novo front (rótulos profissionais; as rotas são as mesmas de hoje).
SECOES_APP = [
    ("sala", "Visão geral", "dashboard:sala", "visao"),
    ("estacoes", "Marcas", "dashboard:estacoes", "marcas"),
    ("topicos", "Tópicos", "dashboard:topicos", "topicos"),
    ("abalos", "Crises", "dashboard:abalos", "crises"),
    ("comparativo", "Comparativo", "dashboard:comparativo", "comparativo"),
    ("laudo", "Relatórios", "dashboard:laudo_indice", "relatorios"),
]


def _ctx(secao, **extra):
    return {
        "secoes_app": [(k, rotulo, reverse(nome), icone) for k, rotulo, nome, icone in SECOES_APP],
        "secao": secao,
        "fonte_dados": settings.SISMO_FONTE_DADOS,
        "secoes": [(k, rotulo, reverse(nome)) for k, rotulo, nome in SECOES],
        **extra,
    }


def sala(request):
    return render(request, "app/visao.html", _ctx("sala"))


def estacoes(request):
    return render(request, "app/marcas.html", _ctx("estacoes"))


def topicos(request):
    return render(request, "app/topicos.html", _ctx("topicos"))


def abalos(request):
    return render(request, "app/crises.html", _ctx("abalos"))


def abalo_detalhe(request, abalo_id):
    return render(request, "app/crise_detalhe.html", _ctx("abalos", abalo_id=abalo_id))


def comparativo(request):
    return render(request, "app/comparativo.html", _ctx("comparativo"))


def laudo_indice(request):
    from core.models import Station

    primeira = Station.objects.order_by("code").values_list("slug", flat=True).first()
    return redirect("dashboard:laudo", estacao=primeira or "ifood")


def laudo(request, estacao):
    return render(request, "app/relatorio.html", _ctx("laudo", estacao=estacao))


def componentes(request):
    """Catálogo dos componentes do novo front. Existe só com DEBUG=True."""
    if not settings.DEBUG:
        raise Http404
    return render(request, "app/componentes.html", _ctx("componentes"))

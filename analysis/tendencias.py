"""
Tendências: crescimento de hashtags e termos na janela atual (24 h) em
relação à média diária dos 7 dias anteriores.

crescimento = (atual + α) ÷ (média_7d + α) − 1, com α = 5 (suavização de
Laplace: um termo que sai de 0 para 2 menções não vira "+∞%").
Emergente: atual ≥ 3 e crescimento ≥ 100% (pelo menos dobrou).
"""
from collections import Counter
from datetime import timedelta

from django.utils import timezone

from core.models import Station
from sources.models import Post

from .preprocessamento import preprocessar

ALFA = 5
MIN_ATUAL = 3
MIN_LISTAR = 2  # termos com 1 menção não entram no ranking
LIMIAR_EMERGENTE = 1.0


def _contar(posts, marca):
    termos, tags = Counter(), Counter()
    for texto, idioma in posts:
        prep = preprocessar(texto, idioma, marca)
        termos.update(set(prep.tokens))  # conta documentos, não repetições
        tags.update(set(prep.hashtags))
    return termos, tags


def calcular(station: Station, agora=None, limite=20, fonte=None):
    agora = agora or timezone.now()
    marca = station.brand_stopwords()
    atual_ini = agora - timedelta(hours=24)
    base_ini = atual_ini - timedelta(days=7)
    qs = Post.objects.filter(station=station)
    if fonte:  # None = todas as redes (comportamento original)
        qs = qs.filter(source=fonte)
    atuais = qs.filter(created_at__gte=atual_ini, created_at__lte=agora).values_list("text", "language")
    base = qs.filter(created_at__gte=base_ini, created_at__lt=atual_ini).values_list("text", "language")
    t_atual, h_atual = _contar(atuais, marca)
    t_base, h_base = _contar(base, marca)

    def ranking(atual: Counter, historico: Counter):
        linhas = []
        for item, n in atual.items():
            if n < MIN_LISTAR:
                continue
            media = historico.get(item, 0) / 7
            cresc = (n + ALFA) / (media + ALFA) - 1
            linhas.append({"termo": item, "atual": n, "media_7d": round(media, 2), "crescimento": round(cresc, 4),
                           "emergente": n >= MIN_ATUAL and cresc >= LIMIAR_EMERGENTE})
        return sorted(linhas, key=lambda x: (x["crescimento"], x["atual"]), reverse=True)[:limite]

    return {
        "estacao": station.slug, "fonte": fonte, "janela_atual": [atual_ini, agora], "base": [base_ini, atual_ini],
        "termos": ranking(t_atual, t_base), "hashtags": ranking(h_atual, h_base),
    }

"""
Descoberta de tópicos ("placas") com TF-IDF + NMF (scikit-learn).

Para cada estação, a cada hora:
1. Pega os posts das últimas 24 h e os tokens do pré-processamento (sem
   stopwords e sem o nome da própria marca, que apareceria em todos).
2. TF-IDF com unigramas e bigramas; NMF com k tópicos, k ≈ √(n/2) entre 2 e 8.
3. Cada tópico é nomeado pelos 3 termos de maior peso: "entrega · atraso · pedido".
4. Cada post vai para o tópico de maior peso em W (se o peso for relevante).
5. Rastreamento: o tópico é ligado ao da janela anterior mais parecido
   (similaridade de cosseno entre os vetores de termos ≥ 0,3); daí sai o
   crescimento (volume atual ÷ volume anterior − 1).
"""
import logging
import math
from datetime import timedelta

import numpy as np
from django.db import transaction
from django.utils import timezone
from sklearn.decomposition import NMF
from sklearn.feature_extraction.text import TfidfVectorizer

from core.models import Station
from sources.models import Post

from .models import PostTopic, Topic
from .preprocessamento import preprocessar

log = logging.getLogger("sismo.analise")

MIN_POSTS = 12
TERMOS_POR_TOPICO = 8
SIMILARIDADE_MINIMA = 0.3


def cosseno(a: dict, b: dict):
    comuns = set(a) & set(b)
    num = sum(a[t] * b[t] for t in comuns)
    den = math.sqrt(sum(v * v for v in a.values())) * math.sqrt(sum(v * v for v in b.values()))
    return num / den if den else 0.0


def escolher_k(n):
    return max(2, min(8, round(math.sqrt(n / 2))))


JANELAS_HORAS = (24, 72, 168)  # janela adaptativa para estações de baixo volume


def descobrir(station: Station, agora=None, fonte=None):
    """
    Usa as últimas 24 h; se não houver posts suficientes, amplia para 72 h e
    depois 7 dias (a janela usada fica registrada em window_start).
    `fonte` (bluesky/youtube) descobre tópicos só daquela rede; None = combinado.
    """
    filtro_fonte = {"source": fonte} if fonte else {"source__isnull": True}
    agora = agora or timezone.now()
    fim = agora.replace(minute=0, second=0, microsecond=0) + timedelta(hours=1)
    marca = station.brand_stopwords()
    for horas in JANELAS_HORAS:
        inicio = fim - timedelta(hours=horas)
        posts = list(
            Post.objects.filter(station=station, created_at__gte=inicio, created_at__lt=fim, **({"source": fonte} if fonte else {}))
            .select_related("sentiment")
        )
        docs, validos = [], []
        for p in posts:
            prep = preprocessar(p.text, p.language, marca)
            if len(prep.tokens) >= 2:
                docs.append(prep.tokens)
                validos.append(p)
        if len(validos) >= MIN_POSTS:
            break
    if len(validos) < MIN_POSTS:
        log.info("topicos_pulados estacao=%s fonte=%s posts=%s (mínimo %s em 7 dias)", station.slug, fonte or "combinado", len(validos), MIN_POSTS)
        return []

    vetorizador = TfidfVectorizer(
        analyzer=lambda toks: toks + [f"{a} {b}" for a, b in zip(toks, toks[1:])],
        min_df=2, max_df=0.85, sublinear_tf=True,
    )
    try:
        X = vetorizador.fit_transform(docs)
    except ValueError:  # vocabulário vazio após min_df
        return []
    vocab = np.array(vetorizador.get_feature_names_out())
    k = min(escolher_k(len(validos)), X.shape[1] - 1) if X.shape[1] > 2 else 1
    if k < 1:
        return []
    nmf = NMF(n_components=k, init="nndsvda", random_state=42, max_iter=500)
    W = nmf.fit_transform(X)
    H = nmf.components_

    anteriores = list(Topic.objects.filter(station=station, window_end__lt=fim, window_end__gte=fim - timedelta(hours=3), **filtro_fonte)
                      .order_by("-window_end"))
    if anteriores:
        ultima = anteriores[0].window_end
        anteriores = [t for t in anteriores if t.window_end == ultima]

    criados = []
    with transaction.atomic():
        Topic.objects.filter(station=station, window_end=fim, **filtro_fonte).delete()  # reprocessamento idempotente
        atribuicao = W.argmax(axis=1)
        forca = W.max(axis=1)
        for j in range(k):
            ordem = H[j].argsort()[::-1][:TERMOS_POR_TOPICO]
            pesos = H[j][ordem]
            if pesos.sum() <= 0:
                continue
            termos = [{"term": str(vocab[i]), "weight": round(float(w / pesos.sum()), 4)} for i, w in zip(ordem, pesos) if w > 0]
            membros = [i for i in range(len(validos)) if atribuicao[i] == j and forca[i] > 0.01]
            if not membros:
                continue
            scores = [validos[i].sentiment.score for i in membros if hasattr(validos[i], "sentiment")]
            vetor = {t["term"]: t["weight"] for t in termos}
            anterior = max(anteriores, key=lambda t: cosseno(vetor, t.term_vector()), default=None)
            if anterior and cosseno(vetor, anterior.term_vector()) < SIMILARIDADE_MINIMA:
                anterior = None
            topico = Topic.objects.create(
                station=station, source=fonte, label=" · ".join(t["term"] for t in termos[:3]), terms=termos,
                window_start=inicio, window_end=fim, volume=len(membros),
                avg_sentiment=round(float(np.mean(scores)), 4) if scores else 0.0,
                previous=anterior, growth=(len(membros) / anterior.volume - 1) if anterior and anterior.volume else None,
            )
            PostTopic.objects.bulk_create([PostTopic(post=validos[i], topic=topico, weight=round(float(W[i, j]), 4)) for i in membros])
            criados.append(topico)
    log.info("topicos estacao=%s fonte=%s janela=%sh posts=%s k=%s rotulos=%s", station.slug, fonte or "combinado", horas, len(validos), k, [t.label for t in criados])
    return criados

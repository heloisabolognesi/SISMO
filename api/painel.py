"""
Monta os dados do banco no formato que as telas do front consomem
(o mesmo formato do simulador em static/js/dados/sim.js).

Datas vão como epoch em milissegundos (o JS usa Date.now()). O autor sai
apenas com os 4 primeiros caracteres do hash (LGPD).
"""
import math
from collections import Counter, defaultdict
from datetime import timedelta

from django.db.models import Count, Q
from django.utils import timezone

from alerts.models import Quake
from analysis import tendencias
from analysis.metricas import JANELA, da_fonte
from analysis.models import Sentiment, Topic
from analysis.preprocessamento import preprocessar
from analysis.sismologia import impacto
from core.models import Station
from sources.models import Post

HORA = timedelta(hours=1)
METRICA_TEXTO = {"neg_rate": "taxa de negativos", "volume": "volume"}


def ms(dt):
    return int(dt.timestamp() * 1000) if dt else None


# --- Estação -----------------------------------------------------------------
def estacao(st: Station):
    return {
        "id": st.id, "slug": st.slug, "nome": st.name, "codigo": st.code, "setor": st.sector, "artigo": st.article,
        "termos": st.terms, "hashtags": st.hashtags, "handles": st.bluesky_handles, "canais": st.youtube_channel_ids,
        "videos": st.youtube_video_ids, "idiomas": st.languages, "ativa": st.active,
        "sensibilidade": st.alert_z_threshold, "cooldown": st.alert_cooldown_minutes,
    }


# --- Post --------------------------------------------------------------------
def post(p: Post):
    s = getattr(p, "sentiment", None)
    score = s.score if s else 0.0
    peso = 1 + math.log1p(p.likes + 2 * p.reposts) / 3
    video = None
    if p.parent_video_id and p.parent_video:
        video = p.parent_video.raw.get("titulo") or p.parent_video.text.split("\n")[0][:80]
    return {
        "id": p.id, "estacao": p.station.slug if p.station_id else None, "fonte": p.source, "tipo": p.kind,
        "texto": p.text[:600], "autor": p.author_short, "criado": ms(p.created_at), "url": p.url,
        "likes": p.likes, "reposts": p.reposts, "replies": p.replies, "video": video, "placa": None,
        "sentimento": {"rotulo": s.label, "score": s.score, "probs": {"pos": s.prob_pos, "neu": s.prob_neu, "neg": s.prob_neg}}
        if s else {"rotulo": "neu", "score": 0.0, "probs": {"pos": 0, "neu": 1, "neg": 0}},
        "peso": round(peso, 3), "amplitude": round(min(1.0, abs(score) * peso / 2.4), 3),
        "impacto": round(impacto(p), 3),
    }


def posts_qs():
    return Post.objects.select_related("sentiment", "station", "parent_video")


def recentes(st: Station, segundos=240, limite=400):
    """Os `limite` posts analisados MAIS NOVOS da janela, em ordem cronológica."""
    desde = timezone.now() - timedelta(seconds=segundos)
    novos = posts_qs().filter(station=st, created_at__gte=desde, sentiment__isnull=False).order_by("-created_at")[:limite]
    return [post(p) for p in reversed(list(novos))]


# --- Abalo -------------------------------------------------------------------
def _placa_principal(q: Quake):
    t = q.topics.order_by("-volume").first()
    if t:
        return t.id, nome_placa(t), [x["term"] for x in t.terms[:3]]
    # Tópicos são recalculados de hora em hora; até lá, os termos do próprio epicentro.
    from alerts.laudo import termos_epicentro

    termos = termos_epicentro(q)
    return None, (" · ".join(termos) if termos else "assunto não identificado"), termos


def abalo(q: Quake):
    pid, pnome, ptermos = _placa_principal(q)
    fim = q.ended_at
    return {
        "id": q.code, "pk": q.pk, "estacao": q.station.slug, "estacaoNome": q.station.name,
        "inicio": ms(q.started_at), "fim": ms(fim), "duracaoH": round(((fim or timezone.now()) - q.started_at).total_seconds() / 3600, 2),
        "magnitude": round(q.magnitude, 1), "zpico": round(q.peak_z, 1), "metrica": METRICA_TEXTO[q.trigger_metric],
        "status": q.status, "placa": pid, "placaNome": pnome, "placaTermos": ptermos,
        "negPico": q.neg_rate_peak, "negMedia": q.neg_rate_baseline,
        "volPico": q.volume_peak, "volMedia": round(q.volume_baseline, 2), "unidadeVol": "em 15 minutos",
        "replicas": [{"t": ms(r.occurred_at), "magnitude": round(r.magnitude, 1)} for r in q.replicas.all()],
        "laudo": q.report,
        # Campos adicionados no passo 5 (separação por fonte):
        "fonte": q.source or "combinado",
        "participacao": q.participation or None,
        "fonteDominante": q.dominant_source,
    }


def quake_por_codigo(codigo):
    """AB-01-261130-0042 -> pk 42 (confere o resto do código)."""
    try:
        pk = int(str(codigo).rsplit("-", 1)[-1])
    except ValueError:
        return None
    q = Quake.objects.select_related("station").filter(pk=pk).first()
    return q if q and q.code == codigo else None


def curva_abalo(q: Quake):
    ini = q.started_at - 2 * HORA
    fim = min(timezone.now(), (q.ended_at or timezone.now()) + 4 * HORA)
    janelas = {w.window_start: w for w in da_fonte(q.source).filter(station=q.station, window_start__gte=ini, window_start__lte=fim)}
    pontos, t = [], ini.replace(minute=ini.minute - ini.minute % 15, second=0, microsecond=0)
    while t <= fim:
        w = janelas.get(t)
        vol = w.volume if w else 0
        classif = (w.pos_count + w.neu_count + w.neg_count) if w else 0
        # Sem posts classificados na janela não há taxa: o gráfico interrompe a linha (null).
        pontos.append({"t": ms(t), "vol": vol, "neg": (w.neg_count / classif) if classif else None})
        t += JANELA
    base = q.volume_baseline
    limite = base + q.station.alert_z_threshold * max(math.sqrt(base), 1.0)
    return {"pontos": pontos, "base": base, "limite": limite, "passoMin": 15}


def epicentro(q: Quake):
    return sorted((post(p) for p in q.epicenter.select_related("sentiment", "station", "parent_video")), key=lambda x: -x["impacto"])


def topicos_do_abalo(q: Quake):
    ids = list(q.epicenter.values_list("id", flat=True))
    mesma_fonte = {"source": q.source} if q.source else {"source__isnull": True}
    contagem = Counter(Topic.objects.filter(posttopic__post__in=ids, **mesma_fonte).values_list("id", flat=True)) if ids else Counter()
    topicos = list(q.topics.all()) or list(Topic.objects.filter(id__in=contagem))
    if not topicos:  # tópicos ainda não recalculados: termos do próprio epicentro
        _, nome, termos = _placa_principal(q)
        return [{"nome": nome, "termos": termos, "share": 1.0}] if termos else []
    total = sum(contagem.get(t.id, 0) for t in topicos) or 1
    return sorted(({"nome": nome_placa(t), "termos": [x["term"] for x in t.terms[:3]], "share": contagem.get(t.id, 0) / total}
                   for t in topicos), key=lambda x: -x["share"])


# --- Placas (tópicos) -------------------------------------------------------
def nome_placa(t: Topic):
    """Nome legível: o bigrama mais forte entre os 4 primeiros termos, senão o termo principal."""
    termos = [x["term"] for x in t.terms[:4]]
    bigramas = [x for x in termos if " " in x]
    return bigramas[0] if bigramas else (termos[0] if termos else t.label)


def _serie_diaria(posts, termos, inicio, dias=30):
    """Menções diárias a qualquer um dos termos da placa (para a sparkline)."""
    serie = [0] * dias
    alvo = set(termos)
    for criado, tokens in posts:
        d = (criado - inicio).days
        if 0 <= d < dias and alvo & tokens:
            serie[d] += 1
    return serie


def placas(st: Station, agora, fonte=None):
    so_fonte = {"source": fonte} if fonte else {"source__isnull": True}
    ultimo = Topic.objects.filter(station=st, **so_fonte).order_by("-window_end").values_list("window_end", flat=True).first()
    if not ultimo:
        return []
    inicio = (agora - timedelta(days=29)).replace(hour=0, minute=0, second=0, microsecond=0)
    marca = st.brand_stopwords()
    docs = []
    posts_marca = Post.objects.filter(station=st, created_at__gte=inicio, **({"source": fonte} if fonte else {}))
    for criado, texto, idioma in posts_marca.values_list("created_at", "text", "language"):
        prep = preprocessar(texto, idioma, marca)
        tokens = set(prep.tokens)
        tokens |= {f"{a} {b}" for a, b in zip(prep.tokens, prep.tokens[1:])}
        docs.append((criado, tokens))
    saida = []
    for t in Topic.objects.filter(station=st, window_end=ultimo, **so_fonte).order_by("-volume"):
        termos = [x["term"] for x in t.terms[:3]]
        serie = _serie_diaria(docs, termos, inicio)
        media7 = sum(serie[22:29]) / 7
        exemplos = [post(pt.post) for pt in t.posttopic_set.select_related("post__sentiment", "post__station", "post__parent_video").order_by("-weight")[:3]]
        saida.append({
            "id": f"t{t.id}", "nome": nome_placa(t), "termos": termos, "rotulo": t.label, "serie": serie,
            "volume": t.volume, "media7": round(media7, 1),
            "crescimento": t.growth if t.growth is not None else (serie[29] + 20) / (media7 + 20) - 1,
            "sentimento": t.avg_sentiment, "hashtags": [], "exemplos": exemplos,
            "janelaHoras": round((t.window_end - t.window_start).total_seconds() / 3600),
        })
    return saida


# --- Índice de crise ao longo do tempo ----------------------------------------
def indice_por_hora(st: Station, inicio, n_horas, fonte=None):
    """
    Índice de crise (magnitude) de cada hora = máximo das 4 janelas de 15 min,
    com a mesma regra do detector (analysis/sismologia.py): volume contra o
    mesmo horário dos 7 dias anteriores (±15 min, janelas vazias = 0, piso de
    Poisson) e taxa de negativos contra a média dos 7 dias (teste binomial).
    Feito em memória com somas acumuladas: uma consulta só, sem N chamadas.
    """
    from analysis.sismologia import (DIAS_BASE, DIAS_MINIMOS_MESMO_HORARIO, TAXA_NEG_PADRAO,
                                     VOLUME_MINIMO_ALERTA, VOLUME_MINIMO_NEGATIVOS, magnitude)

    passo = JANELA
    origem = inicio - timedelta(days=DIAS_BASE)
    total = int((inicio + n_horas * HORA - origem) / passo)
    vol, neg, cls = [0] * total, [0] * total, [0] * total
    for w in da_fonte(fonte).filter(station=st, window_start__gte=origem, window_start__lt=origem + total * passo):
        k = int((w.window_start - origem) / passo)
        vol[k], neg[k], cls[k] = w.volume, w.neg_count, w.pos_count + w.neu_count + w.neg_count
    acum_neg, acum_cls = [0], [0]
    for a, b in zip(neg, cls):
        acum_neg.append(acum_neg[-1] + a); acum_cls.append(acum_cls[-1] + b)
    primeira = Post.objects.filter(station=st).order_by("created_at").values_list("created_at", flat=True).first()
    k_primeira = int((primeira - origem) / passo) if primeira else total
    por_dia = int(timedelta(days=1) / passo)
    base_ini = DIAS_BASE * por_dia

    saida = []
    for h in range(n_horas):
        maior = 0.0
        for q in range(4):
            k = base_ini + h * 4 + q
            if k >= total or k < k_primeira:
                continue
            dias_hist = (k - k_primeira) / por_dia
            if dias_hist >= DIAS_MINIMOS_MESMO_HORARIO:
                amostras = [vol[k - d * por_dia + dl] for d in range(1, DIAS_BASE + 1) for dl in (-1, 0, 1)
                            if k - d * por_dia + dl >= k_primeira]
            else:
                amostras = vol[max(k_primeira, k - base_ini):k - 1]
            z_vol = 0.0
            if amostras and vol[k] >= VOLUME_MINIMO_ALERTA:
                media = sum(amostras) / len(amostras)
                desvio = math.sqrt(sum((v - media) ** 2 for v in amostras) / (len(amostras) - 1)) if len(amostras) > 1 else 0.0
                z_vol = (vol[k] - media) / max(desvio, math.sqrt(media), 1.0)
            ini7 = max(0, k - base_ini)
            n_cls = acum_cls[k - 1] - acum_cls[ini7] if k > ini7 + 1 else 0
            p = (acum_neg[k - 1] - acum_neg[ini7]) / n_cls if n_cls >= 20 else TAXA_NEG_PADRAO
            p = min(0.95, max(0.05, p))
            z_neg = ((neg[k] / cls[k] - p) / math.sqrt(p * (1 - p) / cls[k])) if cls[k] >= VOLUME_MINIMO_NEGATIVOS else 0.0
            maior = max(maior, magnitude(max(z_vol, z_neg)))
        saida.append(round(maior, 2))
    return saida


# --- Histórico (painel completo da estação) ---------------------------------
def historico(st: Station, dias=30, fonte=None):
    """Painel da estação. `fonte` (bluesky/youtube) restringe tudo àquela rede; None = combinado (original)."""
    agora = timezone.now()
    hora_atual = agora.replace(minute=0, second=0, microsecond=0)
    n = dias * 24
    inicio = hora_atual - (n - 1) * HORA
    por_hora = defaultdict(lambda: [0, 0, 0, 0])  # vol, pos, neg, classificados
    eng_hora = defaultdict(int)
    for w in da_fonte(fonte).filter(station=st, window_start__gte=inicio):
        h = w.window_start.replace(minute=0)
        c = por_hora[h]
        c[0] += w.volume; c[1] += w.pos_count; c[2] += w.neg_count; c[3] += w.pos_count + w.neu_count + w.neg_count
        eng_hora[h] += w.engagement
    indice = indice_por_hora(st, inicio, n, fonte)

    tot_neg = sum(c[2] for c in por_hora.values())
    tot_cls = sum(c[3] for c in por_hora.values())
    neg_esperado = tot_neg / tot_cls if tot_cls >= 20 else 0.3

    # Volume esperado por hora do dia (média dos dias com histórico).
    primeira = Post.objects.filter(station=st).order_by("created_at").values_list("created_at", flat=True).first()
    dias_hist = max(1, min(dias, (agora - primeira).days + 1)) if primeira else 1
    soma_hora = defaultdict(int)
    for h, c in por_hora.items():
        soma_hora[timezone.localtime(h).hour] += c[0]

    quakes = list(Quake.objects.filter(station=st, started_at__gte=inicio, **({"source": fonte} if fonte else {"source__isnull": True})).select_related("station").prefetch_related("replicas", "topics"))
    horas = []
    for i in range(n):
        t = inicio + i * HORA
        vol, pos, neg, cls = por_hora.get(t, (0, 0, 0, 0))
        idx = next((k for k, q in enumerate(quakes) if q.started_at - HORA < t <= (q.ended_at or agora)), None)
        horas.append({
            "t": ms(t), "vol": vol, "esperado": soma_hora[timezone.localtime(t).hour] / dias_hist,
            "neg": neg / cls if cls else neg_esperado, "pos": pos / cls if cls else (1 - neg_esperado) * 0.5, "abalo": idx,
            # Campos adicionados no novo front (retrocompatíveis):
            "eng": eng_hora.get(t, 0), "indice": indice[i],
        })
    dias_lista = []
    for d in range(dias):
        f = horas[d * 24:(d + 1) * 24]
        dias_lista.append({"t": f[0]["t"], "vol": sum(h["vol"] for h in f),
                           "neg": sum(h["vol"] * h["neg"] for h in f), "pos": sum(h["vol"] * h["pos"] for h in f)})

    ult = Sentiment.objects.filter(post__station=st, post__created_at__gte=agora - timedelta(hours=24),
                                   **({"post__source": fonte} if fonte else {})).aggregate(
        pos=Count("id", filter=Q(label="pos")), neu=Count("id", filter=Q(label="neu")), neg=Count("id", filter=Q(label="neg")))
    total24 = sum(ult.values())
    composicao = ({k: v / total24 for k, v in ult.items()} | {"volume": total24}) if total24 else {"pos": 0, "neu": 0, "neg": 0, "volume": 0}

    tend = tendencias.calcular(st, agora, limite=15, fonte=fonte)
    hashtags = [{"tag": f"#{h['termo']}", "atual": h["atual"], "media": h["media_7d"], "crescimento": h["crescimento"]} for h in tend["hashtags"]]

    return {
        "estacao": estacao(st), "horas": horas, "dias": dias_lista,
        "abalos": [abalo(q) for q in sorted(quakes, key=lambda q: q.started_at, reverse=True)],
        "placas": placas(st, agora, fonte), "fonte": fonte or "combinado", "hashtags": hashtags, "termosEmAlta": tend["termos"],
        "composicao": composicao, "negEsperado": neg_esperado,
    }

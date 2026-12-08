"""
Classificação de sentimento plugável (settings.SENTIMENT_BACKEND).

- "pysentimiento": modelo BERTweet treinado em tweets em português
  (pysentimiento/bertweet-pt-sentiment). É o padrão para PT-BR.
- "textblob": léxico. Para inglês usa o TextBlob puro; para português usa o
  TextBlob combinado a um léxico PT próprio (o léxico do TextBlob é em inglês
  e daria quase sempre "neutro" em português).

Posts em inglês sempre usam o TextBlob. Se o pysentimiento não carregar
(sem internet para baixar o modelo, pouca memória), o sistema cai para o
backend léxico e registra o modelo usado em Sentiment.model_name.

score composto = prob_pos − prob_neg, no intervalo [−1, 1].
"""
import logging
import re
from dataclasses import dataclass

from django.conf import settings

from .preprocessamento import Preprocessado, sem_acento

log = logging.getLogger("sismo.analise")

MODELO_PT = "pysentimiento/bertweet-pt-sentiment"


@dataclass
class Resultado:
    label: str
    prob_pos: float
    prob_neu: float
    prob_neg: float
    modelo: str

    @property
    def score(self):
        return round(self.prob_pos - self.prob_neg, 4)


# --- Léxico (fallback) -------------------------------------------------------
LEXICO_PT = {
    **dict.fromkeys("""bom boa otimo otima excelente maravilhoso maravilhosa perfeito perfeita amei adorei amo adoro
    gostei gosto recomendo top incrivel lindo linda rapido rapida eficiente obrigado obrigada parabens melhor
    salvou feliz satisfeito satisfeita sensacional show demais massa confiavel educado educada atencioso
    atenciosa resolveram resolveu funcionou facil pratico barato""".split(), 1.0),
    **dict.fromkeys("""ruim pessimo pessima horrivel terrivel odeio odiei detesto lixo porcaria merda atrasou atrasado
    atrasada atraso demora demorou lento lenta caro cara fria frio errado errada erro bug travando travou
    cancelaram cancelado cancelou golpe roubo roubaram enganosa enganoso vergonha absurdo absurda descaso
    nunca piorou pior problema problemas reclamacao reclamar decepcao decepcionado decepcionada raiva
    perdeu perderam extraviada extraviado sumiu quebrado quebrada grosso grossa nojo""".split(), -1.0),
}
NEGADORES = {"nao", "nunca", "nem", "jamais", "sem"}
INTENSIFICADORES = {"muito", "mt", "super", "demais", "extremamente", "bem", "tao"}


def _lexico_pt(prep: Preprocessado):
    palavras = [sem_acento(p.lower()) for p in re.findall(r"\w+", prep.limpo)]
    total, contagem = 0.0, 0
    for i, p in enumerate(palavras):
        if p not in LEXICO_PT:
            continue
        valor = LEXICO_PT[p]
        janela = palavras[max(0, i - 3):i]
        if any(j in NEGADORES for j in janela):
            valor = -valor * 0.8
        if any(j in INTENSIFICADORES for j in janela):
            valor *= 1.5
        total += valor
        contagem += 1
    total += 0.8 * prep.sinais_emoji["pos"] - 0.8 * prep.sinais_emoji["neg"]
    contagem += prep.sinais_emoji["pos"] + prep.sinais_emoji["neg"]
    return max(-1.0, min(1.0, total / max(1, contagem) * min(1.0, contagem / 2 + 0.3))) if contagem else 0.0


def _polaridade_para_resultado(pol, modelo, limiar=0.1):
    """Converte polaridade [-1, 1] em probabilidades aproximadas e rótulo."""
    pos = max(0.0, pol)
    neg = max(0.0, -pol)
    neu = max(0.0, 1 - pos - neg)
    total = pos + neg + neu
    label = "pos" if pol > limiar else "neg" if pol < -limiar else "neu"
    return Resultado(label, round(pos / total, 4), round(neu / total, 4), round(neg / total, 4), modelo)


def classificar_lexico(prep: Preprocessado):
    from textblob import TextBlob

    if prep.idioma == "en":
        pol = TextBlob(prep.limpo).sentiment.polarity
        pol += 0.25 * (prep.sinais_emoji["pos"] - prep.sinais_emoji["neg"])
        return _polaridade_para_resultado(max(-1, min(1, pol)), "textblob")
    return _polaridade_para_resultado(_lexico_pt(prep), "textblob+lexico-pt")


# --- pysentimiento -------------------------------------------------------------
_analisador = None
_falhou = False


LOTE_MINIMO_DATASET = 100


def analisador_pt():
    """Carrega o modelo uma vez por processo; None se não for possível."""
    global _analisador, _falhou
    if _analisador is not None or _falhou:
        return _analisador
    try:
        from pysentimiento import create_analyzer

        _analisador = create_analyzer(task="sentiment", lang="pt")
        log.info("modelo_carregado modelo=%s", MODELO_PT)
    except Exception as exc:
        _falhou = True
        log.error("pysentimiento_indisponivel erro=%s; usando fallback léxico", exc)
    return _analisador


def classificar_lote(preps: list[Preprocessado], tamanho_lote=32):
    """Classifica em lote. Português vai para o pysentimiento (se configurado)."""
    resultados: list[Resultado | None] = [None] * len(preps)
    usar_modelo = settings.SENTIMENT_BACKEND == "pysentimiento"
    indices_pt = [i for i, p in enumerate(preps) if p.idioma != "en"] if usar_modelo else []
    modelo = analisador_pt() if indices_pt else None

    if modelo:
        for k in range(0, len(indices_pt), tamanho_lote):
            parte = indices_pt[k:k + tamanho_lote]
            # O pysentimiento faz o próprio pré-processamento de tweets (emojis -> texto).
            textos = [preps[i].original[:1000] or preps[i].limpo for i in parte]
            try:
                # predict(lista) monta um Dataset e um Trainer do HuggingFace: ~4,5 s fixos por
                # chamada. Texto a texto custa ~60 ms cada; só lotes enormes compensam a lista.
                if len(textos) >= LOTE_MINIMO_DATASET:
                    saidas = modelo.predict(textos)
                else:
                    saidas = [modelo.predict(t) for t in textos]
            except Exception as exc:
                log.error("predicao_falhou lote=%s erro=%s", k, exc)
                continue
            for i, s in zip(parte, saidas):
                p = s.probas
                resultados[i] = Resultado(s.output.lower(), round(p["POS"], 4), round(p["NEU"], 4), round(p["NEG"], 4), MODELO_PT)

    for i, r in enumerate(resultados):
        if r is None:
            resultados[i] = classificar_lexico(preps[i])
    return resultados

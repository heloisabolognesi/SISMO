"""
Pré-processamento de texto (nltk + regras para o português da internet).

Etapas:
1. Emojis viram sinais de sentimento (emoji_pos / emoji_neg) e depois saem do texto.
2. URLs e menções são substituídas por marcadores (o modelo de sentimento
   não precisa delas; os tópicos não devem aprendê-las).
3. Normalização: minúsculas, letras repetidas ("muitoooo" -> "muitoo"),
   gírias e abreviações comuns ("vc" -> "você", "n" -> "não").
4. Tokenização com nltk (punkt para português) e remoção de stopwords
   (nltk pt/en + lista própria da internet brasileira + nome das marcas).
5. Detecção de idioma pela proporção de stopwords de cada língua (nltk).
"""
import re
import unicodedata
from dataclasses import dataclass, field
from functools import lru_cache

import nltk

# --- Emojis -----------------------------------------------------------------
EMOJIS_POSITIVOS = set("😀😁😃😄😆😊😍🥰😘😻❤💙💚💛💜🧡🤍👏🙌👍💯🎉🥳✨😎🤩🙏💪🔥⭐🌟")
EMOJIS_NEGATIVOS = set("😡🤬😠😤👎💩😭😢😞😔😩😫🙄😒🤮🤢💔😣😖😓😰😱🖕☹🥺😑")
RE_EMOJI = re.compile(
    "[\U0001F300-\U0001FAFF\U00002600-\U000027BF\U0001F1E6-\U0001F1FF\U0000FE0F\U0000200D\U00002B50\U00002764]+"
)

RE_URL = re.compile(r"https?://\S+|www\.\S+")
RE_MENCAO = re.compile(r"(?<!\w)@[\w.\-]+")
RE_HASHTAG = re.compile(r"(?<!\w)#(\w+)")
RE_REPETIDAS = re.compile(r"(\w)\1{2,}")
RE_RISADA = re.compile(r"\b(?:k{3,}|(?:ha){2,}h?|(?:he){2,}|(?:rs){2,}|kkk\w*)\b", re.I)

GIRIAS = {
    "vc": "você", "vcs": "vocês", "voce": "você", "q": "que", "oq": "o que", "pq": "porque", "n": "não", "nao": "não",
    "tb": "também", "tbm": "também", "mt": "muito", "mto": "muito", "td": "tudo", "tds": "todos", "hj": "hoje",
    "msm": "mesmo", "cmg": "comigo", "blz": "beleza", "vlw": "valeu", "obg": "obrigado", "pfv": "por favor",
    "pfvr": "por favor", "dps": "depois", "agr": "agora", "ngm": "ninguém", "tô": "estou", "to": "estou",
    "tá": "está", "ta": "está", "pra": "para", "pro": "para o", "cê": "você", "eh": "é", "mds": "meu deus",
}

STOPWORDS_EXTRA = {
    "aí", "ai", "né", "ne", "gente", "tipo", "coisa", "coisas", "vai", "vou", "ser", "ter", "tem", "ta", "tá", "pra", "pro",
    "aqui", "ali", "lá", "la", "então", "entao", "sim", "nada", "tudo", "todo", "toda", "bem", "assim", "agora", "hoje",
    "ainda", "sempre", "nunca", "fazer", "faz", "fiz", "ficar", "fica", "deu", "dar", "vez", "vezes", "dia", "cara",
    "mano", "mana", "pessoal", "alguém", "alguem", "ninguém", "risada", "url", "usuario", "usuário", "kkk", "kkkk",
    "rs", "pq", "porque", "porquê", "sobre", "outro", "outra", "cada", "mesmo", "mesma", "acho", "sei", "ver", "vi",
    "estou", "está", "estava", "foi", "era", "é", "são", "vão", "nao", "não", "the", "and", "you", "for", "this", "that",
    "with", "are", "was", "just", "get", "got", "lol",
    "pode", "podem", "posso", "poder", "quer", "querem", "quero", "disse", "falou", "viu", "vem", "veio", "sabe", "saber",
    "ficou", "fica", "deve", "acha", "parece", "fala", "olha", "onde", "aonde", "porém", "tão", "toda", "todos", "todas",
    "sendo", "fazendo", "tendo", "indo", "vindo", "estando", "ficando", "dizendo", "feito", "fez", "fazem", "seria", "teria",
    "tinha", "tava", "estava", "estavam", "disso", "nisso", "isso", "isto", "aquilo", "desse", "dessa", "deste", "nesse",
    "nessa", "neste", "pois", "enquanto", "bastante", "menos", "mais", "algum", "alguma", "nenhum", "nenhuma",
}


@dataclass
class Preprocessado:
    original: str
    limpo: str          # texto para o modelo de sentimento (sem URL/menção, com gírias expandidas)
    tokens: list        # tokens para tópicos (sem stopwords, sem emojis)
    hashtags: list
    idioma: str
    sinais_emoji: dict = field(default_factory=lambda: {"pos": 0, "neg": 0})


@lru_cache(maxsize=1)
def _stopwords():
    """Stopwords do nltk; baixa os dados na primeira vez se faltarem (instalação nova)."""
    from nltk.corpus import stopwords

    try:
        stopwords.words("portuguese")
    except LookupError:
        for pacote in ("stopwords", "punkt", "punkt_tab"):
            try:
                nltk.download(pacote, quiet=True)
            except Exception:  # sem internet: segue para o fallback abaixo
                pass
    try:
        return {
            "pt": set(stopwords.words("portuguese")),
            "en": set(stopwords.words("english")),
            "es": set(stopwords.words("spanish")),
        }
    except LookupError:
        # Sem os dados e sem internet: listas mínimas mantêm a análise funcionando.
        return {
            "pt": {"a", "o", "e", "de", "do", "da", "que", "em", "um", "uma", "para", "com", "não", "os", "as", "no", "na", "se", "por", "mais", "mas", "eu", "ele", "ela", "isso", "muito", "já", "foi", "meu", "minha", "você"},
            "en": {"the", "and", "to", "of", "a", "in", "is", "it", "you", "that", "for", "on", "with", "this", "my", "be", "are", "was", "i"},
            "es": {"el", "la", "de", "que", "y", "en", "los", "las", "por", "con", "para", "una", "es", "lo", "pero", "muy", "yo", "del"},
        }


def sem_acento(s):
    return unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode("ascii")


def extrair_emojis(texto):
    """Conta emojis positivos/negativos e devolve o texto sem eles."""
    sinais = {"pos": 0, "neg": 0}
    for ch in texto:
        if ch in EMOJIS_POSITIVOS:
            sinais["pos"] += 1
        elif ch in EMOJIS_NEGATIVOS:
            sinais["neg"] += 1
    return RE_EMOJI.sub(" ", texto), sinais


def tokenizar(texto):
    try:
        return nltk.word_tokenize(texto, language="portuguese")
    except LookupError:  # dados do punkt ausentes: tokenização por regex
        return re.findall(r"\w+", texto)


def detectar_idioma(tokens, padrao="pt"):
    """Proporção de stopwords de cada idioma (método clássico com nltk)."""
    palavras = [t.lower() for t in tokens if t.isalpha()]
    if len(palavras) < 3:
        return padrao
    sw = _stopwords()
    contagem = {lang: sum(p in conj for p in palavras) for lang, conj in sw.items()}
    # Desempate a favor do português (público-alvo do sistema).
    melhor = max(contagem, key=lambda k: (contagem[k], k == "pt"))
    return melhor if contagem[melhor] > 0 else padrao


def normalizar_girias(palavras):
    saida = []
    for p in palavras:
        saida.extend(GIRIAS.get(p, p).split())
    return saida


def preprocessar(texto, idioma_informado="", stopwords_marca=()):
    sem_emoji, sinais = extrair_emojis(texto or "")
    hashtags = [h.lower() for h in RE_HASHTAG.findall(sem_emoji)]
    base = RE_URL.sub(" url ", sem_emoji)
    base = RE_MENCAO.sub(" @usuario ", base)
    base = RE_RISADA.sub(" risada ", base)
    # "muitoooo" -> "muito" (vogal repetida vira uma); "issssso" -> "isso" (consoante fica em duas: carro, isso).
    base = RE_REPETIDAS.sub(lambda m: m.group(1) if m.group(1) in "aeiouáéíóúâêôãõ" else m.group(1) * 2, base.lower())
    base = RE_HASHTAG.sub(r"\1", base)

    brutos = tokenizar(base)
    palavras = [t for t in brutos if re.search(r"\w", t)]
    idioma = (idioma_informado or "").split("-")[0].lower() or detectar_idioma(palavras)
    if idioma == "pt":  # gírias só depois de saber o idioma ("to" em inglês não é "estou")
        palavras = normalizar_girias(palavras)
    limpo = re.sub(r"\s+", " ", " ".join(palavras)).strip()

    sw = _stopwords()
    marca = {sem_acento(m.lower()) for m in stopwords_marca}
    proibidas = sw["pt"] | sw["en"] | STOPWORDS_EXTRA
    tokens = [
        p for p in palavras
        if p.isalpha() and len(p) > 2 and p not in proibidas and sem_acento(p) not in marca
        and not (p.endswith("mente") and len(p) > 7)  # advérbios: "profundamente", "realmente"
    ]
    return Preprocessado(original=texto, limpo=limpo, tokens=tokens, hashtags=hashtags, idioma=idioma, sinais_emoji=sinais)

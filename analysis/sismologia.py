"""
Medição sísmica de uma estação: linha de base, z-scores e magnitude.

Magnitude (escala Richter-like, 0 a 10):

    M = min(10, 2,6 · ln(1 + z))   para z > 0;   M = 0 caso contrário

    z = 1 → 1,8 · z = 2,5 → 3,3 · z = 6 → 5,1 · z = 12 → 6,7 · z = 45 → 10
    O logaritmo comprime picos enormes (como a escala Richter, cada ponto a
    mais exige um desvio muito maior) e o fator 2,6 coloca o limiar típico
    de alerta (z ≈ 2,5) em M ≈ 3,3, na faixa "leve".

Linha de base do volume: janelas de 15 min dos 7 dias anteriores, no mesmo
horário do dia (± 15 min → até 21 amostras). Janelas sem posts contam como
zero. Com menos de 3 dias de histórico, usa todas as janelas dos 7 dias.
Linha de base da taxa de negativos: todas as janelas dos 7 dias (a proporção
não tem ritmo diário; mais amostras dão uma base mais estável).

z do volume: (atual − média) ÷ max(desvio, √média, 1)   [piso de Poisson]
z dos negativos: teste binomial (taxa_atual − taxa_base) ÷ √(p(1−p)/n)
"""
import math
from dataclasses import dataclass
from datetime import timedelta

from django.db.models import Count, Q

from sources.models import Post

from .metricas import JANELA, da_fonte, inicio_janela

DIAS_BASE = 7
DIAS_MINIMOS_MESMO_HORARIO = 3
VOLUME_MINIMO_ALERTA = 5     # menos que isso nunca é abalo por volume
VOLUME_MINIMO_NEGATIVOS = 8  # amostra mínima para o teste binomial
TAXA_NEG_PADRAO = 0.3        # base quando não há histórico classificado


def magnitude(z):
    return 0.0 if z <= 0 else round(min(10.0, 2.6 * math.log1p(z)), 2)


@dataclass
class Leitura:
    momento: object
    volume: int
    negativos: int
    taxa_neg: float
    base_volume: float
    desvio_volume: float
    base_taxa_neg: float
    amostras: int
    tipo_base: str
    z_volume: float
    z_negativos: float

    @property
    def z(self):
        return max(self.z_volume, self.z_negativos)

    @property
    def metrica(self):
        return "neg_rate" if self.z_negativos > self.z_volume else "volume"

    @property
    def magnitude(self):
        return magnitude(self.z)

    def anomala(self, limiar):
        return self.z >= limiar


def _amostras_base(station, agora, fonte=None):
    """Volumes e contagens das janelas de base (com zeros para janelas vazias). `fonte` None = combinado."""
    fim_base = inicio_janela(agora - JANELA)  # exclui a janela corrente
    ini_base = fim_base - timedelta(days=DIAS_BASE)
    janelas = {
        w.window_start: w for w in da_fonte(fonte).filter(
            station=station, window_start__gte=ini_base, window_start__lt=fim_base)
    }
    primeira = Post.objects.filter(station=station).order_by("created_at").values_list("created_at", flat=True).first()
    dias_hist = (agora - primeira).days if primeira else 0

    if dias_hist >= DIAS_MINIMOS_MESMO_HORARIO:
        tipo = "mesmo horário"
        inicios = []
        alvo = inicio_janela(agora)
        for d in range(1, DIAS_BASE + 1):
            for delta in (-1, 0, 1):
                ini = alvo - timedelta(days=d) + delta * JANELA
                if primeira and ini >= inicio_janela(primeira):
                    inicios.append(ini)
    else:
        tipo = "7 dias corridos"
        inicios = []
        ini = max(ini_base, inicio_janela(primeira)) if primeira else fim_base
        while ini < fim_base:
            inicios.append(ini)
            ini += JANELA
    volumes = [janelas[i].volume if i in janelas else 0 for i in inicios]
    # A proporção de negativos não tem ritmo diário como o volume: usa todas as
    # janelas dos 7 dias, o que dá uma base muito mais estável.
    neg = sum(w.neg_count for w in janelas.values())
    classif = sum(w.pos_count + w.neu_count + w.neg_count for w in janelas.values())
    return volumes, neg, classif, tipo


def medir(station, agora, fonte=None):
    """
    Leitura dos últimos 15 minutos contra a linha de base de 7 dias.
    `fonte` (bluesky/youtube) mede só aquela rede, contra a base da própria rede;
    None mede o combinado (comportamento original).
    """
    posts = Post.objects.filter(station=station, created_at__gt=agora - JANELA, created_at__lte=agora)
    if fonte:
        posts = posts.filter(source=fonte)
    atual = posts.aggregate(
        volume=Count("id"),
        neg=Count("id", filter=Q(sentiment__label="neg")),
        classificados=Count("sentiment"),
    )
    volumes, neg_base, classif_base, tipo = _amostras_base(station, agora, fonte)
    n = len(volumes)
    media = sum(volumes) / n if n else 0.0
    desvio = math.sqrt(sum((v - media) ** 2 for v in volumes) / (n - 1)) if n > 1 else 0.0
    escala = max(desvio, math.sqrt(media), 1.0)
    z_vol = (atual["volume"] - media) / escala if atual["volume"] >= VOLUME_MINIMO_ALERTA else 0.0

    p = neg_base / classif_base if classif_base >= 20 else TAXA_NEG_PADRAO
    p = min(0.95, max(0.05, p))
    nc = atual["classificados"]
    taxa = atual["neg"] / nc if nc else 0.0
    z_neg = (taxa - p) / math.sqrt(p * (1 - p) / nc) if nc >= VOLUME_MINIMO_NEGATIVOS else 0.0

    return Leitura(
        momento=agora, volume=atual["volume"], negativos=atual["neg"], taxa_neg=taxa,
        base_volume=media, desvio_volume=desvio, base_taxa_neg=p, amostras=n, tipo_base=tipo,
        z_volume=round(z_vol, 3), z_negativos=round(z_neg, 3),
    )


def impacto(post):
    """Engajamento × intensidade, usado para ordenar o epicentro."""
    s = getattr(post, "sentiment", None)
    intensidade = abs(s.score) if s else 0.0
    return (1 + math.log1p(post.likes + 2 * post.reposts + post.replies)) * intensidade

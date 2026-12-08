"""
popular_demo: cria 4 marcas fictícias com 30 dias de histórico sintético nas
duas redes (Bluesky e YouTube), com ritmo diário, tendências e crises passadas
(algumas só de uma rede).

- Posts sintéticos têm `external_id` começando com "demo:" e sentimento já
  rotulado pelo gerador (`model_name = "demo-sintetico"`); o modelo de NLP não
  é usado aqui porque classificar ~15 mil posts levaria quase uma hora em CPU.
- Métricas, tópicos (TF-IDF + NMF) e crises são calculados pelo código real:
  as crises passam pelo detector (`alerts.deteccao.avaliar`) nos instantes em
  que aconteceram, com a mesma máquina de estados de produção.
- Marcas reais nunca recebem dados sintéticos.

Uso:
  python manage.py popular_demo            # cria (ou recria) o histórico
  python manage.py popular_demo --limpar   # remove tudo o que o comando criou
"""
import math
import random
from collections import defaultdict
from datetime import timedelta

from django.core.management.base import BaseCommand
from django.db.models import Q
from django.utils import timezone

from alerts.deteccao import avaliar
from alerts.models import Quake
from analysis import topicos
from analysis.metricas import inicio_janela
from analysis.models import MetricWindow, Sentiment, Topic
from core.demo import CRISES_DEMO, ESTACOES_DEMO, PERFIL_DIA, frase, polaridade, sentimento_sintetico
from core.models import Station
from core.textos import hash_autor
from sources.models import Post

PREFIXO = "demo:"
DIAS = 30
FONTES = ("bluesky", "youtube")


def poisson(rnd, lam):
    """Amostra de Poisson (algoritmo de Knuth; lam pequeno)."""
    if lam <= 0:
        return 0
    lim, k, p = math.exp(-lam), 0, 1.0
    while True:
        p *= rnd.random()
        if p <= lim:
            return k
        k += 1


class Command(BaseCommand):
    help = "Cria marcas fictícias com 30 dias de histórico sintético (Bluesky e YouTube) e crises passadas."

    def add_arguments(self, parser):
        parser.add_argument("--limpar", action="store_true", help="Remove posts, métricas, tópicos e crises criados pelo comando.")
        parser.add_argument("--semente", type=int, default=42, help="Semente do gerador (mesma semente = mesmos dados).")

    def handle(self, limpar=False, semente=42, **o):
        slugs = [e["slug"] for e in ESTACOES_DEMO]
        self.limpar(slugs)
        if limpar:
            self.stdout.write(self.style.SUCCESS("Dados de demonstração removidos."))
            return
        rnd = random.Random(semente)
        agora = timezone.now()
        for cfg in ESTACOES_DEMO:
            st = self.estacao(cfg)
            posts = self.gerar_posts(rnd, st, cfg, agora)
            self.stdout.write(f"{st.name}: {len(posts)} posts")
            self.gravar_metricas(st)
            for quando in (agora - timedelta(hours=24), agora):  # duas execuções: dá o crescimento entre janelas
                topicos.descobrir(st, agora=quando)
                for f in FONTES:
                    topicos.descobrir(st, agora=quando, fonte=f)
            criadas = self.rodar_detector(st, cfg, agora)
            self.stdout.write(f"  tópicos: {Topic.objects.filter(station=st).count()} · crises: {criadas}")
        self.stdout.write(self.style.SUCCESS("Demonstração pronta. Para remover: python manage.py popular_demo --limpar"))

    # --- Etapas ---------------------------------------------------------------
    def limpar(self, slugs):
        estacoes = Station.objects.filter(slug__in=slugs)
        demo = Post.objects.filter(station__in=estacoes, external_id__startswith=PREFIXO)
        Quake.objects.filter(station__in=estacoes).filter(
            Q(epicenter__external_id__startswith=PREFIXO) | Q(epicenter__isnull=True)).distinct().delete()
        Topic.objects.filter(station__in=estacoes).delete()
        demo.delete()
        MetricWindow.todas.filter(station__in=estacoes).delete()
        # Recalcula as janelas de eventuais posts reais dessas estações.
        from analysis.metricas import recalcular_para_posts
        recalcular_para_posts(list(Post.objects.filter(station__in=estacoes)))

    def estacao(self, cfg):
        st, _ = Station.objects.update_or_create(slug=cfg["slug"], defaults=dict(
            name=cfg["nome"], code=cfg["codigo"], article=cfg["artigo"], sector=cfg["setor"],
            terms=cfg["termos"], hashtags=cfg["hashtags"], languages=["pt"], active=True,
            alert_z_threshold=2.5, alert_cooldown_minutes=60))
        return st

    def gerar_posts(self, rnd, st, cfg, agora):
        """Gera os posts hora a hora: ritmo diário, leve tendência e crises nos horários planejados."""
        inicio = (agora - timedelta(days=DIAS)).replace(minute=0, second=0, microsecond=0)
        crises = []
        for dias_atras, hora, dur, rede, nome_topico, mult in CRISES_DEMO.get(cfg["slug"], []):
            t0 = (agora - timedelta(days=dias_atras)).replace(hour=hora, minute=rnd.randint(0, 20), second=0, microsecond=0)
            topico = next(t for t in cfg["topicos"] if t["nome"] == nome_topico)
            redes = FONTES if rede == "ambas" else (rede,)
            for i, r in enumerate(redes):
                atraso = timedelta(minutes=20 * i)  # a segunda rede reage depois
                crises.append((t0 + atraso, t0 + atraso + timedelta(hours=dur), r, topico, mult))
        pesos = [1.0 / (1 + i) for i in range(len(cfg["topicos"]))]
        novos, sentimentos = [], []
        t = inicio
        while t < agora:
            local = timezone.localtime(t)
            tendencia = 1 + 0.25 * ((t - inicio) / (agora - inicio))  # a conversa cresce ao longo do mês
            fds = 0.85 if local.weekday() >= 5 else 1.0
            for rede in FONTES:
                lam = cfg["volume_hora"][rede] * PERFIL_DIA[local.hour] * tendencia * fds
                for _ in range(poisson(rnd, lam)):
                    topico = rnd.choices(cfg["topicos"], weights=pesos)[0]
                    self.adicionar(rnd, st, cfg, novos, sentimentos, t + timedelta(seconds=rnd.randint(0, 3599)),
                                   rede, topico, polaridade(rnd, topico["prob"]))
            t += timedelta(hours=1)
        # Crises: rajada concentrada nos primeiros minutos e decaindo ao longo da duração.
        for ini, fim, rede, topico, mult in crises:
            total = (fim - ini).total_seconds()
            base = max(cfg["volume_hora"][rede], 1.0)
            n = int(base * mult * total / 3600)
            for _ in range(n):
                dt = total * (rnd.random() ** 1.6)  # mais posts no começo
                pol = "neg" if rnd.random() < 0.85 else polaridade(rnd, topico["prob"])
                self.adicionar(rnd, st, cfg, novos, sentimentos, ini + timedelta(seconds=dt), rede, topico, pol, engajamento=3)
        criados = Post.objects.bulk_create(novos, batch_size=500)
        Sentiment.objects.bulk_create([Sentiment(post=p, **s) for p, s in zip(criados, sentimentos)], batch_size=500)
        return criados

    def adicionar(self, rnd, st, cfg, novos, sentimentos, quando, rede, topico, pol, engajamento=1):
        n = len(novos)
        texto = frase(rnd, topico, pol, cfg["nome"], cfg["artigo"])
        if rnd.random() < 0.25:
            texto += f" {cfg['hashtags'][0]}"
        likes = int(rnd.lognormvariate(1.0, 1.2) * engajamento)
        novos.append(Post(
            station=st, source=rede, external_id=f"{PREFIXO}{st.slug}:{rede}:{int(quando.timestamp())}:{n}",
            kind="comment" if rede == "youtube" else ("reply" if rnd.random() < 0.2 else "post"),
            text=texto, language="pt", author_hash=hash_autor(f"demo-{st.slug}-{rnd.randint(1, 4000)}"),
            url="", created_at=quando, likes=likes, reposts=int(likes * rnd.random() * 0.3) if rede == "bluesky" else 0,
            replies=int(likes * rnd.random() * 0.15)))
        probs = sentimento_sintetico(rnd, pol)
        sentimentos.append(dict(label=pol, prob_pos=probs["pos"], prob_neu=probs["neu"], prob_neg=probs["neg"],
                                score=round(probs["pos"] - probs["neg"], 4), model_name="demo-sintetico"))

    def gravar_metricas(self, st):
        """Janelas de 15 min (combinado e por fonte) em memória, com as mesmas contas de analysis.metricas."""
        acc = defaultdict(lambda: {"volume": 0, "pos": 0, "neu": 0, "neg": 0, "eng": 0, "score": 0.0})
        for criado, fonte, likes, reposts, replies, label, score in Post.objects.filter(station=st).values_list(
                "created_at", "source", "likes", "reposts", "replies", "sentiment__label", "sentiment__score"):
            ini = inicio_janela(criado)
            for chave in ((ini, None), (ini, fonte)):
                a = acc[chave]
                a["volume"] += 1
                a["eng"] += likes + 2 * reposts + replies
                if label:
                    a[label] += 1
                    a["score"] += score
        MetricWindow.todas.filter(station=st).delete()
        MetricWindow.todas.bulk_create([MetricWindow(
            station=st, source=fonte, window_start=ini, volume=a["volume"], pos_count=a["pos"], neu_count=a["neu"],
            neg_count=a["neg"], engagement=a["eng"], avg_score=round(a["score"] / a["volume"], 4))
            for (ini, fonte), a in acc.items()], batch_size=1000)

    def rodar_detector(self, st, cfg, agora):
        """Roda o detector real (combinado e por rede) a cada 15 min em volta de cada crise planejada."""
        janelas = set()
        for dias_atras, hora, dur, *_ in CRISES_DEMO.get(cfg["slug"], []):
            t0 = (agora - timedelta(days=dias_atras)).replace(hour=hora, minute=0, second=0, microsecond=0)
            t = t0 - timedelta(minutes=30)
            while t <= t0 + timedelta(hours=dur + 2.5):
                janelas.add(t)
                t += timedelta(minutes=15)
        antes = Quake.objects.filter(station=st).count()
        for t in sorted(janelas):
            for fonte in (None, *FONTES):
                avaliar(st, t, fonte=fonte)
        return Quake.objects.filter(station=st).count() - antes

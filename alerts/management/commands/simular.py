"""
simular: injeta menções realistas em português pelo pipeline REAL (registro,
análise de sentimento, métricas, tempo real e detector de crises) e provoca
uma crise controlada na rede escolhida. Reserva para a apresentação caso
alguma API externa falhe.

Exemplos:
  python manage.py simular --estacao ifood --abalo-em 90s --fonte youtube
  python manage.py simular --estacao lumen --abalo-em 60s --fonte ambas --duracao 5m
  python manage.py simular --limpar          # remove posts e crises da simulação

Ritmo: tráfego normal nas duas redes durante toda a simulação; no instante
`--abalo-em`, uma rajada de menções negativas na(s) rede(s) escolhida(s).
Sem `--ritmo`, o tráfego normal segue o volume real da marca nos últimos 7 dias
(senão o próprio "normal" já parece crise numa marca com poucas menções) e a
rajada tem pelo menos RAJADA_MINIMA menções por minuto.
O detector roda a cada `--intervalo` (o Celery Beat de produção roda a cada
5 min; aqui o tempo é comprimido para caber na apresentação).
"""
import random
import re
import time
from datetime import timedelta

from django.core.management.base import BaseCommand, CommandError
from django.db.models import Q
from django.utils import timezone

from alerts.deteccao import avaliar
from alerts.models import Quake
from analysis.metricas import recalcular_para_posts
from analysis.models import Topic
from core.demo import frase, polaridade, topicos_da_estacao
from core.management.commands.popular_demo import poisson
from core.models import Station
from sources.models import Post
from sources.pipeline import PostColetado, registrar

PREFIXO = "sim:"
RAJADA_MINIMA = 15  # menções/min na rede da crise, qualquer que seja o tráfego normal


def segundos(texto):
    """'90s', '2m', '1m30s' ou número de segundos -> segundos."""
    m = re.fullmatch(r"\s*(?:(\d+)m)?\s*(?:(\d+)s?)?\s*", str(texto))
    if not m or not any(m.groups()):
        raise CommandError(f'Duração inválida: "{texto}". Use, por exemplo, 90s, 2m ou 1m30s.')
    return int(m.group(1) or 0) * 60 + int(m.group(2) or 0)


class Command(BaseCommand):
    help = "Injeta menções pelo pipeline real e provoca uma crise controlada (modo demonstração)."

    def add_arguments(self, parser):
        parser.add_argument("--estacao", help="Slug da estação (marca).")
        parser.add_argument("--abalo-em", default="90s", help="Quando a crise começa (ex.: 90s, 2m). Padrão: 90s.")
        parser.add_argument("--fonte", choices=["bluesky", "youtube", "ambas"], default="ambas", help="Rede da crise. Padrão: ambas.")
        parser.add_argument("--duracao", default=None, help="Duração total (padrão: abalo-em + 3m).")
        parser.add_argument("--ritmo", type=float, default=None,
                            help="Menções por minuto no tráfego normal (padrão: o volume real da marca nos últimos 7 dias).")
        parser.add_argument("--intensidade", type=float, default=6, help="Multiplicador do volume durante a crise (padrão 6).")
        parser.add_argument("--intervalo", default="15s", help="Intervalo entre execuções do detector (padrão 15s).")
        parser.add_argument("--semente", type=int, default=None)
        parser.add_argument("--limpar", action="store_true", help="Remove posts e crises criados por simulações.")

    def handle(self, estacao=None, abalo_em="90s", fonte="ambas", duracao=None, ritmo=None, intensidade=6,
               intervalo="15s", semente=None, limpar=False, **o):
        if limpar:
            return self.limpar()
        if not estacao:
            raise CommandError("Informe --estacao (ex.: --estacao ifood).")
        st = Station.objects.filter(slug=estacao).first()
        if not st:
            raise CommandError(f'Estação "{estacao}" não existe. Disponíveis: {", ".join(Station.objects.values_list("slug", flat=True))}.')
        if ritmo is None:
            desde = timezone.now() - timedelta(days=7)
            semana = Post.objects.filter(station=st, created_at__gte=desde).exclude(external_id__startswith=PREFIXO).count()
            ritmo = round(min(8.0, semana / (7 * 24 * 60)), 3)
        t_abalo, t_total, t_det = segundos(abalo_em), segundos(duracao) if duracao else segundos(abalo_em) + 180, segundos(intervalo)
        redes_crise = ("bluesky", "youtube") if fonte == "ambas" else (fonte,)
        rnd = random.Random(semente)
        topicos = topicos_da_estacao(st.slug)
        topico_crise = max(topicos, key=lambda t: t["prob"][2])  # o mais negativo vira o epicentro
        video = Post.objects.filter(station=st, kind=Post.Kind.VIDEO).first()

        self.stdout.write(self.style.MIGRATE_HEADING(
            f"Simulando {st.name}: tráfego normal de {ritmo:g}/min; crise em {t_abalo}s no(s) {', '.join(redes_crise)} "
            f"(tópico “{topico_crise['nome']}”); duração total {t_total}s. Ctrl+C para parar."))
        # Carrega o modelo de sentimento antes de o relógio começar (senão o 1º post leva ~1 min).
        from django.conf import settings
        if settings.SENTIMENT_BACKEND == "pysentimiento":
            from analysis.sentimento import analisador_pt
            self.stdout.write("Carregando o modelo de sentimento…")
            analisador_pt()
        inicio = time.monotonic()
        prox_det, enviados, n, anterior = inicio + t_det, {"bluesky": 0, "youtube": 0}, 0, inicio
        try:
            while (agora := time.monotonic()) - inicio < t_total:
                decorrido = agora - inicio
                # Quantidade proporcional ao tempo real passado (a análise de cada post leva tempo).
                dt, anterior = min(3.0, agora - anterior), agora  # teto: a rajada não sai toda de uma vez
                em_crise = t_abalo <= decorrido < t_abalo + 120  # rajada de 2 min
                # Tráfego normal: 75% Bluesky, 25% YouTube.
                for rede, fatia in (("bluesky", 0.75), ("youtube", 0.25)):
                    lam = ritmo * fatia / 60
                    if em_crise and rede in redes_crise:
                        # Em "ambas", a segunda rede reage 20 s depois (o replay mostra onde começou).
                        if fonte != "ambas" or rede == "bluesky" or decorrido >= t_abalo + 20:
                            lam = max(lam * intensidade, ritmo / 60 * intensidade, RAJADA_MINIMA / 60)
                    crise = em_crise and rede in redes_crise and lam > ritmo * fatia / 60
                    for _ in range(poisson(rnd, lam * dt)):
                        topico = topico_crise if crise else rnd.choice(topicos)
                        pol = "neg" if crise and rnd.random() < 0.88 else polaridade(rnd, topico["prob"])
                        self.injetar(rnd, st, rede, topico, pol, n, video)
                        enviados[rede] += 1
                        n += 1
                if agora >= prox_det:
                    # Tópicos rodam de hora em hora em produção; durante a rajada, antes de cada
                    # detecção, para o alerta já sair com o assunto da crise (e não o tópico antigo
                    # mais parecido com os posts novos).
                    if t_abalo + 10 <= decorrido < t_abalo + 180:
                        self.atualizar_topicos(st, redes_crise)
                    self.detectar(st, decorrido)
                    prox_det = agora + t_det
                time.sleep(1)
        except KeyboardInterrupt:
            self.stdout.write("Interrompido.")
        self.detectar(st, time.monotonic() - inicio)
        self.stdout.write(self.style.SUCCESS(f"Fim: {enviados['bluesky']} posts no Bluesky e {enviados['youtube']} no YouTube. "
                                             "Para remover: python manage.py simular --limpar"))

    def injetar(self, rnd, st, rede, topico, pol, n, video):
        texto = frase(rnd, topico, pol, st.name, st.article)
        if st.hashtags and rnd.random() < 0.2:
            texto += f" {st.hashtags[0]}"
        agora = timezone.now()
        registrar(PostColetado(
            source=rede, external_id=f"{PREFIXO}{st.slug}:{rede}:{int(agora.timestamp() * 1000)}:{n}",
            text=texto, author_id=f"sim-{rnd.randint(1, 5000)}", created_at=agora, language="pt",
            kind=Post.Kind.COMMENT if rede == "youtube" else Post.Kind.POST,
            likes=int(rnd.lognormvariate(1.2, 1.1) * (3 if pol == "neg" else 1)),
            parent_video_id=video.id if rede == "youtube" and video else None,
        ), [st.id])

    def detectar(self, st, decorrido):
        for fonte in (None, "bluesky", "youtube"):
            ev, q, l = avaliar(st, fonte=fonte)
            rotulo = fonte or "combinado"
            if ev:
                self.stdout.write(self.style.WARNING(f"[{decorrido:5.0f}s] {rotulo:9} {ev.upper()}: {q.code} índice {q.magnitude:.1f}"))
            elif fonte is None:
                self.stdout.write(f"[{decorrido:5.0f}s] índice atual {l.magnitude:.1f} (z={l.z:.1f}, {l.volume} menções em 15 min)")

    def atualizar_topicos(self, st, fontes):
        from analysis.topicos import descobrir

        for fonte in (None, *fontes):
            try:
                descobrir(st, fonte=fonte)
            except Exception as exc:  # tópico atrasado não pode parar a simulação
                self.stderr.write(f"Tópicos não atualizados ({fonte or 'combinado'}): {exc}")

    def limpar(self):
        posts = list(Post.objects.filter(external_id__startswith=PREFIXO))
        crises = Quake.objects.filter(Q(epicenter__external_id__startswith=PREFIXO)).distinct()
        n_crises = crises.count()
        crises.delete()
        # Tópicos que agruparam posts simulados saem junto; depois recalcula só com os posts reais.
        Topic.objects.filter(posttopic__post__external_id__startswith=PREFIXO).distinct().delete()
        Post.objects.filter(external_id__startswith=PREFIXO).delete()
        recalcular_para_posts(posts)
        for st in Station.objects.filter(id__in={p.station_id for p in posts}):
            self.atualizar_topicos(st, ("bluesky", "youtube"))
        self.stdout.write(self.style.SUCCESS(f"Removidos {len(posts)} posts e {n_crises} crises da simulação."))



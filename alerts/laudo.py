"""
Laudo técnico automático de um abalo: texto gerado por templates a partir
dos números (sem IA externa). Mesmas regras do front (static/js/dados/textos.js).
"""
from django.utils import timezone

MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"]


def classe(m):
    return "microtremor" if m < 2 else "leve" if m < 4 else "moderado" if m < 6 else "forte" if m < 8 else "severo"


def num(x, casas=1):
    return f"{x:.{casas}f}".replace(".", ",")


def pct(x):
    return f"{round(x * 100)}%"


def duracao(delta):
    minutos = round(delta.total_seconds() / 60)
    if minutos < 60:
        return f"{minutos} min"
    h, m = divmod(minutos, 60)
    return f"{h} h {m:02d} min" if m else f"{h} h"


def termos_epicentro(quake, n=3):
    """Termos mais frequentes nos posts do epicentro (sem stopwords nem o nome da marca)."""
    from collections import Counter

    from analysis.preprocessamento import preprocessar

    marca = quake.station.brand_stopwords()
    contagem = Counter()
    for texto, idioma in quake.epicenter.values_list("text", "language"):
        contagem.update(set(preprocessar(texto, idioma, marca).tokens))
    return [t for t, _ in contagem.most_common(n)]


def rotulo_topico(quake):
    """Tópico do abalo; se os tópicos ainda não foram recalculados, usa os termos do epicentro."""
    t = quake.topics.order_by("-volume").first()
    if t:
        return t.label
    termos = termos_epicentro(quake)
    return " · ".join(termos) if termos else None


def gerar(quake):
    """Retorna o laudo em parágrafos (lista de str)."""
    st = quake.station
    ini = timezone.localtime(quake.started_at)
    quando = f"{ini.day} de {MESES[ini.month - 1]}, às {ini:%Hh%M}"
    topico = rotulo_topico(quake)
    puxado = f", puxad{'a' if quake.trigger_metric == 'neg_rate' else 'o'} pelo tópico '{topico}'" if topico else ""

    if quake.trigger_metric == "neg_rate":
        medida = (f"A taxa de menções negativas atingiu {pct(quake.neg_rate_peak)} "
                  f"(média: {pct(quake.neg_rate_baseline)}){puxado}.")
    else:
        medida = (f"O volume chegou a {quake.volume_peak} menções em 15 minutos "
                  f"(média: {num(quake.volume_baseline)}){puxado}.")
    p1 = (f"Abalo de magnitude {num(quake.magnitude)} ({classe(quake.magnitude)}) registrado em {quando} "
          f"na estação {st.name}. {medida} O pico correspondeu a {num(quake.peak_z)} desvios-padrão acima "
          f"da linha de base de 7 dias.")

    reps = list(quake.replicas.all())
    if quake.ended_at:
        p2 = f"O evento durou {duracao(quake.ended_at - quake.started_at)}"
    else:
        p2 = "O evento segue em observação"
    if reps:
        maior = max(r.magnitude for r in reps)
        p2 += f" e foi seguido de {len(reps)} {'réplica' if len(reps) == 1 else 'réplicas'}, a maior de magnitude {num(maior)}."
    else:
        p2 += ", sem réplicas registradas até o momento."

    epic = quake.epicenter.count()
    outros = [t.label for t in quake.topics.order_by("-volume")[1:3]]
    p3 = f"O epicentro reúne {epic} {'post' if epic == 1 else 'posts'} de maior impacto (engajamento × intensidade negativa)."
    if outros:
        p3 += f" Também vibraram os tópicos {' e '.join(repr(o) for o in outros)}."
    p3 += f" Status: {quake.get_status_display()}."
    p3 = fonte_texto(quake) + p3
    return [p1, p2, p3]


NOMES_FONTE = {"bluesky": "Bluesky", "youtube": "YouTube"}


def fonte_texto(quake):
    """Frase sobre a rede de origem: detecção por fonte e/ou fonte dominante."""
    partes = []
    if quake.source:
        partes.append(f"Abalo detectado apenas no {NOMES_FONTE[quake.source]}.")
    dom = quake.dominant_source
    if quake.participation and dom:
        partes.append(f"Fonte dominante: {NOMES_FONTE[dom]} ({pct(quake.participation[dom])} das menções no período).")
    return (" ".join(partes) + " ") if partes else ""


def texto(quake):
    return "\n\n".join(gerar(quake))

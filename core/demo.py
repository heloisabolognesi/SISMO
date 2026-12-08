"""
Dados sintéticos para demonstração (comandos `popular_demo` e `simular`).

Só marcas FICTÍCIAS recebem histórico sintético (`popular_demo`), para nunca
misturar dados inventados com menções reais de marcas reais. O `simular`
pode rodar em qualquer estação: os posts que ele injeta têm `external_id`
começando com "sim:" e podem ser removidos com `simular --limpar`.
"""
import random

# Perfil de volume por hora do dia (0 h a 23 h), relativo ao pico.
PERFIL_DIA = [0.18, 0.12, 0.08, 0.06, 0.06, 0.1, 0.22, 0.42, 0.62, 0.72, 0.78, 0.92,
              1.0, 0.95, 0.85, 0.8, 0.82, 0.9, 1.0, 1.05, 1.08, 0.98, 0.72, 0.4]

# Cada tópico: termos (para casar com a estação), probabilidades de polaridade e frases.
ESTACOES_DEMO = [
    {
        "slug": "pao-dourado", "nome": "Pão Dourado", "codigo": "04", "artigo": "a", "setor": "Padarias (fictícia)",
        "termos": ["pão dourado", "paodourado"], "hashtags": ["#paodourado"],
        "volume_hora": {"bluesky": 3.0, "youtube": 0.6},
        "topicos": [
            {"nome": "fila", "prob": (0.1, 0.3, 0.6), "frases": {
                "neg": ["20 min de fila na {marca} às 7h, contratem mais gente", "atendente da {marca} ignorou a fila de novo",
                        "a fila da {marca} hoje estava absurda, desisti do café"],
                "neu": ["a {marca} tá sempre cheia de manhã", "alguém sabe se a {marca} abre cedo no feriado?"],
                "pos": ["mesmo com fila o atendimento da {marca} foi rápido"]}},
            {"nome": "pão de queijo", "prob": (0.75, 0.2, 0.05), "frases": {
                "pos": ["o pão de queijo da {marca} é o melhor da cidade", "café com pão de queijo na {marca}, começo de dia perfeito",
                        "a {marca} acertou demais no pão de queijo recheado"],
                "neu": ["a {marca} vende pão de queijo congelado?"], "neg": ["pão de queijo da {marca} veio frio hoje"]}},
            {"nome": "nova loja", "prob": (0.65, 0.33, 0.02), "frases": {
                "pos": ["a {marca} vai abrir loja no meu bairro!", "fui na inauguração da {marca}, café grátis"],
                "neu": ["onde vai ser a nova loja da {marca}?"], "neg": ["a nova loja da {marca} não tem estacionamento"]}},
        ],
    },
    {
        "slug": "voabem", "nome": "VoaBem", "codigo": "05", "artigo": "a", "setor": "Aviação (fictícia)",
        "termos": ["voabem", "voa bem"], "hashtags": ["#voabem"],
        "volume_hora": {"bluesky": 4.0, "youtube": 1.5},
        "topicos": [
            {"nome": "atraso", "prob": (0.05, 0.2, 0.75), "frases": {
                "neg": ["voo da {marca} atrasado 3 horas e nenhuma informação no portão", "a {marca} cancelou meu voo e remarcou para depois de amanhã",
                        "terceiro atraso seguido com a {marca}, nunca mais", "voo da {marca} atrasado de novo, perdi a conexão"],
                "neu": ["alguém no portão 12 esperando o voo da {marca}?"],
                "pos": ["a {marca} avisou o atraso com antecedência e deu voucher"]}},
            {"nome": "bagagem", "prob": (0.05, 0.15, 0.8), "frases": {
                "neg": ["a {marca} perdeu minha mala e o protocolo não anda", "mala chegou rasgada e a {marca} diz que não é responsabilidade dela",
                        "dois dias sem a bagagem, a {marca} não responde"],
                "neu": ["qual o prazo da {marca} para devolver bagagem extraviada?"],
                "pos": ["acharam minha mala em 24 h, obrigado {marca}"]}},
            {"nome": "milhas", "prob": (0.6, 0.32, 0.08), "frases": {
                "pos": ["promoção da {marca}: nordeste por 299 ida e volta", "troquei milhas da {marca} por passagem, valeu a pena"],
                "neu": ["vale a pena o clube de milhas da {marca}?"], "neg": ["promoção de milhas da {marca} sem nenhuma data disponível"]}},
            {"nome": "tripulação", "prob": (0.7, 0.2, 0.1), "frases": {
                "pos": ["a tripulação da {marca} foi um amor com minha filha", "comissário da {marca} acalmou todo mundo na turbulência"],
                "neu": ["a {marca} mudou o uniforme da tripulação"], "neg": ["comissária da {marca} foi grossa quando pedi água"]}},
        ],
    },
    {
        "slug": "lumen", "nome": "Lumen Telecom", "codigo": "06", "artigo": "a", "setor": "Telecom (fictícia)",
        "termos": ["lumen telecom", "lumen"], "hashtags": ["#lumentelecom"],
        "volume_hora": {"bluesky": 5.0, "youtube": 2.0},
        "topicos": [
            {"nome": "sinal", "prob": (0.05, 0.2, 0.75), "frases": {
                "neg": ["internet da {marca} caiu de novo no meio do trabalho", "sem sinal da {marca} no bairro inteiro desde cedo",
                        "a {marca} está fora do ar e o suporte não atende", "fibra da {marca} oscilando o dia todo"],
                "neu": ["a {marca} está com instabilidade na sua região?"],
                "pos": ["voltou o sinal da {marca}, finalmente"]}},
            {"nome": "fatura", "prob": (0.05, 0.25, 0.7), "frases": {
                "neg": ["a {marca} cobrou duas vezes na fatura deste mês", "fatura da {marca} veio com serviço que eu não contratei",
                        "reajuste abusivo na fatura da {marca}"],
                "neu": ["como pedir a segunda via da fatura da {marca}?"],
                "pos": ["a {marca} estornou a cobrança indevida rapidinho"]}},
            {"nome": "atendimento", "prob": (0.35, 0.25, 0.4), "frases": {
                "pos": ["o atendimento da {marca} resolveu em 5 minutos", "técnico da {marca} foi super educado"],
                "neg": ["1 hora no chat da {marca} para ouvir que não podem fazer nada"],
                "neu": ["o chat da {marca} agora começa com um assistente automático"]}},
            {"nome": "planos", "prob": (0.55, 0.35, 0.1), "frases": {
                "pos": ["o plano novo da {marca} dobrou a velocidade pelo mesmo preço", "promoção da {marca} para quem traz o número valeu a pena"],
                "neu": ["qual o melhor plano da {marca} para home office?"], "neg": ["o plano da {marca} não entrega a velocidade anunciada"]}},
        ],
    },
    {
        "slug": "mercato", "nome": "Mercato", "codigo": "07", "artigo": "o", "setor": "Supermercados (fictícia)",
        "termos": ["mercato", "supermercado mercato"], "hashtags": ["#mercato"],
        "volume_hora": {"bluesky": 3.5, "youtube": 1.0},
        "topicos": [
            {"nome": "preço", "prob": (0.15, 0.3, 0.55), "frases": {
                "neg": ["o preço no caixa do {marca} veio diferente da prateleira", "o {marca} aumentou tudo de novo, absurdo",
                        "cobrança errada no {marca} pela segunda vez"],
                "neu": ["o {marca} tem promoção de quarta?"], "pos": ["o {marca} tem o melhor preço de hortifruti do bairro"]}},
            {"nome": "entrega", "prob": (0.3, 0.3, 0.4), "frases": {
                "neg": ["compra do {marca} chegou faltando itens", "entrega do {marca} atrasou e os congelados derreteram"],
                "neu": ["o {marca} entrega no domingo?"], "pos": ["entrega do {marca} chegou antes do horário, ótimo"]}},
            {"nome": "padaria", "prob": (0.7, 0.25, 0.05), "frases": {
                "pos": ["o pão da padaria do {marca} sai quentinho às 17h", "o bolo de cenoura do {marca} é incrível"],
                "neu": ["que horas sai a fornada no {marca}?"], "neg": ["o pão do {marca} hoje estava murcho"]}},
        ],
    },
]

# Tópicos genéricos para `simular` em estações sem banco próprio (ex.: marcas reais).
TOPICOS_GENERICOS = [
    {"nome": "atendimento", "prob": (0.3, 0.3, 0.4), "frases": {
        "neg": ["o suporte {de_marca} não responde há horas", "atendimento {de_marca} péssimo, ninguém resolve nada",
                "fiquei uma hora esperando o atendimento {de_marca}"],
        "neu": ["alguém sabe o telefone do suporte {de_marca}?"], "pos": ["o atendimento {de_marca} resolveu meu problema rapidinho"]}},
    {"nome": "app", "prob": (0.2, 0.3, 0.5), "frases": {
        "neg": ["o app {de_marca} travou de novo e cobrou duas vezes", "depois da atualização o app {de_marca} não abre mais",
                "erro no pagamento pelo app {de_marca}, que vergonha"],
        "neu": ["mudou o layout do app {de_marca}"], "pos": ["o app {de_marca} ficou bem mais rápido"]}},
    {"nome": "preço", "prob": (0.25, 0.4, 0.35), "frases": {
        "neg": ["o preço {de_marca} subiu de novo, não compensa mais"], "neu": ["o preço {de_marca} mudou esse mês?"],
        "pos": ["promoção {de_marca} hoje está ótima"]}},
]

# Crises passadas do `popular_demo`: (dias atrás, hora de início, duração em h, rede, tópico, multiplicador).
# "ambas" começa numa rede e a outra reage 20 min depois.
CRISES_DEMO = {
    "pao-dourado": [(12, 8, 2, "bluesky", "fila", 6)],
    "voabem": [(20, 18, 3, "ambas", "atraso", 6), (6, 14, 2, "youtube", "bagagem", 8)],
    "lumen": [(25, 20, 3, "ambas", "sinal", 7), (9, 11, 2, "youtube", "fatura", 8), (3, 19, 1, "bluesky", "atendimento", 5)],
    "mercato": [(15, 12, 2, "ambas", "preço", 6)],
}

CONTRACOES = {"o": "do", "a": "da", "os": "dos", "as": "das"}


def topicos_da_estacao(slug):
    for e in ESTACOES_DEMO:
        if e["slug"] == slug:
            return e["topicos"]
    return TOPICOS_GENERICOS


def frase(rnd: random.Random, topico, polaridade, nome, artigo="o"):
    """Texto de um post: frase do tópico com o nome da marca (cai para 'neu' se faltar a polaridade)."""
    opcoes = topico["frases"].get(polaridade) or topico["frases"]["neu"]
    texto = rnd.choice(opcoes).format(marca=nome, de_marca=f"{CONTRACOES.get(artigo, 'do')} {nome}")
    if rnd.random() < 0.15:
        texto += rnd.choice([" sério", " de novo", " kkk", "!!", " 😡" if polaridade == "neg" else " 😍" if polaridade == "pos" else ""])
    return texto


def polaridade(rnd: random.Random, prob):
    x = rnd.random()
    return "pos" if x < prob[0] else "neu" if x < prob[0] + prob[1] else "neg"


def sentimento_sintetico(rnd: random.Random, pol):
    """Probabilidades plausíveis para um rótulo conhecido (usado só no histórico sintético)."""
    forte = 0.6 + rnd.random() * 0.38
    resto = 1 - forte
    a = resto * rnd.random()
    probs = {"pos": a, "neu": resto - a, "neg": 0.0}
    if pol == "pos":
        probs = {"pos": forte, "neu": resto * 0.8, "neg": resto * 0.2}
    elif pol == "neg":
        probs = {"pos": resto * 0.2, "neu": resto * 0.8, "neg": forte}
    else:
        probs = {"pos": resto / 2, "neu": forte, "neg": resto / 2}
    return {k: round(v, 4) for k, v in probs.items()}

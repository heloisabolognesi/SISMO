/**
 * Catálogo do simulador: estações (marcas), placas (tópicos) e frases.
 *
 * Marcas reais (iFood, Nubank, Correios) e fictícias (Pão Dourado, VoaBem).
 * Os textos são sintéticos, escritos para soar como posts e comentários reais
 * em português brasileiro. Usado só pelo modo simulado do front.
 */

const P = (pos, neu, neg) => ({ pos, neu, neg });

export const ESTACOES = [
  {
    slug: "ifood", nome: "iFood", artigo: "o", codigo: "01", setor: "Delivery",
    termos: ["ifood", "i food", "entregador ifood"], hashtags: ["#ifood", "#ifoodbr"],
    handles: ["ifood.com.br"], canais: ["UC-sim-ifood-oficial"], videos: ["vid-sim-ifood-0412"],
    idiomas: ["pt"], ativa: true, sensibilidade: 2.5, cooldown: 45,
    volumeHora: 180, negBase: 0.31,
    placas: [
      { id: "ifood-atraso", nome: "atraso na entrega", termos: ["entrega", "atraso", "pedido"], prob: P(0.05, 0.15, 0.8), peso: 3.2, tendencia: 0.9,
        hashtags: ["#ifoodatrasado"],
        frases: {
          neg: ["pedido saiu às {h} e até agora nada, entregador parado no mapa faz {min} min", "terceira vez essa semana que o ifood atrasa mais de uma hora, comida chegou fria", "o app diz 'chegando' há {min} minutos. chegando onde??", "cancelaram meu pedido depois de 50 min de espera e o reembolso vem em 'até 7 dias'"],
          neu: ["alguém sabe se o ifood tá com instabilidade na região de {cidade}? pedido parado", "previsão de entrega pulou de 30 pra {min} min do nada"],
          pos: ["chegou antes do previsto, raro mas aconteceu"],
        } },
      { id: "ifood-cupom", nome: "cupons e promoções", termos: ["cupom", "desconto", "app"], prob: P(0.62, 0.28, 0.1), peso: 2.1, tendencia: 0.2,
        hashtags: ["#cupomifood"],
        frases: {
          pos: ["cupom de R$ {valor} no ifood hoje, corre", "a promoção de terça do ifood salvou meu almoço", "frete grátis + cupom, ifood acertou essa"],
          neu: ["alguém tem cupom do ifood que ainda funciona?", "o cupom só vale acima de R$ {valor2}, né"],
          neg: ["cupom 'expirou' na hora de fechar o pedido, ifood sendo ifood"],
        } },
      { id: "ifood-entregador", nome: "repasse aos entregadores", termos: ["entregador", "taxa", "repasse"], prob: P(0.12, 0.38, 0.5), peso: 1.6, tendencia: 0.5,
        hashtags: ["#brequedosapps", "#entregadores"],
        frases: {
          neg: ["entregador rodou {km} km pra ganhar R$ {valor}, a conta não fecha", "taxa de entrega subiu pro cliente e o repasse pro entregador caiu, quem fica com a diferença?"],
          neu: ["matéria sobre a nova regra de repasse do ifood para entregadores em {cidade}", "sindicato dos entregadores marcou reunião com o ifood pra quinta"],
          pos: ["o entregador de hoje foi super educado, dei gorjeta pelo app"],
        } },
      { id: "ifood-app", nome: "bugs no aplicativo", termos: ["app", "atualização", "erro"], prob: P(0.08, 0.27, 0.65), peso: 1.3, tendencia: -0.2,
        hashtags: ["#ifoodfora"],
        frases: {
          neg: ["depois da atualização o app do ifood não abre mais no meu android", "erro no pagamento via pix, cobrou duas vezes", "app travando na tela do carrinho desde ontem"],
          neu: ["nova versão do app do ifood mudou o lugar do histórico de pedidos"],
          pos: ["a nova tela de acompanhamento ficou bem mais clara"],
        } },
      { id: "ifood-restaurante", nome: "qualidade dos restaurantes", termos: ["restaurante", "comida", "pedido"], prob: P(0.45, 0.25, 0.3), peso: 1.4, tendencia: 0.0,
        hashtags: ["#delivery"],
        frases: {
          pos: ["achei um restaurante japonês incrível no ifood, nota 4.9 merecida", "pedi pela primeira vez naquele árabe e veio muito bem embalado"],
          neu: ["qual restaurante vocês pedem no ifood em {cidade}?"],
          neg: ["veio faltando item e o restaurante não responde no chat"],
        } },
    ],
  },
  {
    slug: "nubank", nome: "Nubank", artigo: "o", codigo: "02", setor: "Banco digital",
    termos: ["nubank", "nu bank", "roxinho"], hashtags: ["#nubank"],
    handles: ["nubank.com.br"], canais: ["UC-sim-nubank"], videos: [],
    idiomas: ["pt"], ativa: true, sensibilidade: 2.8, cooldown: 60,
    volumeHora: 140, negBase: 0.26,
    placas: [
      { id: "nu-pix", nome: "Pix fora do ar", termos: ["pix", "app", "instabilidade"], prob: P(0.04, 0.2, 0.76), peso: 2.4, tendencia: 0.7,
        hashtags: ["#nubankfora"],
        frases: {
          neg: ["pix do nubank não sai desde {h}, tô no mercado passando vergonha", "app do nubank fora do ar de novo, ninguém consegue transferir", "fiz um pix, saiu da conta e não chegou. suporte diz 'aguarde'"],
          neu: ["nubank confirmou instabilidade no pix, diz que normaliza em breve"],
          pos: ["voltou! pix do nubank funcionando de novo"],
        } },
      { id: "nu-limite", nome: "aumento de limite", termos: ["limite", "cartão", "crédito"], prob: P(0.58, 0.27, 0.15), peso: 2.0, tendencia: 0.1,
        hashtags: ["#limitenubank"],
        frases: {
          pos: ["nubank aumentou meu limite sem eu pedir, obrigado roxinho", "finalmente o limite subiu pra R$ {valor3}"],
          neu: ["quanto tempo vocês levaram pra ter aumento de limite no nubank?"],
          neg: ["há 2 anos pedindo aumento e o nubank sempre nega"],
        } },
      { id: "nu-atendimento", nome: "atendimento no chat", termos: ["atendimento", "chat", "app"], prob: P(0.4, 0.2, 0.4), peso: 1.4, tendencia: 0.0,
        hashtags: [],
        frases: {
          pos: ["atendimento do nubank resolveu em 5 minutos, nota 10", "a atendente do chat foi muito paciente comigo"],
          neg: ["fiquei {min} min no chat do nubank pra ouvir que não podem fazer nada"],
          neu: ["o chat do nubank agora começa com um assistente automático"],
        } },
      { id: "nu-caixinha", nome: "rendimento das caixinhas", termos: ["caixinha", "rendimento", "cdi"], prob: P(0.5, 0.4, 0.1), peso: 1.2, tendencia: 0.3,
        hashtags: ["#investimentos"],
        frases: {
          pos: ["caixinha do nubank rendendo 100% do cdi, melhor que poupança", "juntei R$ {valor3} na caixinha esse ano"],
          neu: ["caixinha do nubank ou tesouro selic pra reserva de emergência?"],
          neg: ["rendimento da caixinha caiu e ninguém avisou"],
        } },
      { id: "nu-golpe", nome: "golpes e segurança", termos: ["golpe", "segurança", "atendimento"], prob: P(0.08, 0.32, 0.6), peso: 1.0, tendencia: 0.4,
        hashtags: ["#golpe"],
        frases: {
          neg: ["caí num golpe da falsa central do nubank, levaram R$ {valor3}", "nubank bloqueou minha conta por 'segurança' e não desbloqueia"],
          neu: ["alerta: tão mandando sms falso em nome do nubank em {cidade}"],
          pos: ["o nubank detectou a compra estranha e bloqueou na hora, salvou"],
        } },
    ],
  },
  {
    slug: "correios", nome: "Correios", artigo: "os", codigo: "03", setor: "Logística",
    termos: ["correios", "sedex"], hashtags: ["#correios"],
    handles: [], canais: ["UC-sim-correios"], videos: [],
    idiomas: ["pt"], ativa: true, sensibilidade: 2.5, cooldown: 60,
    volumeHora: 95, negBase: 0.42,
    placas: [
      { id: "cor-rastreio", nome: "encomenda parada", termos: ["encomenda", "rastreio", "parada"], prob: P(0.05, 0.25, 0.7), peso: 2.6, tendencia: 0.4,
        hashtags: ["#cademinhaencomenda"],
        frases: {
          neg: ["minha encomenda tá 'em trânsito' há {dias} dias em curitiba", "rastreio dos correios não atualiza desde semana passada", "objeto 'não entregue, destinatário ausente' e eu estava em casa o dia todo"],
          neu: ["alguém sabe quanto tempo demora a fiscalização aduaneira nos correios?"],
          pos: ["chegou! depois de {dias} dias, mas chegou"],
        } },
      { id: "cor-taxa", nome: "taxa de importação", termos: ["taxa", "importação", "imposto"], prob: P(0.03, 0.27, 0.7), peso: 1.6, tendencia: 0.6,
        hashtags: ["#taxadasblusinhas"],
        frases: {
          neg: ["taxa de R$ {valor} numa blusinha de R$ 40, os correios tão de brincadeira", "paguei a taxa e a encomenda continua retida"],
          neu: ["como funciona o pagamento da taxa de importação pelo site dos correios?"],
          pos: [],
        } },
      { id: "cor-sedex", nome: "Sedex rápido", termos: ["sedex", "entrega", "encomenda"], prob: P(0.66, 0.24, 0.1), peso: 1.0, tendencia: 0.0,
        hashtags: [],
        frases: {
          pos: ["sedex chegou em 1 dia de sp pra {cidade}, impressionado", "os correios da minha cidade são rápidos demais"],
          neu: ["sedex 10 ainda existe?"],
          neg: ["paguei sedex e demorou igual pac"],
        } },
      { id: "cor-agencia", nome: "filas nas agências", termos: ["agência", "fila", "taxa"], prob: P(0.08, 0.32, 0.6), peso: 1.2, tendencia: 0.2,
        hashtags: ["#grevecorreios"],
        frases: {
          neg: ["fila de 1h na agência dos correios do centro, só um guichê aberto", "agência fechada sem aviso no horário comercial"],
          neu: ["funcionários dos correios discutem greve em assembleia nesta semana"],
          pos: ["atendente da agência foi super prestativa"],
        } },
    ],
  },
  {
    slug: "pao-dourado", nome: "Pão Dourado", artigo: "a", codigo: "04", setor: "Padarias (fictícia)",
    termos: ["pão dourado", "paodourado"], hashtags: ["#paodourado"],
    handles: ["paodourado.bsky.social"], canais: [], videos: ["vid-sim-pd-inauguracao"],
    idiomas: ["pt"], ativa: true, sensibilidade: 2.2, cooldown: 30,
    volumeHora: 38, negBase: 0.18,
    placas: [
      { id: "pd-paodequeijo", nome: "pão de queijo", termos: ["pão de queijo", "café", "lanche"], prob: P(0.78, 0.17, 0.05), peso: 2.2, tendencia: 0.1,
        hashtags: ["#paodequeijo"],
        frases: {
          pos: ["o pão de queijo da pão dourado é o melhor da cidade, sem discussão", "café + pão de queijo na pão dourado, começo de dia perfeito"],
          neu: ["pão dourado abre que horas no domingo?"],
          neg: ["pão de queijo veio frio hoje"],
        } },
      { id: "pd-fila", nome: "fila no balcão", termos: ["fila", "atendimento", "café"], prob: P(0.1, 0.3, 0.6), peso: 1.2, tendencia: 0.3,
        hashtags: [],
        frases: {
          neg: ["20 min de fila na pão dourado às 7h, contratem mais gente", "atendente da pão dourado ignorou a fila e atendeu o amigo"],
          neu: ["a pão dourado tá sempre cheia de manhã"],
          pos: ["mesmo cheio o atendimento foi rápido"],
        } },
      { id: "pd-loja", nome: "nova loja", termos: ["loja", "inauguração", "bairro"], prob: P(0.7, 0.28, 0.02), peso: 0.9, tendencia: 1.4,
        hashtags: ["#novaloja"],
        frases: {
          pos: ["a pão dourado vai abrir loja no meu bairro!!", "inauguração da pão dourado com café grátis, fui"],
          neu: ["onde vai ser a nova loja da pão dourado?"],
          neg: [],
        } },
    ],
  },
  {
    slug: "voabem", nome: "VoaBem", artigo: "a", codigo: "05", setor: "Aviação (fictícia)",
    termos: ["voabem", "voa bem"], hashtags: ["#voabem"],
    handles: ["voabem.bsky.social"], canais: ["UC-sim-voabem"], videos: [],
    idiomas: ["pt"], ativa: true, sensibilidade: 2.5, cooldown: 60,
    volumeHora: 70, negBase: 0.35,
    placas: [
      { id: "vb-atraso", nome: "voos atrasados", termos: ["voo", "atraso", "cancelado"], prob: P(0.04, 0.2, 0.76), peso: 2.5, tendencia: 0.5,
        hashtags: ["#voabematrasado"],
        frases: {
          neg: ["voo da voabem pra {cidade} atrasado {h2} horas e nenhuma informação no portão", "cancelaram meu voo e remarcaram pra depois de amanhã, sem hotel", "terceiro atraso seguido com a voabem, nunca mais"],
          neu: ["alguém no portão 12 de guarulhos esperando o voo da voabem?"],
          pos: ["voabem avisou o atraso com antecedência e deu voucher, ponto pra eles"],
        } },
      { id: "vb-bagagem", nome: "bagagem extraviada", termos: ["bagagem", "mala", "extravio"], prob: P(0.03, 0.17, 0.8), peso: 1.4, tendencia: 0.3,
        hashtags: [],
        frases: {
          neg: ["a voabem perdeu minha mala e o protocolo não anda", "mala chegou rasgada, voabem diz que não é responsabilidade deles"],
          neu: ["qual o prazo da voabem pra devolver bagagem extraviada?"],
          pos: ["acharam minha mala em 24h, obrigado voabem"],
        } },
      { id: "vb-milhas", nome: "promoção de milhas", termos: ["milhas", "promoção", "voo"], prob: P(0.6, 0.32, 0.08), peso: 1.3, tendencia: 0.2,
        hashtags: ["#milhas"],
        frases: {
          pos: ["promoção da voabem: {cidade} por R$ {valor2} ida e volta", "troquei milhas da voabem por passagem pra nordeste, valeu a pena"],
          neu: ["vale a pena o clube de milhas da voabem?"],
          neg: ["promoção de milhas sem nenhuma data disponível, propaganda enganosa"],
        } },
      { id: "vb-tripulacao", nome: "tripulação", termos: ["tripulação", "atendimento", "voo"], prob: P(0.7, 0.2, 0.1), peso: 0.9, tendencia: 0.0,
        hashtags: [],
        frases: {
          pos: ["a tripulação da voabem foi um amor com minha filha", "comissário da voabem acalmou todo mundo na turbulência"],
          neu: ["a voabem mudou o uniforme da tripulação"],
          neg: ["comissária foi grossa quando pedi água"],
        } },
    ],
  },
];

export const ABERTURAS = {
  neg: ["", "", "", "sério, ", "gente, ", "de novo: ", "inacreditável, ", "pqp, "],
  pos: ["", "", "", "olha só, ", "amei, ", "gente, "],
  neu: ["", "", "", "dúvida: ", "pergunta: ", ""],
};

export const CIDADES = ["São Paulo", "Recife", "Belo Horizonte", "Porto Alegre", "Salvador", "Curitiba", "Fortaleza", "Goiânia", "Manaus", "Campinas", "Florianópolis", "Belém"];

export const VIDEOS_YT = {
  ifood: ["TESTEI O IFOOD POR 7 DIAS", "Quanto ganha um entregador de app em 2026", "iFood vs concorrentes: qual entrega mais rápido?"],
  nubank: ["Vale a pena a caixinha do Nubank?", "Nubank: o que mudou no app", "Como aumentar o limite do cartão"],
  correios: ["Taxa dos Correios: como pagar", "Minha encomenda sumiu nos Correios", "Rastreio parado: o que fazer"],
  "pao-dourado": ["Inauguração Pão Dourado | vlog", "O melhor pão de queijo da cidade?"],
  voabem: ["VoaBem cancelou meu voo", "Review VoaBem classe econômica", "Promoção de milhas VoaBem vale?"],
};

export function estacaoPorSlug(slug) {
  return ESTACOES.find((e) => e.slug === slug) || ESTACOES[0];
}

/**
 * Simulador de dados do SISMO (modo demonstração do front).
 *
 * - historico(slug): 30 dias determinísticos (mesma semente no mesmo dia),
 *   com sazonalidade diária, tendências e abalos passados.
 * - conectar(slug): fluxo ao vivo com a MESMA interface de eventos que o
 *   WebSocket real vai ter (post.novo, metricas.tick, abalo.novo,
 *   abalo.atualizado). Provoca um abalo a cada ~2 minutos.
 *
 * Magnitude (mesma fórmula do back-end):  M = min(10, 2,6 · ln(1 + z)),  z > 0
 *   z = 1 → 1,8   z = 3 → 3,6   z = 6 → 5,1   z = 12 → 6,7   z = 45 → 10
 */
import { ABERTURAS, CIDADES, ESTACOES, VIDEOS_YT, estacaoPorSlug } from "./catalogo.js";

export const HORA = 3600e3;
export const DIA = 24 * HORA;
export const magnitudeDeZ = (z) => (z <= 0 ? 0 : Math.min(10, 2.6 * Math.log(1 + z)));

// --- Aleatoriedade ---------------------------------------------------------
export function semente(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hashTexto(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
const escolher = (r, arr) => arr[Math.floor(r() * arr.length)];
function escolherPeso(r, itens, peso) {
  const total = itens.reduce((s, it) => s + peso(it), 0);
  let x = r() * total;
  for (const it of itens) { x -= peso(it); if (x <= 0) return it; }
  return itens[itens.length - 1];
}
const gauss = (r) => Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r());

// --- Geração de posts ------------------------------------------------------
let contadorPosts = 0;

function preencher(tpl, r) {
  return tpl.replace(/\{(\w+)\}/g, (_, k) => {
    switch (k) {
      case "min": return String(25 + Math.floor(r() * 70));
      case "h": { const d = new Date(Date.now() - (40 + r() * 80) * 60e3); return `${d.getHours()}h${String(d.getMinutes()).padStart(2, "0")}`; }
      case "h2": return String(2 + Math.floor(r() * 5));
      case "cidade": return escolher(r, CIDADES);
      case "valor": return String(6 + Math.floor(r() * 40));
      case "valor2": return String(30 + Math.floor(r() * 9) * 10);
      case "valor3": return (500 + Math.floor(r() * 95) * 100).toLocaleString("pt-BR");
      case "km": return String(4 + Math.floor(r() * 14));
      case "dias": return String(7 + Math.floor(r() * 30));
      default: return "";
    }
  });
}

function hexa(r, n = 64) {
  let s = "";
  for (let i = 0; i < n; i++) s += "0123456789abcdef"[Math.floor(r() * 16)];
  return s;
}

export function gerarPost(est, r, t, opcoes = {}) {
  const placa = opcoes.placa || escolherPeso(r, est.placas, (p) => p.peso);
  let pol = opcoes.polaridade;
  if (!pol) { const x = r(); pol = x < placa.prob.neg ? "neg" : x < placa.prob.neg + placa.prob.neu ? "neu" : "pos"; }
  let frases = placa.frases[pol];
  if (!frases || !frases.length) { pol = "neu"; frases = placa.frases.neu; }

  let texto = escolher(r, ABERTURAS[pol]) + preencher(escolher(r, frases), r);
  if (r() < 0.3) texto += " " + escolher(r, [...placa.hashtags, ...est.hashtags].filter(Boolean).concat([est.hashtags[0]]));

  const temYT = est.canais.length + est.videos.length > 0;
  const fonte = temYT && r() < 0.3 ? "youtube" : "bluesky";
  const tipo = fonte === "youtube" ? "comentario" : r() < 0.25 ? "reply" : "post";

  const base = pol === "neu" ? (r() - 0.5) * 0.3 : 0.25 + 0.7 * r();
  const score = pol === "neg" ? -base : base;
  const pPos = pol === "pos" ? 0.5 + base / 2 : pol === "neu" ? 0.12 : 0.04;
  const pNeg = pol === "neg" ? 0.5 + base / 2 : pol === "neu" ? 0.1 : 0.04;

  const boost = opcoes.engajamento || 1;
  const likes = Math.max(0, Math.floor((Math.exp(r() * r() * 6.2) - 1) * boost));
  const reposts = Math.floor(likes * 0.25 * r());
  const replies = Math.floor(likes * 0.12 * r() + r() * 2);
  const peso = 1 + Math.log1p(likes + 2 * reposts) / 3;

  return {
    id: `${fonte}:${t}:${++contadorPosts}`,
    estacao: est.slug,
    fonte, tipo, texto, idioma: "pt",
    autor: hexa(r),
    criado: t,
    likes, reposts, replies,
    views: null,
    video: fonte === "youtube" ? escolher(r, VIDEOS_YT[est.slug] || ["vídeo"]) : null,
    placa: placa.id,
    sentimento: { rotulo: pol, score, probs: { pos: pPos, neu: Math.max(0, 1 - pPos - pNeg), neg: pNeg } },
    peso,
    amplitude: Math.min(1, Math.abs(score) * peso / 2.4),
    impacto: Math.abs(score) * peso,
  };
}

// --- Histórico determinístico ---------------------------------------------
const PERFIL_DIA = [0.18, 0.12, 0.08, 0.06, 0.06, 0.1, 0.22, 0.42, 0.62, 0.72, 0.78, 0.92,
  1.0, 0.95, 0.85, 0.8, 0.82, 0.9, 1.0, 1.05, 1.08, 0.98, 0.72, 0.4];

const cacheHist = new Map();

export function historico(slug, agora = Date.now()) {
  const est = estacaoPorSlug(slug);
  const horaAtual = Math.floor(agora / HORA) * HORA;
  const chave = `${est.slug}:${horaAtual}`;
  if (cacheHist.has(chave)) return cacheHist.get(chave);

  const diaIdx = Math.floor(agora / DIA);
  const r = semente(hashTexto(est.slug) ^ diaIdx);
  const N = 30 * 24;
  const inicio = horaAtual - (N - 1) * HORA;
  const negEsperado = taxaNegEsperada(est);

  // 1. Série-base por hora (sem abalos)
  const horas = [];
  for (let i = 0; i < N; i++) {
    const t = inicio + i * HORA;
    const d = new Date(t);
    const fds = d.getDay() === 0 || d.getDay() === 6;
    const semanal = est.slug === "ifood" ? (fds ? 1.2 : 1) : fds ? 0.85 : 1;
    const tendencia = 1 + 0.12 * Math.sin(i / (24 * 6.5) + hashTexto(est.slug) % 7);
    const ruido = Math.exp(gauss(r) * 0.16);
    const esperado = est.volumeHora * PERFIL_DIA[d.getHours()] * semanal * tendencia;
    const vol = esperado * ruido;
    const neg = Math.min(0.95, Math.max(0.03, negEsperado + gauss(r) * 0.035));
    horas.push({ t, esperado, vol, neg, abalo: null });
  }

  // 2. Abalos passados
  const abalos = [];
  const qtd = 3 + Math.floor(r() * 3);
  const ocupado = new Set();
  const negativas = placasNegativas(est);
  const marcar = (h0, dur, amp, negPico, placa, idx, status) => {
    for (let k = -2; k < dur + 6; k++) ocupado.add(h0 + k);
    const replicas = [];
    for (let k = 0; k < dur; k++) {
      const f = k === 0 ? 1 : Math.exp(-k / (dur * 0.7));
      const h = horas[h0 + k]; if (!h) continue;
      h.vol = h.esperado * (1 + (amp - 1) * f);
      h.neg = negEsperado + (negPico - negEsperado) * f;
      h.abalo = idx;
    }
    const nRep = Math.floor(r() * 3);
    for (let j = 0; j < nRep; j++) {
      const hr = h0 + dur + 1 + Math.floor(r() * 4);
      const h = horas[hr]; if (!h) continue;
      const ampR = 1 + (amp - 1) * (0.25 + r() * 0.25);
      h.vol = h.esperado * ampR; h.neg = Math.max(h.neg, negEsperado + (negPico - negEsperado) * 0.5);
      replicas.push({ t: h.t, magnitude: magnitudeDeZ((ampR - 1) / 0.35) });
    }
    const zVol = (amp - 1) / 0.35;
    const zNeg = (negPico - negEsperado) / 0.07;
    const z = Math.max(zVol, zNeg);
    const t0 = horas[h0].t + Math.floor(r() * 40) * 60e3;
    const ab = {
      id: `AB-${est.codigo}-${new Date(t0).toISOString().slice(2, 10).replace(/-/g, "")}-${String(idx + 1).padStart(2, "0")}`,
      estacao: est.slug, estacaoNome: est.nome,
      inicio: t0,
      fim: status === "encerrado" ? t0 + dur * HORA + Math.floor(r() * 50) * 60e3 : null,
      duracaoH: dur,
      magnitude: Math.round(magnitudeDeZ(z) * 10) / 10,
      zpico: Math.round(z * 10) / 10,
      metrica: zNeg > zVol ? "taxa de negativos" : "volume",
      status, placa: placa.id, placaNome: placa.nome, placaTermos: placa.termos,
      negPico, negMedia: negEsperado, volPico: Math.round(horas[h0].vol), volMedia: Math.round(horas[h0].esperado),
      replicas,
    };
    abalos.push(ab);
  };
  for (let a = 0; a < qtd; a++) {
    let h0, tentativas = 0;
    do { h0 = 30 + Math.floor(r() * (N - 60)); tentativas++; } while ((ocupado.has(h0) || PERFIL_DIA[new Date(horas[h0].t).getHours()] < 0.5) && tentativas < 50);
    marcar(h0, 1 + Math.floor(r() * 4), 2 + r() * 4.5, 0.55 + r() * 0.3, escolher(r, negativas), abalos.length, "encerrado");
  }
  // Um abalo recente em monitoramento em algumas estações (dá vida à tela de abalos).
  if (["ifood", "correios"].includes(est.slug)) {
    marcar(N - 4, 2, 3.2 + r() * 2, 0.7, negativas[0], abalos.length, "monitorando");
  }
  abalos.sort((a, b) => b.inicio - a.inicio);

  // 3. Placas (tópicos): série diária, crescimento e sentimento médio.
  const dias = [];
  for (let d = 0; d < 30; d++) {
    const fatia = horas.slice(d * 24, d * 24 + 24);
    dias.push({
      t: fatia[0].t,
      vol: fatia.reduce((s, h) => s + h.vol, 0),
      neg: fatia.reduce((s, h) => s + h.vol * h.neg, 0),
    });
  }
  const somaPeso = est.placas.reduce((s, p) => s + p.peso, 0);
  const placas = est.placas.map((p) => {
    const serie = dias.map((d, i) => {
      const crescimento = 1 + p.tendencia * Math.max(0, (i - 22) / 7) ** 1.5;
      const choque = abalos.some((a) => a.placa === p.id && Math.abs(a.inicio - d.t) < DIA) ? 2.4 : 1;
      return d.vol * (p.peso / somaPeso) * crescimento * choque * Math.exp(gauss(r) * 0.12);
    });
    const vol24 = serie[29];
    const media7 = serie.slice(22, 29).reduce((s, v) => s + v, 0) / 7;
    const sentimento = Math.max(-1, Math.min(1, p.prob.pos - p.prob.neg + gauss(r) * 0.05));
    return {
      id: p.id, nome: p.nome, termos: p.termos, rotulo: p.termos.join(" · "),
      serie, volume: Math.round(vol24), media7: Math.round(media7),
      crescimento: (vol24 + 20) / (media7 + 20) - 1,
      sentimento, hashtags: p.hashtags,
      exemplos: [0, 1, 2].map((k) => gerarPost(est, r, agora - (k + 1) * 37 * 60e3, { placa: p })),
    };
  });

  // 4. Hashtags em ascensão (crescimento vs. média histórica, suavizado).
  const tags = new Map();
  for (const p of placas) {
    for (const tag of [...p.hashtags, ...est.hashtags]) {
      const atual = (tags.get(tag)?.atual || 0) + p.volume * (0.05 + r() * 0.08);
      const media = (tags.get(tag)?.media || 0) + p.media7 * (0.05 + r() * 0.07);
      tags.set(tag, { tag, atual, media });
    }
  }
  const hashtags = [...tags.values()]
    .map((h) => ({ ...h, atual: Math.round(h.atual), media: Math.round(h.media), crescimento: (h.atual + 5) / (h.media + 5) - 1 }))
    .sort((a, b) => b.crescimento - a.crescimento);

  // 5. Composição das últimas 24h.
  const ult = horas.slice(-24);
  const vol24 = ult.reduce((s, h) => s + h.vol, 0);
  const neg24 = ult.reduce((s, h) => s + h.vol * h.neg, 0) / vol24;
  const pos24 = (1 - neg24) * 0.52;
  const composicao = { pos: pos24, neu: 1 - neg24 - pos24, neg: neg24, volume: Math.round(vol24) };

  const resultado = { estacao: est, horas, dias, abalos, placas, hashtags, composicao, negEsperado };
  cacheHist.set(chave, resultado);
  return resultado;
}

export function taxaNegEsperada(est) {
  const tot = est.placas.reduce((s, p) => s + p.peso, 0);
  return est.placas.reduce((s, p) => s + p.peso * p.prob.neg, 0) / tot;
}

export function todosAbalos(agora = Date.now()) {
  return ESTACOES.flatMap((e) => historico(e.slug, agora).abalos).sort((a, b) => b.inicio - a.inicio);
}

export function abaloPorId(id) {
  return todosAbalos().find((a) => a.id === id) || null;
}

/** Curva do abalo em janelas de 5 min, com linha de base e réplicas. */
export function curvaAbalo(ab) {
  const r = semente(hashTexto(ab.id));
  const passo = 5 * 60e3;
  const ini = ab.inicio - 2 * HORA;
  const fim = (ab.fim || Date.now()) + 4 * HORA;
  const base = ab.volMedia / 12;
  const pontos = [];
  for (let t = ini; t <= Math.min(fim, Date.now()); t += passo) {
    const dt = (t - ab.inicio) / HORA;
    let f = dt < 0 ? 0 : dt < 0.25 ? dt / 0.25 : Math.exp(-(dt - 0.25) / Math.max(0.6, ab.duracaoH * 0.55));
    for (const rep of ab.replicas) {
      const dr = (t - rep.t) / HORA;
      if (dr > -0.1 && dr < 0.8) f = Math.max(f, (rep.magnitude / ab.magnitude) * 0.55 * Math.exp(-Math.abs(dr - 0.1) / 0.18));
    }
    const amp = (ab.volPico / ab.volMedia - 1);
    pontos.push({
      t,
      vol: base * (1 + amp * f) * Math.exp(gauss(r) * 0.1),
      neg: ab.negMedia + (ab.negPico - ab.negMedia) * f + gauss(r) * 0.02,
    });
  }
  return { pontos, base, limite: base * (1 + 0.35 * estacaoPorSlug(ab.estacao).sensibilidade) };
}

/** Posts do epicentro, ordenados por impacto (engajamento × intensidade). */
export function epicentro(ab, n = 10) {
  const est = estacaoPorSlug(ab.estacao);
  const r = semente(hashTexto(ab.id) ^ 77);
  const placa = est.placas.find((p) => p.id === ab.placa);
  const posts = [];
  for (let i = 0; i < n; i++) {
    const t = ab.inicio + Math.floor(r() * 35) * 60e3;
    posts.push(gerarPost(est, r, t, { placa: r() < 0.8 ? placa : undefined, polaridade: "neg", engajamento: 3 + r() * 6 }));
  }
  return posts.sort((a, b) => b.impacto - a.impacto);
}

/** Tópicos envolvidos no abalo, com participação. */
export function topicosDoAbalo(ab) {
  const est = estacaoPorSlug(ab.estacao);
  const r = semente(hashTexto(ab.id) ^ 991);
  const lista = est.placas.map((p) => ({ nome: p.nome, termos: p.termos, peso: p.id === ab.placa ? 6 + r() * 3 : p.prob.neg * (0.5 + r()) }));
  const tot = lista.reduce((s, x) => s + x.peso, 0);
  return lista.map((x) => ({ ...x, share: x.peso / tot })).sort((a, b) => b.share - a.share);
}

// --- Fluxo ao vivo ---------------------------------------------------------
/**
 * Abre um "canal" simulado. Interface idêntica à do WebSocket real:
 *   const canal = conectar("ifood"); canal.on("post.novo", fn); canal.fechar();
 */
export function conectar(slug, { primeiroAbaloEm = 40e3, intervaloAbalo = 120e3 } = {}) {
  const est = estacaoPorSlug(slug);
  const r = Math.random;
  const ouvintes = {};
  const timers = new Set();
  const lambda0 = 0.6 + 0.55 * Math.min(1.6, est.volumeHora / 140); // posts/s em regime normal
  const negEsperado = taxaNegEsperada(est);
  const janela = [];
  let surto = null;
  let abalo = null;
  let ultimoFimAbalo = -Infinity;
  let calmoDesde = null;
  let fechado = false;

  const api = {
    estacao: est,
    recentes: [],
    on(tipo, fn) { (ouvintes[tipo] ||= []).push(fn); return api; },
    fechar() { fechado = true; timers.forEach(clearTimeout); timers.clear(); },
    get abalo() { return abalo; },
    provocarAbalo() { iniciarSurto(); },
  };
  const emitir = (tipo, dados) => (ouvintes[tipo] || []).forEach((fn) => fn(dados));
  const agendar = (fn, ms) => { const id = setTimeout(() => { timers.delete(id); if (!fechado) fn(); }, ms); timers.add(id); };

  // Pré-carga: últimos 4 minutos em regime normal.
  const agora = Date.now();
  for (let t = agora - 240e3; t < agora; t += (-Math.log(r()) / lambda0) * 1000) {
    const p = gerarPost(est, r, Math.round(t));
    api.recentes.push(p); janela.push(p);
  }

  function proximoPost() {
    const lambda = lambda0 * (surto && Date.now() < surto.fim ? surto.mult : 1);
    agendar(() => {
      const emSurto = surto && Date.now() < surto.fim;
      const p = emSurto && r() < surto.negProb
        ? gerarPost(est, r, Date.now(), { placa: surto.placa, polaridade: "neg", engajamento: 1.5 })
        : gerarPost(est, r, Date.now());
      janela.push(p);
      emitir("post.novo", p);
      proximoPost();
    }, (-Math.log(r()) / lambda) * 1000);
  }

  function iniciarSurto(mult = 2.2 + r() * 1.8, dur = 18e3 + r() * 10e3, replica = false) {
    const negativas = placasNegativas(est);
    surto = { fim: Date.now() + dur, mult, negProb: replica ? 0.7 : 0.84, placa: surto?.placa && replica ? surto.placa : escolher(r, negativas) };
    if (!replica) {
      const nRep = 1 + Math.floor(r() * 2);
      let atraso = dur + 8e3;
      for (let i = 0; i < nRep; i++) {
        atraso += 6e3 + r() * 14e3;
        agendar(() => iniciarSurto(1.8 + r() * 0.6, 5e3 + r() * 4e3, true), atraso);
      }
    }
  }

  function tick() {
    const t = Date.now();
    while (janela.length && janela[0].criado < t - 300e3) janela.shift();
    const ultimos = janela.filter((p) => p.criado >= t - 60e3);
    const n = ultimos.length;
    const negN = ultimos.filter((p) => p.sentimento.rotulo === "neg").length;
    const posN = ultimos.filter((p) => p.sentimento.rotulo === "pos").length;
    const esperado = lambda0 * 60;
    const zVol = (n - esperado) / (Math.sqrt(esperado) * 1.3);
    const taxaNeg = n ? negN / n : 0;
    const zNeg = n >= 10 ? (taxaNeg - negEsperado) / Math.max(0.045, Math.sqrt((negEsperado * (1 - negEsperado)) / n)) : 0;
    const z = Math.max(zVol, zNeg);
    const magnitude = magnitudeDeZ(z);

    // Detector (mesma lógica do back-end, com tempos comprimidos).
    if (z >= est.sensibilidade) {
      calmoDesde = null;
      if (!abalo && t - ultimoFimAbalo > 15e3) {
        const epic = ultimos.filter((p) => p.sentimento.rotulo === "neg").sort((a, b) => b.impacto - a.impacto).slice(0, 5);
        const placa = est.placas.find((p) => p.id === surto?.placa) || est.placas[0];
        abalo = {
          id: `AB-${est.codigo}-AO-VIVO-${String(t).slice(-5)}`, estacao: est.slug, estacaoNome: est.nome,
          inicio: t, fim: null, magnitude, zpico: z, metrica: zNeg > zVol ? "taxa de negativos" : "volume",
          status: "ativo", placa: placa.id, placaNome: placa.nome, placaTermos: placa.termos,
          negPico: taxaNeg, negMedia: negEsperado, replicas: [], epicentro: epic,
        };
        emitir("abalo.novo", { ...abalo });
      } else if (abalo) {
        if (abalo.status === "monitorando") {
          abalo.replicas.push({ t, magnitude });
          abalo.status = "ativo";
          emitir("abalo.atualizado", { ...abalo, evento: "replica" });
        } else if (magnitude > abalo.magnitude) {
          Object.assign(abalo, { magnitude, zpico: z, negPico: Math.max(abalo.negPico, taxaNeg) });
          emitir("abalo.atualizado", { ...abalo, evento: "intensificou" });
        }
      }
    } else if (abalo) {
      if (z < 1 && abalo.status === "ativo") {
        abalo.status = "monitorando"; calmoDesde = t;
        emitir("abalo.atualizado", { ...abalo, evento: "monitorando" });
      } else if (abalo.status === "monitorando" && calmoDesde && t - calmoDesde > 35e3) {
        abalo.status = "encerrado"; abalo.fim = t; ultimoFimAbalo = t;
        emitir("abalo.atualizado", { ...abalo, evento: "encerrado" });
        abalo = null;
      }
    }

    emitir("metricas.tick", {
      t, volume: n, porMinuto: n, taxaNeg, z, magnitude,
      composicao: n ? { pos: posN / n, neu: (n - posN - negN) / n, neg: taxaNeg } : null,
    });
    agendar(tick, 5000);
  }

  function cicloAbalos(espera) {
    agendar(() => { iniciarSurto(); cicloAbalos(intervaloAbalo * (0.85 + r() * 0.3)); }, espera);
  }

  agendar(() => emitir("conexao", { estado: "aberta", modo: "simulador" }), 0);
  proximoPost();
  agendar(tick, 300);
  cicloAbalos(primeiroAbaloEm);
  return api;
}

export { ESTACOES };

/** Placas propensas a abalo (maioria negativa); se não houver, a mais negativa. */
function placasNegativas(est) {
  const lista = est.placas.filter((p) => p.prob.neg > 0.45);
  return lista.length ? lista : [est.placas.slice().sort((a, b) => b.prob.neg - a.prob.neg)[0]];
}

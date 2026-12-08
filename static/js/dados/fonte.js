/**
 * Camada de dados do front. Todas as telas leem por aqui.
 *
 * Dois modos, mesma interface (todas as funções são assíncronas):
 * - "api": dados reais pela API REST (/api/...) e WebSocket (/ws/...).
 * - "simulador": dados sintéticos (static/js/dados/sim.js), reserva para a
 *   apresentação caso alguma API externa falhe. Ativado pelo .env
 *   (SISMO_FONTE_DADOS=simulador) ou pela URL (?fonte=simulador).
 */
import * as sim from "./sim.js";

const meta = (nome) => document.querySelector(`meta[name="${nome}"]`)?.content || "";
const q = new URLSearchParams(location.search);
// ?modo=simulador (forma documentada) ou ?fonte=simulador (legado, mantido).
export const MODO = q.get("modo") === "simulador" || q.get("fonte") === "simulador" || meta("sismo-fonte") === "simulador" ? "simulador" : "api";
export const USUARIO = meta("sismo-usuario");

// --- Canal de eventos (mesma interface para WebSocket e simulador) ---------
class Canal {
  constructor() { this.ouvintes = {}; }
  on(tipo, fn) { (this.ouvintes[tipo] ||= []).push(fn); return this; }
  emitir(tipo, dados) { (this.ouvintes[tipo] || []).forEach((fn) => fn(dados)); }
}

/**
 * WebSocket com reconexão automática (backoff exponencial com teto de 8 s:
 * um painel ao vivo precisa voltar logo depois de uma queda).
 * Emite "conexao" com {estado: "aberta" | "caindo" | "fechada", tentativa}.
 */
class CanalWS extends Canal {
  constructor(caminho) {
    super();
    this.url = `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}${caminho}`;
    this.tentativa = 0;
    this.fechadoPeloUsuario = false;
    setTimeout(() => this.abrir(), 0);
  }
  abrir() {
    this.ws = new WebSocket(this.url);
    this.ws.onopen = () => { this.tentativa = 0; };
    this.ws.onmessage = (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch { return; }
      this.emitir(msg.tipo, msg.dados);
    };
    this.ws.onclose = (ev) => {
      if (this.fechadoPeloUsuario) return;
      if (ev.code === 4404) { this.emitir("conexao", { estado: "fechada", motivo: "estação inexistente" }); return; }
      const espera = Math.min(8000, 1000 * 2 ** this.tentativa) * (0.6 + Math.random() * 0.8);
      this.tentativa += 1;
      this.emitir("conexao", { estado: "caindo", tentativa: this.tentativa, esperaMs: espera });
      this.timer = setTimeout(() => this.abrir(), espera);
    };
  }
  fechar() { this.fechadoPeloUsuario = true; clearTimeout(this.timer); this.ws?.close(); }
}

/** Adapta o canal do simulador à interface do WebSocket (inclui o evento "recentes"). */
function canalSimulado(slug, op) {
  const c = new Canal();
  const s = sim.conectar(slug, op);
  for (const tipo of ["post.novo", "metricas.tick", "abalo.novo", "abalo.atualizado"]) s.on(tipo, (d) => c.emitir(tipo, d));
  setTimeout(() => {
    c.emitir("conexao", { estado: "aberta", modo: "simulador" });
    c.emitir("recentes", s.recentes);
  }, 0);
  c.fechar = () => s.fechar();
  c.provocarAbalo = () => s.provocarAbalo();
  return c;
}

// --- HTTP --------------------------------------------------------------------
export class ErroApi extends Error {
  constructor(status, corpo) {
    super(typeof corpo === "object" ? Object.values(corpo).flat().join(" ") : String(corpo));
    this.status = status;
    this.corpo = corpo;
  }
}

async function api(caminho, { metodo = "GET", corpo } = {}, tentativa = 0) {
  const r = await fetch(`/api/${caminho}`, {
    method: metodo,
    credentials: "same-origin",
    headers: {
      Accept: "application/json",
      ...(corpo ? { "Content-Type": "application/json", "X-CSRFToken": meta("csrf-token") } : {}),
    },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  // Limite de requisições (429): espera o tempo pedido pelo servidor e tenta de novo (até 3 vezes).
  if (r.status === 429 && tentativa < 3) {
    const espera = (Number(r.headers.get("Retry-After")) || 2 ** tentativa) * 1000;
    await new Promise((ok) => setTimeout(ok, Math.min(espera, 15000)));
    return api(caminho, { metodo, corpo }, tentativa + 1);
  }
  const dados = r.status === 204 ? null : await r.json().catch(() => ({ detail: r.statusText }));
  if (!r.ok) throw new ErroApi(r.status, dados);
  return dados;
}

const memo = new Map();
function lembrar(chave, fn, ttl = 30000) {
  const item = memo.get(chave);
  if (item && Date.now() - item.t < ttl) return item.p;
  const p = fn().catch((e) => { memo.delete(chave); throw e; });
  memo.set(chave, { t: Date.now(), p });
  return p;
}

// --- Implementações ----------------------------------------------------------
const viaApi = {
  estacoes: () => lembrar("estacoes", () => api("estacoes/")),
  // `fonte` opcional ("bluesky" | "youtube"); sem ela, combinado (como antes).
  historico: (slug, fonte = null) => lembrar(`hist:${slug}:${fonte || ""}`,
    () => api(`estacoes/${encodeURIComponent(slug)}/historico/${fonte ? `?fonte=${fonte}` : ""}`)),
  abalos: (fonte = null) => lembrar(`abalos:${fonte || ""}`, () => api(`abalos/?dias=30${fonte ? `&fonte=${fonte}` : ""}`)),
  abalo: (codigo) => api(`abalos/${encodeURIComponent(codigo)}/`).catch((e) => { if (e.status === 404) return null; throw e; }),
  status: () => api("status/"),
  conectar: (slug) => new CanalWS(`/ws/estacao/${encodeURIComponent(slug)}/`),
  alertas: () => new CanalWS("/ws/alertas/"),
  async salvarEstacao(valores, slugExistente) {
    memo.clear();
    return slugExistente
      ? api(`estacoes/${encodeURIComponent(slugExistente)}/`, { metodo: "PATCH", corpo: valores })
      : api("estacoes/", { metodo: "POST", corpo: valores });
  },
};

function placasGenericas(slug) {
  const f = (pos, neu, neg) => ({ pos, neu, neg });
  return [
    { id: `${slug}-atend`, nome: "atendimento", termos: ["atendimento", "suporte", "resposta"], prob: f(0.3, 0.3, 0.4), peso: 2, tendencia: 0.2, hashtags: [],
      frases: { pos: ["atendimento excelente, resolveram rápido"], neu: ["alguém sabe o telefone do suporte?"], neg: ["ninguém responde no suporte há dias"] } },
    { id: `${slug}-preco`, nome: "preço", termos: ["preço", "caro", "valor"], prob: f(0.2, 0.4, 0.4), peso: 1.5, tendencia: 0.1, hashtags: [],
      frases: { pos: ["preço justo pelo que entrega"], neu: ["o preço mudou esse mês?"], neg: ["tá caro demais, não compensa mais"] } },
  ];
}

const viaSimulador = {
  estacoes: async () => sim.ESTACOES,
  historico: async (slug) => sim.historico(slug), // o simulador não separa redes
  abalos: async (fonte = null) => (fonte ? [] : sim.todosAbalos()),
  async abalo(id) {
    const ab = sim.abaloPorId(id);
    return ab && { ...ab, curva: { ...sim.curvaAbalo(ab), passoMin: 5 }, epicentro: sim.epicentro(ab), topicos: sim.topicosDoAbalo(ab) };
  },
  status: async () => ({ agora: Date.now(), bluesky: { aoVivo: true, ultimoEvento: Date.now() }, youtube: { ultimaColeta: Math.floor(Date.now() / 1200e3) * 1200e3 } }),
  conectar: (slug, op) => canalSimulado(slug, op),
  alertas: () => null,
  async salvarEstacao(valores, slugExistente) {
    const ests = sim.ESTACOES;
    if (slugExistente) return Object.assign(ests.find((e) => e.slug === slugExistente), valores);
    const nova = { artigo: "a", setor: "Nova estação", volumeHora: 50, negBase: 0.3, placas: placasGenericas(valores.slug), ...valores };
    ests.push(nova);
    return nova;
  },
};

export const dados = MODO === "simulador" ? viaSimulador : viaApi;

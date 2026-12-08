/**
 * Utilitários compartilhados pelas telas do novo front: preparação da tela,
 * formatação, agregações sobre o histórico (hist.horas) e sobre os posts.
 */
import { dados, MODO } from "../dados/fonte.js";
import { int, mag } from "../dados/formato.js";
import { barraFiltros } from "./componentes/filtros.js";
import { definir, obter } from "./estado.js";
import { iniciarShell } from "./shell.js";

export const HORA = 3600e3;
export const DIA = 24 * HORA;
export const $ = (s, el = document) => el.querySelector(s);

export const fmtIndice = (v) => mag(v ?? 0).replace(".", ",");
export const sinal = (v) => { if (v === null || v === undefined || !Number.isFinite(v)) return "—"; const p = Math.round(v * 100); return `${p > 0 ? "+" : p < 0 ? "−" : ""}${Math.abs(p)}%`; };
export const fmtScore = (v) => (Math.abs(v) < 0.005 ? "0,00" : `${v > 0 ? "+" : "−"}${Math.abs(v).toFixed(2).replace(".", ",")}`);
export const classeSent = (v) => (v < -0.15 ? "neg" : v > 0.15 ? "pos" : "neu");
export const engajamento = (p) => (p.likes || 0) + 2 * (p.reposts || 0) + (p.replies || 0);
export const normalizar = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
export const plural = (n, um, varios) => `${int(n)} ${n === 1 ? um : varios}`;

/**
 * Prepara a tela: shell, lista de marcas, marca padrão (aceita o legado
 * ?estacao=) e barra de filtros. `todas` acrescenta a opção "Todas as marcas".
 */
export async function prepararTela({ filtros = {}, todas = false, marcaObrigatoria = true } = {}) {
  iniciarShell();
  const marcas = await dados.estacoes();
  const legado = new URLSearchParams(location.search).get("estacao");
  const opcoes = todas ? [{ slug: "todas", nome: "Todas as marcas" }, ...marcas] : marcas;
  const atual = obter().marca;
  if (marcaObrigatoria && (!atual || !opcoes.some((m) => m.slug === atual))) {
    const escolha = opcoes.some((m) => m.slug === legado) ? legado : opcoes[0]?.slug;
    if (escolha) definir({ marca: escolha });
  }
  if (legado) { const q = new URLSearchParams(location.search); q.delete("estacao"); history.replaceState(null, "", `${location.pathname}${q.toString() ? `?${q}` : ""}`); }
  barraFiltros($("[data-filtros]"), { marcas: opcoes, ...filtros });
  return marcas;
}

/** Posts recentes de uma marca (até 1000, 30 dias), com cache por 60 s. */
const cachePosts = new Map();
export async function postsDaMarca(slug) {
  if (MODO !== "api") return [];
  const c = cachePosts.get(slug);
  if (c && Date.now() - c.t < 60e3) return c.p;
  const p = fetch(`/api/estacoes/${encodeURIComponent(slug)}/recentes/?segundos=${30 * 86400}&limite=1000`)
    .then((r) => r.json()).then((l) => l.slice().reverse());
  cachePosts.set(slug, { t: Date.now(), p });
  return p;
}

export const naJanela = (lista, de, ate, passo = HORA) => lista.filter((h) => h.t + passo > de && h.t <= ate);

/** Soma volume, negativos, positivos, engajamento e índice máximo de um conjunto de horas. */
export function resumo(horas) {
  const vol = horas.reduce((s, h) => s + h.vol, 0);
  const neg = horas.reduce((s, h) => s + h.vol * h.neg, 0);
  const pos = horas.reduce((s, h) => s + h.vol * (h.pos ?? 0), 0);
  return { vol, neg, pos, taxaNeg: vol ? neg / vol : null, score: vol ? (pos - neg) / vol : 0,
    eng: horas.reduce((s, h) => s + (h.eng || 0), 0), indiceMax: horas.reduce((m, h) => Math.max(m, h.indice || 0), 0) };
}

/** hist.horas -> linhas do gráfico empilhado por sentimento. */
export const linhasSentimento = (horas) => horas.map((h) => ({
  t: h.t, neg: h.vol * h.neg, pos: h.vol * (h.pos ?? 0), neu: Math.max(0, h.vol * (1 - h.neg - (h.pos ?? 0))), indice: h.indice ?? 0,
}));

/** Reagrupa horas em blocos maiores (6 h, 1 dia) para períodos longos. */
export function reagrupar(horas, passo) {
  if (passo <= HORA) return horas;
  const mapa = new Map();
  for (const h of horas) {
    // Blocos alinhados ao relógio local (dia começa à meia-noite de Brasília, não de UTC).
    const off = new Date(h.t).getTimezoneOffset() * 60e3;
    const t = Math.floor((h.t - off) / passo) * passo + off;
    const b = mapa.get(t) || { t, vol: 0, negN: 0, posN: 0, eng: 0, indice: 0 };
    b.vol += h.vol; b.negN += h.vol * h.neg; b.posN += h.vol * (h.pos ?? 0); b.eng += h.eng || 0; b.indice = Math.max(b.indice, h.indice || 0);
    mapa.set(t, b);
  }
  return [...mapa.values()].sort((a, b) => a.t - b.t)
    .map((b) => ({ t: b.t, vol: b.vol, neg: b.vol ? b.negN / b.vol : 0, pos: b.vol ? b.posN / b.vol : 0, eng: b.eng, indice: b.indice }));
}

/** Passo de agregação adequado ao intervalo (mantém ~24–120 pontos). */
export const passoPara = (span) => (span <= 2 * DIA ? HORA : span <= 10 * DIA ? 6 * HORA : DIA);

/** Posts -> horas (mesmo formato de hist.horas), dentro de um eixo de referência. */
export function horasDosPosts(lista, eixo) {
  const mapa = new Map();
  for (const p of lista) {
    const t = Math.floor(p.criado / HORA) * HORA;
    const h = mapa.get(t) || { vol: 0, negN: 0, posN: 0, eng: 0 };
    h.vol += 1; h.eng += engajamento(p);
    if (p.sentimento?.rotulo === "neg") h.negN += 1;
    if (p.sentimento?.rotulo === "pos") h.posN += 1;
    mapa.set(t, h);
  }
  return eixo.map((hh) => {
    const h = mapa.get(hh.t);
    return h ? { t: hh.t, vol: h.vol, neg: h.negN / h.vol, pos: h.posN / h.vol, eng: h.eng, indice: hh.indice ?? 0 } : { t: hh.t, vol: 0, neg: 0, pos: 0, eng: 0, indice: hh.indice ?? 0 };
  });
}

/** Post casa com um termo de tópico/hashtag? (sem acento, sem #). */
export const casaTermo = (p, termo) => normalizar(p.texto).includes(normalizar(termo).replace(/^#/, ""));

/**
 * Estimativa de quantas crises o detector teria aberto com o limite `limiteIndice`,
 * a partir do índice por hora: horas consecutivas acima do limite formam uma crise
 * e o cooldown (min) impede abrir outra logo depois.
 */
export function crisesEstimadas(horas, limiteIndice, cooldownMin) {
  let n = 0, fimUltima = -Infinity, dentro = false;
  for (const h of horas) {
    const acima = (h.indice || 0) >= limiteIndice;
    if (acima && !dentro && h.t - fimUltima >= cooldownMin * 60e3) n += 1;
    if (!acima && dentro) fimUltima = h.t;
    dentro = acima;
  }
  return n;
}

// --- Fontes (Bluesky, YouTube, Lado a lado) ----------------------------------------------
export const REDES = ["bluesky", "youtube"];
export const NOME_REDE = { bluesky: "Bluesky", youtube: "YouTube" };
export const SIGLA_REDE = { bluesky: "BSKY", youtube: "YT" };
/** "bluesky" | "youtube" para a API; Combinado e Lado a lado = null (combinado). */
export const fonteApi = (fonte) => (fonte === "bluesky" || fonte === "youtube" ? fonte : null);
export const filtrarFonte = (posts, fonte) => (fonteApi(fonte) ? posts.filter((p) => p.fonte === fonte) : posts);

/**
 * Históricos necessários para a fonte escolhida:
 * - sempre `combinado` (tópicos, crises abertas, médias da marca);
 * - Bluesky/YouTube: `principal` = histórico só daquela rede;
 * - Lado a lado: `bluesky` e `youtube`.
 */
export async function historicosPara(slug, fonte) {
  const combinado = dados.historico(slug);
  if (fonte === "lado") {
    const [c, b, y] = await Promise.all([combinado, dados.historico(slug, "bluesky"), dados.historico(slug, "youtube")]);
    return { combinado: c, principal: c, bluesky: b, youtube: y };
  }
  const f = fonteApi(fonte);
  const [c, p] = await Promise.all([combinado, f ? dados.historico(slug, f) : combinado]);
  return { combinado: c, principal: p };
}

/**
 * Par de gráficos idênticos (BSKY | YT) para o modo Lado a lado.
 * `criar(el, rede)` monta o gráfico de cada lado; devolve { bluesky, youtube }.
 */
export function parDeGraficos(container, criar) {
  container.classList.add("par");
  container.innerHTML = REDES.map((r) => `<div class="par-lado"><div class="par-titulo"><span class="rede" data-rede="${r}">${NOME_REDE[r]}</span></div><div data-par-${r}></div></div>`).join("");
  return Object.fromEntries(REDES.map((r) => [r, criar(container.querySelector(`[data-par-${r}]`), r)]));
}

/** Texto do ritmo do YouTube (coleta em lotes a cada 20 min). */
export const INTERVALO_COLETA_YT = 20 * 60e3;
export function ritmoYoutube(status, agora = Date.now()) {
  const ult = status?.youtube?.ultimaColeta;
  if (!ult) return "YouTube: nenhuma coleta registrada";
  const proxima = ult + INTERVALO_COLETA_YT;
  const fmt = (t) => new Date(t).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  return `YouTube: última coleta ${fmt(ult)} · ${proxima > agora ? `próxima ~${fmt(proxima)}` : "próxima coleta atrasada"}` +
    (status.youtube.bloqueada ? " · cota do dia esgotada" : "");
}

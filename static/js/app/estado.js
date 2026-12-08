/**
 * Store central do front (marca, fonte, período, seleção, filtros de dado e tema).
 *
 * - Todo filtro vive na URL (?marca=ifood&fonte=youtube&periodo=7d&sel=…),
 *   então qualquer visão pode ser compartilhada por link.
 * - O tema vive no localStorage (sempre dentro de try/catch).
 * - Componentes assinam mudanças com `assinar(fn)` e recebem (estado, mudou).
 */

export const FONTES = ["combinado", "bluesky", "youtube", "lado"];
export const PERIODOS = { "24h": 24 * 3600e3, "7d": 7 * 24 * 3600e3, "30d": 30 * 24 * 3600e3 };
const CHAVE_TEMA = "sismo.tema";

const PADRAO = {
  marca: null,         // slug
  marcas: [],          // comparativo (2 a 5 slugs)
  fonte: "combinado",
  periodo: "24h",      // "24h" | "7d" | "30d" | "custom"
  de: null, ate: null, // ms, só quando periodo === "custom"
  selecao: null,       // [ms, ms] escolhido com brush; filtra a tela inteira
  sentimento: null,    // "pos" | "neu" | "neg"
  termo: null,         // tópico ou hashtag clicado
  modo: "api",         // "api" | "simulador"
  tema: "claro",
};

const PARAMS = {
  marca: { ler: (v) => v || null, escrever: (v) => v || null },
  marcas: { ler: (v) => (v ? v.split(",").filter(Boolean) : []), escrever: (v) => (v && v.length ? v.join(",") : null) },
  fonte: { ler: (v) => (FONTES.includes(v) ? v : "combinado"), escrever: (v) => (v === "combinado" ? null : v) },
  periodo: { ler: (v) => (v in PERIODOS || v === "custom" ? v : "24h"), escrever: (v) => (v === "24h" ? null : v) },
  de: { ler: num, escrever: (v) => (v ? String(Math.round(v)) : null) },
  ate: { ler: num, escrever: (v) => (v ? String(Math.round(v)) : null) },
  selecao: {
    ler: (v) => { const p = (v || "").split("-").map(Number); return p.length === 2 && p.every(Number.isFinite) && p[1] > p[0] ? p : null; },
    escrever: (v) => (v ? `${Math.round(v[0])}-${Math.round(v[1])}` : null),
  },
  sentimento: { ler: (v) => (["pos", "neu", "neg"].includes(v) ? v : null), escrever: (v) => v || null },
  termo: { ler: (v) => v || null, escrever: (v) => v || null },
};
const NOMES_URL = { selecao: "sel" };
function num(v) { const n = Number(v); return v && Number.isFinite(n) ? n : null; }

function lerTema() {
  try { return localStorage.getItem(CHAVE_TEMA) === "escuro" ? "escuro" : "claro"; } catch { return "claro"; }
}

function lerUrl() {
  const q = new URLSearchParams(location.search);
  const e = { ...PADRAO };
  for (const [k, p] of Object.entries(PARAMS)) e[k] = p.ler(q.get(NOMES_URL[k] || k));
  // Modo simulador: ?modo=simulador (documentado) ou ?fonte=simulador (legado, mantido).
  const metaModo = document.querySelector('meta[name="sismo-fonte"]')?.content;
  e.modo = q.get("modo") === "simulador" || q.get("fonte") === "simulador" || metaModo === "simulador" ? "simulador" : "api";
  e.tema = lerTema();
  return e;
}

let estado = lerUrl();
const ouvintes = new Set();

export function obter() { return estado; }

export function assinar(fn, { imediato = true } = {}) {
  ouvintes.add(fn);
  if (imediato) fn(estado, new Set(Object.keys(estado)));
  return () => ouvintes.delete(fn);
}

/**
 * Atualiza o estado. `historico`: "push" (vira entrada do Voltar do navegador)
 * ou "replace" (padrão; para ajustes finos como a seleção do brush).
 */
export function definir(parcial, { historico = "replace" } = {}) {
  const mudou = new Set();
  const novo = { ...estado };
  for (const [k, v] of Object.entries(parcial)) {
    if (JSON.stringify(novo[k]) !== JSON.stringify(v)) { novo[k] = v; mudou.add(k); }
  }
  // Termo e sentimento pertencem à marca: trocar de marca limpa os dois.
  if (mudou.has("marca") && estado.marca) {
    for (const k of ["termo", "sentimento"]) if (!(k in parcial) && novo[k]) { novo[k] = null; mudou.add(k); }
  }
  // Trocar período ou marca invalida a seleção feita com brush.
  if ((mudou.has("periodo") || mudou.has("de") || mudou.has("ate") || mudou.has("marca")) && !("selecao" in parcial) && novo.selecao) {
    novo.selecao = null; mudou.add("selecao");
  }
  if (!mudou.size) return;
  estado = novo;
  if (mudou.has("tema")) aplicarTema(estado.tema);
  escreverUrl(historico);
  for (const fn of ouvintes) fn(estado, mudou);
}

function escreverUrl(historico) {
  const q = new URLSearchParams(location.search);
  for (const [k, p] of Object.entries(PARAMS)) {
    const nome = NOMES_URL[k] || k;
    const v = p.escrever(estado[k]);
    if (v === null) q.delete(nome); else q.set(nome, v);
  }
  if (q.get("fonte") === "simulador") q.delete("fonte");
  if (estado.modo === "simulador") q.set("modo", "simulador");
  const url = `${location.pathname}${q.toString() ? `?${q}` : ""}${location.hash}`;
  if (url !== `${location.pathname}${location.search}${location.hash}`) history[historico === "push" ? "pushState" : "replaceState"](null, "", url);
}

window.addEventListener("popstate", () => {
  const anterior = estado;
  estado = { ...lerUrl(), tema: anterior.tema };
  const mudou = new Set(Object.keys(estado).filter((k) => JSON.stringify(estado[k]) !== JSON.stringify(anterior[k])));
  if (mudou.size) for (const fn of ouvintes) fn(estado, mudou);
});

export function aplicarTema(tema) {
  document.documentElement.dataset.tema = tema;
  try { localStorage.setItem(CHAVE_TEMA, tema); } catch { /* armazenamento indisponível */ }
  window.dispatchEvent(new CustomEvent("sismo:tema", { detail: { tema } }));
}

/** Intervalo [de, ate] em ms do período ativo (sem a seleção do brush). */
export function intervalo(e = estado, agora = Date.now()) {
  if (e.periodo === "custom" && e.de && e.ate) return [e.de, e.ate];
  return [agora - (PERIODOS[e.periodo] || PERIODOS["24h"]), agora];
}

/** Intervalo efetivo: a seleção do brush, se houver; senão o período. */
export function intervaloEfetivo(e = estado, agora = Date.now()) {
  return e.selecao || intervalo(e, agora);
}

export const ROTULO_FONTE = { combinado: "Combinado", bluesky: "Bluesky", youtube: "YouTube", lado: "Lado a lado" };
export const ROTULO_PERIODO = { "24h": "24 h", "7d": "7 dias", "30d": "30 dias", custom: "Personalizado" };

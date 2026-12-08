/** Formatação em pt-BR: horários, números, percentuais. */

const nf0 = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export const pad = (n, w = 2) => String(n).padStart(w, "0");
export const hora = (t) => { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; };
export const horaCurta = (t) => { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
export const dataCurta = (t) => { const d = new Date(t); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`; };
export const dataHora = (t) => `${dataCurta(t)} ${horaCurta(t)}`;
export const int = (n) => nf0.format(Math.round(n));
export const dec = (n) => nf1.format(n);
export const pct = (x, casas = 0) => `${(x * 100).toFixed(casas).replace(".", ",")}%`;
export const sinalPct = (x) => `${x >= 0 ? "+" : "−"}${Math.abs(Math.round(x * 100))}%`;
export const mag = (m) => m.toFixed(1);

const DIAS = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
export const dataExtenso = (t) => { const d = new Date(t); return `${DIAS[d.getDay()]}, ${d.getDate()} de ${MESES[d.getMonth()]} de ${d.getFullYear()}`; };
export const diaMes = (t) => { const d = new Date(t); return `${d.getDate()} de ${MESES[d.getMonth()]}`; };

export function periodoDoDia(t = Date.now()) {
  const h = new Date(t).getHours();
  if (h < 6) return "nesta madrugada";
  if (h < 12) return "nesta manhã";
  if (h < 18) return "nesta tarde";
  return "nesta noite";
}

export function duracao(ms) {
  const min = Math.round(ms / 60000);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `${h} h ${pad(m)} min` : `${h} h`;
}

export const classeMagnitude = (m) =>
  m < 2 ? "microtremor" : m < 4 ? "leve" : m < 6 ? "moderado" : m < 8 ? "forte" : "severo";

/**
 * Nome da marca com preposição contraída: marca(est, "a") → "ao iFood",
 * marca(est, "de") → "dos Correios", marca(est, "em") → "na VoaBem".
 */
const CONTRACOES = {
  o: { "": "o", a: "ao", de: "do", em: "no", por: "pelo", sobre: "sobre o" },
  os: { "": "os", a: "aos", de: "dos", em: "nos", por: "pelos", sobre: "sobre os" },
  a: { "": "a", a: "à", de: "da", em: "na", por: "pela", sobre: "sobre a" },
  as: { "": "as", a: "às", de: "das", em: "nas", por: "pelas", sobre: "sobre as" },
};
export const marca = (est, prep = "") => `${(CONTRACOES[est.artigo] || CONTRACOES.o)[prep]} ${est.nome}`;

export const fonteCurta = (f) => (f === "youtube" ? "YT" : "BSKY");

export function escapar(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

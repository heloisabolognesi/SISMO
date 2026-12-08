/** Catálogo (/_componentes/): cada componente base com dados sintéticos fixos. */
import { escapar, hora, int, pct } from "../../dados/formato.js";
import { semente } from "../../dados/sim.js";
import { barraFiltros } from "../componentes/filtros.js";
import { kpiStrip } from "../componentes/kpis.js";
import { serieTemporal } from "../componentes/serie.js";
import { sparkline } from "../componentes/sparkline.js";
import { celulas, dataTable } from "../componentes/tabela.js";
import { assinar, definir, intervalo, intervaloEfetivo, obter } from "../estado.js";
import { iniciarShell } from "../shell.js";

const $ = (s) => document.querySelector(s);
iniciarShell();
barraFiltros($("[data-filtros]"), { marcas: [{ slug: "ifood", nome: "iFood" }, { slug: "nubank", nome: "Nubank" }] });
if (!obter().marca) definir({ marca: "ifood" });

// --- Tokens -----------------------------------------------------------------
const TOKENS = ["fundo", "superficie", "borda", "texto", "texto-2", "texto-3", "destaque", "neg", "neu", "pos"];
function pintarAmostras() {
  const css = getComputedStyle(document.documentElement);
  $("[data-amostras]").innerHTML = TOKENS.map((t) => `<div class="amostra-cor"><div style="background:var(--${t})"></div><p>--${t}<br>${css.getPropertyValue(`--${t}`).trim()}</p></div>`).join("");
}
pintarAmostras();
window.addEventListener("sismo:tema", pintarAmostras);

// --- Dados sintéticos determinísticos (30 dias, passo de 1 h) ---------------
const r = semente(42);
const HORA = 3600e3;
const fim = Math.floor(Date.now() / HORA) * HORA;
const serie = [];
for (let i = 30 * 24; i >= 0; i--) {
  const t = fim - i * HORA;
  const h = new Date(t).getHours();
  const base = 8 + 14 * Math.max(0, Math.sin(((h - 6) / 24) * Math.PI * 2));
  const crise = Math.abs(i - 30) < 4 ? 5 - Math.abs(i - 30) : Math.abs(i - 200) < 3 ? 3 - Math.abs(i - 200) : 0;
  const vol = base * (1 + crise * 1.4) * (0.8 + r() * 0.4);
  const neg = vol * (0.25 + crise * 0.12);
  const pos = vol * 0.2;
  const bsky = vol * (crise ? 0.35 : 0.7);
  serie.push({ t, pos, neu: vol - neg - pos, neg, total: vol, indice: Math.min(10, 1 + crise * 1.8 + r() * 0.6), bsky, yt: vol - bsky });
}
const crises = [{ de: fim - 33 * HORA, ate: fim - 26 * HORA, rotulo: "AB-01 · 7,4" }, { de: fim - 202 * HORA, ate: fim - 197 * HORA, rotulo: "AB-01 · 5,6" }];
const posts = Array.from({ length: 60 }, (_, i) => {
  const s = r() < 0.45 ? "neg" : r() < 0.6 ? "pos" : "neu";
  const sc = s === "neg" ? -(0.4 + r() * 0.6) : s === "pos" ? 0.4 + r() * 0.6 : (r() - 0.5) * 0.2;
  return { id: i, criado: fim - i * 23 * 60e3, fonte: r() < 0.6 ? "bluesky" : "youtube", texto: ["pedido chegou frio e faltando item", "entregador muito educado, chegou rápido", "app travou no pagamento de novo", "alguém sabe se tem cupom hoje?", "cancelaram depois de 1 hora de espera"][i % 5], sentimento: { rotulo: s, score: sc }, likes: Math.floor(r() * r() * 400), serie: Array.from({ length: 12 }, () => r()) };
});

// --- Componentes -------------------------------------------------------------
const kpis = kpiStrip($("[data-kpis]"));
const kpisLado = kpiStrip($("[data-kpis-lado]"));
const volume = serieTemporal($("[data-serie-volume]"), {
  altura: 220, tipo: "empilhado", descricao: "Volume de menções por sentimento",
  camadas: [{ chave: "neg", rotulo: "negativo", cor: "var(--neg)" }, { chave: "neu", rotulo: "neutro", cor: "var(--neu)" }, { chave: "pos", rotulo: "positivo", cor: "var(--pos)" }],
  aoSelecionar: (sel) => definir({ selecao: sel }),
});
const indice = serieTemporal($("[data-serie-indice]"), {
  altura: 120, tipo: "linhas", formatoY: (v) => v.toFixed(0), formatoLeitura: (v) => v.toFixed(1).replace(".", ","), descricao: "Índice de crise",
  camadas: [{ chave: "indice", rotulo: "índice de crise", cor: "var(--grafico-1)" }], limiar: { valor: 3.3, rotulo: "limite" },
  aoSelecionar: (sel) => definir({ selecao: sel }),
});
const redes = serieTemporal($("[data-serie-redes]"), {
  altura: 180, tipo: "linhas", descricao: "Volume por rede",
  camadas: [{ chave: "bsky", rotulo: "BSKY", marcador: "● ", cor: "var(--grafico-1)" }, { chave: "yt", rotulo: "YT", marcador: "■ ", cor: "var(--grafico-1)", tracejada: true }],
  aoSelecionar: (sel) => definir({ selecao: sel }),
});
$("[data-sparks]").innerHTML = [0, 1, 2].map((k) => sparkline(serie.slice(-48).map((d) => d.total * (1 + k * 0.2)), { tracejada: k === 2 })).join("");

const tabela = dataTable($("[data-tabela]"), {
  rotulo: "Feed de posts", alturaMax: 320, aoClicar: () => {},
  colunas: [
    { chave: "criado", rotulo: "Horário", largura: "84px", html: (p) => `<span class="num">${hora(p.criado)}</span>` },
    { chave: "fonte", rotulo: "Fonte", largura: "64px", html: (p) => celulas.rede(p.fonte) },
    { chave: "texto", rotulo: "Trecho", classe: "trecho", ordenavel: false, html: (p) => escapar(p.texto) },
    { chave: "sent", rotulo: "Sentimento", largura: "104px", valor: (p) => p.sentimento.score, html: (p) => celulas.sentimento(p.sentimento) },
    { chave: "likes", rotulo: "Engajamento", dir: true, largura: "110px", html: (p) => int(p.likes) },
    { chave: "spark", rotulo: "Tendência", largura: "90px", ordenavel: false, html: (p) => sparkline(p.serie) },
  ],
});
let idNovo = 1000;
$("[data-novo-post]").addEventListener("click", () => tabela.inserirNoTopo([{ ...posts[idNovo % 5], id: idNovo++, criado: Date.now() }]));

// --- Visões conectadas: tudo reage ao store ---------------------------------
const soma = (lista, k) => lista.reduce((s, d) => s + (d[k] || 0), 0);
assinar((e) => {
  const periodo = intervalo(e);
  const [de, ate] = intervaloEfetivo(e);
  const visivel = serie.filter((d) => d.t >= periodo[0] && d.t <= periodo[1]);
  const recorte = serie.filter((d) => d.t >= de && d.t <= ate);
  const anterior = serie.filter((d) => d.t >= de - (ate - de) && d.t < de);
  const tot = soma(recorte, "total"), totAnt = soma(anterior, "total");
  const neg = soma(recorte, "neg") / (tot || 1), negAnt = soma(anterior, "neg") / (totAnt || 1);
  kpis.definir([
    { rotulo: "Menções", valor: tot, formato: int, variacao: totAnt ? tot / totAnt - 1 : null, serie: recorte.map((d) => d.total) },
    { rotulo: "% negativo", valor: neg, formato: (v) => pct(v, 1), variacao: negAnt ? neg / negAnt - 1 : null, serie: recorte.map((d) => d.neg / d.total) },
    { rotulo: "Índice de crise", valor: recorte.at(-1)?.indice ?? 0, formato: (v) => v.toFixed(1).replace(".", ","), variacao: null, serie: recorte.map((d) => d.indice) },
    { rotulo: "Tópico em alta", valor: "entrega · atraso", texto: true, detalhe: "+214% vs. média de 7 dias" },
  ]);
  kpisLado.definir([
    { rotulo: "Menções", formato: int, redes: { bluesky: { valor: soma(recorte, "bsky") }, youtube: { valor: soma(recorte, "yt") } } },
    { rotulo: "Índice de crise", formato: (v) => v.toFixed(1).replace(".", ","), redes: { bluesky: { valor: 2.1 }, youtube: { valor: 6.4 } } },
  ]);
  for (const g of [volume, indice, redes]) g.definir(visivel, { dominioX: periodo, faixas: crises, selecao: e.selecao });
  const pico = recorte.reduce((a, b) => (b.neg > a.neg ? b : a), recorte[0] || { neg: 0, t: de });
  $("[data-narracao]").innerHTML = `No recorte, <b>${pct(neg)}</b> das menções foram negativas; o pico negativo foi às <b>${hora(pico.t).slice(0, 5)}</b>.`;
  tabela.definir(posts.filter((p) => p.criado >= de && p.criado <= ate));
});

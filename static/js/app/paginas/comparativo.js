/**
 * Comparativo (/comparativo/): 2 a 5 marcas lado a lado.
 * - Small multiples: o mesmo gráfico de menções por sentimento para cada marca,
 *   na mesma escala, com brush e mira sincronizados entre todas.
 * - Dispersão sentimento × volume com o rastro dos últimos 7 dias.
 * - Tabela: participação, % negativo, sentimento, crises e tópicos exclusivos.
 */
import { dados } from "../../dados/fonte.js";
import { dataHora, escapar, int, pct } from "../../dados/formato.js";
import { dispersao } from "../componentes/dispersao.js";
import { serieTemporal } from "../componentes/serie.js";
import { dataTable } from "../componentes/tabela.js";
import { assinar, definir, intervalo, intervaloEfetivo, obter, ROTULO_FONTE, ROTULO_PERIODO } from "../estado.js";
import { $, DIA, classeSent, fmtScore, historicosPara, linhasSentimento, naJanela, NOME_REDE, parDeGraficos, passoPara, prepararTela, reagrupar, REDES, resumo } from "../tela.js";

const marcas = await prepararTela({ filtros: { mostrarMarca: false }, marcaObrigatoria: false });
// Links antigos: /comparativo/?estacoes=a,b,c
const legado = new URLSearchParams(location.search).get("estacoes");
let escolhidas = (obter().marcas.length ? obter().marcas : legado ? legado.split(",") : marcas.slice(0, 3).map((m) => m.slug))
  .filter((s) => marcas.some((m) => m.slug === s)).slice(0, 5);
if (escolhidas.length < 2) escolhidas = marcas.slice(0, 2).map((m) => m.slug);
definir({ marcas: escolhidas });
if (legado) { const q = new URLSearchParams(location.search); q.delete("estacoes"); history.replaceState(null, "", `${location.pathname}?${q}`); }

const cache = {};        // "slug|fonte" -> historicosPara(...)
let fonteAtual = null;
const H = (s) => cache[`${s}|${fonteAtual}`];
const hp = (s) => H(s).principal;   // histórico da rede escolhida (ou combinado)
const graficos = new Map();
const disp = dispersao($("[data-dispersao]"), { descricao: "Sentimento médio diário por volume diário de cada marca nos últimos 7 dias" });
const tabela = dataTable($("[data-tabela]"), {
  rotulo: "Comparação entre marcas", chaveLinha: (l) => l.slug, ordenacao: { chave: "vol", dir: -1 },
  colunas: [
    { chave: "nome", rotulo: "Marca" },
    { chave: "vol", rotulo: "Menções", dir: true, largura: "80px", html: (l) => int(l.vol) },
    { chave: "share", rotulo: "Participação", rotuloCurto: "Part.", dir: true, largura: "96px", html: (l) => pct(l.share, 1) },
    { chave: "taxaNeg", rotulo: "% neg.", dir: true, largura: "72px", valor: (l) => l.taxaNeg ?? -1, html: (l) => (l.taxaNeg === null ? "—" : pct(l.taxaNeg, 1)) },
    { chave: "score", rotulo: "Sentimento", rotuloCurto: "Sent.", dir: true, largura: "88px", html: (l) => `<span class="metrica-sentimento" data-s="${classeSent(l.score)}">${fmtScore(l.score)}</span>` },
    { chave: "crises", rotulo: "Crises", dir: true, largura: "60px" },
    { chave: "exclusivos", rotulo: "Tópicos exclusivos", classe: "trecho", ordenavel: false, soLargo: true,
      html: (l) => (l.exclusivos.length ? `<span title="${escapar(l.exclusivos.join(", "))}">${escapar(l.exclusivos.join(", "))}</span>` : '<span class="terciario">—</span>') },
  ],
});

// --- Seletor de marcas (2 a 5) ------------------------------------------------------
const seletor = $("[data-marcas]");
seletor.innerHTML = marcas.map((m) => `<button type="button" data-slug="${m.slug}">${escapar(m.nome)}</button>`).join("");
seletor.addEventListener("click", (ev) => {
  const b = ev.target.closest("button");
  if (!b) return;
  const atual = obter().marcas;
  const aviso = $("[data-aviso-marcas]");
  if (atual.includes(b.dataset.slug)) {
    if (atual.length <= 2) { aviso.textContent = "Mínimo de 2 marcas."; return; }
    definir({ marcas: atual.filter((s) => s !== b.dataset.slug) }, { historico: "push" });
  } else {
    if (atual.length >= 5) { aviso.textContent = "Máximo de 5 marcas."; return; }
    definir({ marcas: marcas.filter((m) => [...atual, b.dataset.slug].includes(m.slug)).map((m) => m.slug) }, { historico: "push" });
  }
  aviso.textContent = "";
});

async function garantirHistoricos(slugs, fonte) {
  const faltam = slugs.filter((s) => !cache[`${s}|${fonte}`]);
  if (!faltam.length) return;
  $("[data-carregando]").hidden = false;
  const hs = await Promise.all(faltam.map((s) => historicosPara(s, fonte)));
  faltam.forEach((s, i) => { cache[`${s}|${fonte}`] = hs[i]; });
  $("[data-carregando]").hidden = true;
}

/** Recria as linhas dos small multiples quando o conjunto de marcas muda. */
let linhasEmLado = null;
function montarLinhas(slugs, lado) {
  const area = $("[data-multiplos]");
  if (linhasEmLado !== null && linhasEmLado !== lado) {
    for (const [, g] of graficos) { g.destruir(); g.el.remove(); }
    graficos.clear();
  }
  linhasEmLado = lado;
  for (const [slug, g] of graficos) if (!slugs.includes(slug)) { g.destruir(); g.el.remove(); graficos.delete(slug); }
  for (const slug of slugs) {
    if (graficos.has(slug)) continue;
    const el = document.createElement("div");
    el.className = "multiplo";
    el.innerHTML = `<div class="multiplo-rotulo"><strong></strong><span class="num"></span></div><div class="multiplo-grafico"></div>`;
    area.appendChild(el);
    const criar = (alvo, nomeRede) => serieTemporal(alvo, {
      altura: 96, tipo: "empilhado", grupo: "comparativo", rotulosDiretos: false, margem: { r: 12, t: 6 },
      aoSelecionar: (sel) => definir({ selecao: sel }),
      descricao: `Menções por sentimento de ${hp(slug).estacao.nome}${nomeRede ? ` no ${nomeRede}` : ""}`,
      camadas: [{ chave: "neg", rotulo: "negativas", cor: "var(--neg)" }, { chave: "neu", rotulo: "neutras", cor: "var(--neu)" }, { chave: "pos", rotulo: "positivas", cor: "var(--pos)" }],
    });
    const alvo = el.querySelector(".multiplo-grafico");
    const graficosLinha = lado ? parDeGraficos(alvo, (sub, r) => criar(sub, NOME_REDE[r])) : { unico: criar(alvo, null) };
    graficos.set(slug, { el, graficos: graficosLinha, destruir: () => Object.values(graficosLinha).forEach((g) => g.destruir()) });
  }
  for (const slug of slugs) area.appendChild(graficos.get(slug).el); // mantém a ordem
}

function render(e) {
  const slugs = e.marcas.filter((s) => H(s));
  if (slugs.length < 2) return;
  seletor.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(slugs.includes(b.dataset.slug))));
  const periodo = intervalo(e);
  const [de, ate] = intervaloEfetivo(e);
  $("[data-subtitulo]").textContent = `${ROTULO_FONTE[e.fonte]}${e.fonte === "lado" ? " · tabela e dispersão: combinado" : ""} · ${e.periodo === "custom" ? `${dataHora(periodo[0])} a ${dataHora(periodo[1])}` : `últimas ${ROTULO_PERIODO[e.periodo]}`}`;

  const lado = e.fonte === "lado";
  montarLinhas(slugs, lado);
  const passo = passoPara(periodo[1] - periodo[0]);
  // Mesma escala em todas as marcas (e nas duas redes, no Lado a lado).
  const linhasDe = (hist) => linhasSentimento(reagrupar(naJanela(hist.horas, ...periodo), passo));
  const linhasPor = Object.fromEntries(slugs.map((s) => [s, lado
    ? Object.fromEntries(REDES.map((r) => [r, linhasDe(H(s)[r])]))
    : { unico: linhasDe(hp(s)) }]));
  const maxY = Math.max(1, ...slugs.flatMap((s) => Object.values(linhasPor[s]).flatMap((ls) => ls.map((l) => l.neg + l.neu + l.pos))));

  const resumos = Object.fromEntries(slugs.map((s) => [s, resumo(naJanela(hp(s).horas, de, ate))]));
  const total = slugs.reduce((t, s) => t + resumos[s].vol, 0);
  for (const s of slugs) {
    const { el, graficos: gs } = graficos.get(s);
    el.querySelector("strong").textContent = hp(s).estacao.nome;
    el.querySelector(".num").textContent = `${int(resumos[s].vol)} · ${resumos[s].taxaNeg === null ? "—" : pct(resumos[s].taxaNeg)} neg.`;
    for (const [k, g] of Object.entries(gs)) g.definir(linhasPor[s][k], { dominioX: periodo, dominioY: [0, maxY], selecao: e.selecao });
  }

  // Tópicos exclusivos: termos que só aparecem nos tópicos de uma das marcas comparadas.
  const termosDe = Object.fromEntries(slugs.map((s) => [s, new Set(hp(s).placas.flatMap((p) => p.termos))]));
  const linhas = slugs.map((s) => {
    const outros = new Set(slugs.filter((o) => o !== s).flatMap((o) => [...termosDe[o]]));
    const r = resumos[s];
    return {
      slug: s, nome: hp(s).estacao.nome, vol: r.vol, share: total ? r.vol / total : 0, taxaNeg: r.taxaNeg, score: r.score,
      crises: hp(s).abalos.filter((a) => (a.fim || Date.now()) >= de && a.inicio <= ate).length,
      exclusivos: hp(s).placas.filter((p) => !p.termos.some((t) => outros.has(t))).map((p) => p.nome),
    };
  });
  tabela.definir(linhas);

  const lider = linhas.slice().sort((a, b) => b.vol - a.vol)[0];
  const comVolume = linhas.filter((l) => l.vol);
  const pior = comVolume.length >= 2 ? comVolume.sort((a, b) => a.score - b.score)[0] : null;
  $("[data-narracao]").innerHTML = !total ? "Nenhuma menção às marcas escolhidas neste intervalo."
    : `<b>${escapar(lider.nome)}</b> concentra ${pct(lider.share)} da conversa entre as ${linhas.length} marcas` +
      (pior ? `; <b>${escapar(pior.nome)}</b> tem o sentimento médio mais baixo (${fmtScore(pior.score)}).` : ".");

  // Dispersão: um ponto por dia (últimos 7 dias) e rastro.
  // Cada ponto = média móvel de 3 dias (dias com poucas menções não viram saltos de −1 a +1).
  const series = slugs.map((s) => {
    const dias = reagrupar(naJanela(hp(s).horas, Date.now() - 9 * DIA, Date.now()), DIA);
    const pontos = dias.slice(2).map((d, i) => {
      const janela = dias.slice(i, i + 3);
      const r = resumo(janela);
      return r.vol >= 3 ? { t: d.t, x: r.score, y: r.vol / 3 } : null;
    }).filter(Boolean).slice(-7);
    return { id: s, rotulo: hp(s).estacao.nome, pontos };
  }).filter((s) => s.pontos.length);
  disp.definir(series);
  const moveu = series.map((s) => ({ s, d: s.pontos.length > 1 ? s.pontos.at(-1).x - s.pontos[0].x : 0 })).sort((a, b) => a.d - b.d)[0];
  $("[data-narracao-dispersao]").innerHTML = moveu && Math.abs(moveu.d) >= 0.05
    ? `Em 7 dias, o sentimento ${moveu.d < 0 ? "piorou" : "melhorou"} mais em <b>${escapar(moveu.s.rotulo)}</b> (${fmtScore(moveu.d)}).`
    : "Nenhuma marca mudou de sentimento de forma relevante nos últimos 7 dias.";
}

assinar(async (e) => {
  await garantirHistoricos(e.marcas, e.fonte);
  if (obter().fonte !== e.fonte) return;
  fonteAtual = e.fonte;
  render(obter());
});

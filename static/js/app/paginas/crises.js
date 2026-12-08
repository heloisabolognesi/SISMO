/**
 * Crises (/abalos/): KPIs, índice de crise no tempo com as crises sombreadas
 * (brush filtra a lista) e a lista de crises. Mesmos dados do front anterior:
 * /api/abalos/ e /api/estacoes/<slug>/historico/ (horas[].indice).
 */
import { dados } from "../../dados/fonte.js";
import { dataHora, duracao, escapar, int } from "../../dados/formato.js";
import { magnitudeDeZ } from "../../dados/sim.js";
import { segmentado } from "../componentes/filtros.js";
import { kpiStrip } from "../componentes/kpis.js";
import { serieTemporal } from "../componentes/serie.js";
import { sparkline } from "../componentes/sparkline.js";
import { dataTable } from "../componentes/tabela.js";
import { assinar, definir, intervalo, intervaloEfetivo, obter, ROTULO_FONTE, ROTULO_PERIODO } from "../estado.js";
import { $, fonteApi, fmtIndice, historicosPara, HORA, naJanela, NOME_REDE, parDeGraficos, passoPara, plural, prepararTela, reagrupar, REDES, SIGLA_REDE } from "../tela.js";

const marcas = await prepararTela({ todas: true });
// Crises ficam mais úteis olhando o mês: 30 dias por padrão quando não há período na URL.
if (!new URLSearchParams(location.search).get("periodo")) definir({ periodo: "30d" });

// Status também pela URL (?status=ativo), usado pela barra de comando ("crises ativas").
const statusUrl = new URLSearchParams(location.search).get("status");
let todas = [], historicos = {}, status = ["ativo", "monitorando", "encerrado"].includes(statusUrl) ? statusUrl : "todos", carregadoFonte = null;
const ROTULO_STATUS = { ativo: "ativa", monitorando: "monitorando", encerrado: "encerrada" };

const kpis = kpiStrip($("[data-kpis]"));
const criarSerie = (el, altura = 180, rotulos = true) => serieTemporal(el, {
  altura, tipo: "linhas", dominioY: [0, 10], formatoY: (v) => v.toFixed(0), formatoLeitura: fmtIndice,
  descricao: "Índice de crise ao longo do tempo", aoSelecionar: (sel) => definir({ selecao: sel }),
  rotulosDiretos: rotulos, ...(rotulos ? {} : { margem: { r: 52 } }),
  camadas: [{ chave: "indice", rotulo: "índice", cor: "var(--grafico-1)" }],
});
const serie = criarSerie($("[data-serie]"));
const parSerie = parDeGraficos($("[data-serie-par]"), (el) => criarSerie(el, 160, false));
const seletorStatus = segmentado($("[data-status]"), [
  { valor: "todos", rotulo: "Todas" }, { valor: "ativo", rotulo: "Ativas" },
  { valor: "monitorando", rotulo: "Monitorando" }, { valor: "encerrado", rotulo: "Encerradas" },
], status, (v) => { status = v; render(obter()); }, { rotulo: "Status" });
window.addEventListener("sismo:status-crise", (ev) => { status = ev.detail; seletorStatus.marcar(status); render(obter()); });

const tabela = dataTable($("[data-tabela]"), {
  rotulo: "Crises registradas", chaveLinha: (a) => a.id, ordenacao: { chave: "inicio", dir: -1 },
  aoClicar: (a) => { location.href = `/abalos/${encodeURIComponent(a.id)}/`; },
  vazio: "Nenhuma crise com os filtros atuais.",
  colunas: [
    { chave: "inicio", rotulo: "Início", largura: "120px", html: (a) => `<span class="num">${dataHora(a.inicio)}</span>` },
    { chave: "duracao", rotulo: "Duração", largura: "150px", valor: (a) => (a.fim || Date.now()) - a.inicio,
      html: (a) => `<span style="white-space:nowrap">${a.fim ? duracao(a.fim - a.inicio) : `<span class="secundario">${duracao(Date.now() - a.inicio)} · em curso</span>`}</span>` },
    { chave: "estacaoNome", rotulo: "Marca", largura: "120px" },
    { chave: "magnitude", rotulo: "Índice máx.", dir: true, largura: "92px", html: (a) => `<strong style="font-weight:600">${fmtIndice(a.magnitude)}</strong>` },
    { chave: "placaNome", rotulo: "Origem", classe: "trecho", ordenavel: false, html: (a) => `<span title="${escapar(a.placaNome)}">${escapar(a.placaNome)}</span>` },
    { chave: "fonte", rotulo: "Fonte dominante", largura: "128px", ordenavel: false, html: fonteDominante },
    { chave: "status", rotulo: "Status", largura: "112px", html: (a) => `<span class="selo" data-s="${a.status}">${ROTULO_STATUS[a.status] || a.status}</span>` },
    { chave: "pico", rotulo: "Pico", ordenavel: false, soLargo: true, largura: "96px", html: (a) => sparkline(picoDe(a), { largura: 80, rotulo: "índice de crise em torno da crise" }) },
  ],
});

/** Crise detectada numa rede: a própria rede; crise do combinado: a rede com maior participação. */
function fonteDominante(a) {
  if (a.fonte && a.fonte !== "combinado") return `<span class="rede" data-rede="${a.fonte}">detectada no ${SIGLA_REDE[a.fonte]}</span>`;
  const p = a.participacao;
  if (!p) return '<span class="terciario" title="Crise anterior à separação por rede">—</span>';
  const [rede, v] = Object.entries(p).sort((x, y) => y[1] - x[1])[0];
  return `<span class="rede" data-rede="${rede}">${rede === "youtube" ? "YT" : "BSKY"} ${Math.round(v * 100)}%</span>`;
}

function picoDe(a) {
  const H = historicos[a.estacao];
  const h = H && ((a.fonte !== "combinado" && H[a.fonte]) || H.principal);
  if (!h) return [];
  return naJanela(h.horas, a.inicio - 6 * HORA, (a.fim || Date.now()) + 6 * HORA).map((x) => x.indice || 0);
}

async function carregar(fonte) {
  $("[data-carregando]").hidden = false;
  // Combinado: crises combinadas (como antes). Uma rede: crises detectadas nela. Lado a lado: as das duas redes.
  const listas = fonte === "lado" ? Promise.all(REDES.map((r) => dados.abalos(r))).then((l) => l.flat()) : dados.abalos(fonteApi(fonte));
  const [lista, hs] = await Promise.all([listas, Promise.all(marcas.map((m) => historicosPara(m.slug, fonte)))]);
  if (fonte !== obter().fonte) return;
  todas = lista;
  historicos = Object.fromEntries(marcas.map((m, i) => [m.slug, hs[i]]));
  carregadoFonte = fonte;
  $("[data-carregando]").hidden = true;
  render(obter());
}

/** Índice máximo entre as marcas escolhidas, em cada instante (de um histórico por marca). */
function linhasIndice(escolhidas, qual, periodo) {
  const passo = passoPara(periodo[1] - periodo[0]);
  const porT = new Map();
  for (const m of escolhidas) {
    for (const h of reagrupar(naJanela(historicos[m.slug][qual].horas, ...periodo), passo)) porT.set(h.t, Math.max(porT.get(h.t) || 0, h.indice || 0));
  }
  return [...porT.entries()].sort((a, b) => a[0] - b[0]).map(([t, indice]) => ({ t, indice }));
}

function render(e) {
  if (!Object.keys(historicos).length || carregadoFonte !== e.fonte) return;
  const lado = e.fonte === "lado";
  const rede = fonteApi(e.fonte);
  const periodo = intervalo(e);
  const [de, ate] = intervaloEfetivo(e);
  const escolhidas = e.marca && e.marca !== "todas" ? marcas.filter((m) => m.slug === e.marca) : marcas;
  const nome = e.marca && e.marca !== "todas" ? escolhidas[0]?.nome : "todas as marcas";
  $("[data-titulo]").textContent = `Crises · ${nome}${rede ? ` · ${NOME_REDE[rede]}` : ""}`;
  $("[data-subtitulo]").textContent = `${ROTULO_FONTE[e.fonte]} · ${e.periodo === "custom" ? `${dataHora(periodo[0])} a ${dataHora(periodo[1])}` : `últimas ${ROTULO_PERIODO[e.periodo]}`}`;

  const daMarca = todas.filter((a) => escolhidas.some((m) => m.slug === a.estacao));
  const noPeriodo = daMarca.filter((a) => (a.fim || Date.now()) >= periodo[0] && a.inicio <= periodo[1]);
  const visiveis = daMarca.filter((a) => (a.fim || Date.now()) >= de && a.inicio <= ate && (status === "todos" || a.status === status));

  // Índice: maior valor entre as marcas escolhidas, em cada instante (por rede no Lado a lado).
  const faixasDe = (lista) => lista.map((a) => ({ de: a.inicio, ate: a.fim || Date.now(), peso: a.magnitude, rotulo: `${escolhidas.length > 1 ? `${a.estacaoNome} · ` : ""}${fmtIndice(a.magnitude)}` }));
  const limite = escolhidas.length === 1 ? { valor: magnitudeDeZ(escolhidas[0].sensibilidade), rotulo: `limite ${fmtIndice(magnitudeDeZ(escolhidas[0].sensibilidade))}` } : null;
  $("[data-serie]").hidden = lado;
  $("[data-serie-par]").hidden = !lado;
  let linhas;
  if (lado) {
    for (const r of REDES) {
      parSerie[r].definir(linhasIndice(escolhidas, r, periodo), { dominioX: periodo, faixas: faixasDe(noPeriodo.filter((a) => a.fonte === r)), selecao: e.selecao, limiar: limite });
    }
    linhas = REDES.flatMap((r) => linhasIndice(escolhidas, r, periodo));
  } else {
    linhas = linhasIndice(escolhidas, "principal", periodo);
    serie.definir(linhas, { dominioX: periodo, faixas: faixasDe(noPeriodo), selecao: e.selecao, limiar: limite });
  }

  const ativas = daMarca.filter((a) => a.status !== "encerrado");
  const recorte = daMarca.filter((a) => (a.fim || Date.now()) >= de && a.inicio <= ate);
  const encerradas = recorte.filter((a) => a.fim);
  const maior = recorte.slice().sort((a, b) => b.magnitude - a.magnitude)[0];
  kpis.definir([
    { rotulo: "Crises no período", valor: recorte.length, formato: int },
    { rotulo: "Ativas agora", valor: ativas.length, formato: int, detalhe: ativas.length ? `${ativas.filter((a) => a.status === "ativo").length} ativas · ${ativas.filter((a) => a.status === "monitorando").length} em monitoramento` : "nenhuma em aberto" },
    { rotulo: "Maior índice", valor: maior ? maior.magnitude : null, formato: (v) => (v === null ? "—" : fmtIndice(v)), detalhe: maior ? maior.estacaoNome : "" },
    { rotulo: "Duração média", valor: encerradas.length ? encerradas.reduce((s, a) => s + (a.fim - a.inicio), 0) / encerradas.length : null,
      formato: (v) => (v === null ? "—" : duracao(v)), detalhe: `${plural(encerradas.length, "crise encerrada", "crises encerradas")}` },
  ]);
  const porRede = lado ? ` Bluesky: ${recorte.filter((a) => a.fonte === "bluesky").length} · YouTube: ${recorte.filter((a) => a.fonte === "youtube").length}.` : "";
  $("[data-narracao]").innerHTML = (rede ? `No ${NOME_REDE[rede]}: ` : "") + (!recorte.length
    ? `Nenhuma crise registrada para ${escapar(nome)} neste intervalo. O índice máximo foi ${fmtIndice(Math.max(0, ...linhas.map((l) => l.indice)))}.`
    : `${plural(recorte.length, "crise", "crises")} no intervalo${ativas.length ? `, <b>${plural(ativas.length, "ainda aberta", "ainda abertas")}</b>` : ""}. ` +
      `A maior chegou a <b>${fmtIndice(maior.magnitude)}</b> em ${escapar(maior.estacaoNome)} (${dataHora(maior.inicio)}), com origem em “${escapar(maior.placaNome)}”.`) + porRede;
  tabela.definir(visiveis);
}

assinar((e, mudou) => {
  if (e.fonte !== carregadoFonte && (mudou.has("fonte") || carregadoFonte === null)) { carregar(e.fonte); return; }
  render(e);
});

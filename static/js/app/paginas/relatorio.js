/**
 * Relatório (/laudo/<marca>/): página imprimível (A4) com capa, resumo dos
 * indicadores, conclusões automáticas (templates sobre os números), gráficos
 * em versão de impressão, crises, tópicos e a seção Bluesky × YouTube quando a
 * fonte é Lado a lado. Exporta CSV com a série horária do período.
 */
import { dataHora, escapar, int, pct } from "../../dados/formato.js";
import { magnitudeDeZ } from "../../dados/sim.js";
import { kpiStrip } from "../componentes/kpis.js";
import { serieTemporal } from "../componentes/serie.js";
import { assinar, definir, intervalo, obter, ROTULO_FONTE } from "../estado.js";
import { traduzirRelatorio } from "../vocabulario.js";
import {
  $, fmtIndice, fmtScore, historicosPara, linhasSentimento, naJanela, NOME_REDE, parDeGraficos, passoPara,
  prepararTela, reagrupar, REDES, resumo, sinal,
} from "../tela.js";

const art = $("[data-relatorio]");
// A marca vem da rota (/laudo/<slug>/); o seletor de marca troca a rota.
const slugRota = art.dataset.estacao;
const marcas = await prepararTela();
if (slugRota && marcas.some((m) => m.slug === slugRota)) definir({ marca: slugRota });
// Relatório costuma olhar o mês: 30 dias por padrão.
if (!new URLSearchParams(location.search).get("periodo")) definir({ periodo: "30d" });

const CAMADAS = [{ chave: "neg", rotulo: "negativas", cor: "var(--neg)" }, { chave: "neu", rotulo: "neutras", cor: "var(--neu)" }, { chave: "pos", rotulo: "positivas", cor: "var(--pos)" }];
const kpis = kpiStrip($("[data-r-kpis]"));
const volume = serieTemporal($("[data-r-volume]"), { altura: 200, tipo: "empilhado", brush: false, camadas: CAMADAS, descricao: "Menções por sentimento no período" });
const parVolume = parDeGraficos($("[data-r-volume-par]"), (el) => serieTemporal(el, { altura: 170, tipo: "empilhado", brush: false, rotulosDiretos: false, margem: { r: 40 }, camadas: CAMADAS }));
const indice = serieTemporal($("[data-r-indice]"), {
  altura: 110, tipo: "linhas", brush: false, dominioY: [0, 10], formatoY: (v) => v.toFixed(0), formatoLeitura: fmtIndice,
  camadas: [{ chave: "indice", rotulo: "índice", cor: "var(--grafico-1)" }], descricao: "Índice de crise no período",
});

let H = null, carregado = null, ultimo = null;

async function carregar(e) {
  $("[data-carregando]").hidden = false;
  const chave = `${e.marca}|${e.fonte}`;
  const h = await historicosPara(e.marca, e.fonte);
  if (chave !== `${obter().marca}|${obter().fonte}`) return;
  H = h; carregado = chave;
  $("[data-carregando]").hidden = true;
  art.hidden = false;
  render(obter());
  if (new URLSearchParams(location.search).get("exportar") === "1") {
    exportarCsv();
    const q = new URLSearchParams(location.search); q.delete("exportar");
    history.replaceState(null, "", `${location.pathname}?${q}`);
  }
}

function render(e) {
  if (!H || carregado !== `${e.marca}|${e.fonte}`) return;
  const est = H.combinado.estacao;
  const lado = e.fonte === "lado";
  const rede = e.fonte === "bluesky" || e.fonte === "youtube" ? e.fonte : null;
  const [de, ate] = intervalo(e);
  const span = ate - de;
  const principal = H.principal;
  const horas = naJanela(principal.horas, de, ate);
  const atual = resumo(horas);
  const anterior = resumo(naJanela(principal.horas, de - span, de));
  const primeiro = principal.horas.find((h) => h.vol > 0)?.t ?? Infinity;
  const temAnterior = primeiro <= de - span;
  const limite = magnitudeDeZ(est.sensibilidade);
  const crises = principal.abalos.filter((a) => (a.fim || Date.now()) >= de && a.inicio <= ate);
  const crisesLado = lado ? REDES.flatMap((r) => H[r].abalos.filter((a) => (a.fim || Date.now()) >= de && a.inicio <= ate)) : [];
  ultimo = { e, est, de, ate, lado, rede };

  document.title = `Relatório · ${est.nome} · SISMO`;
  if (location.pathname !== `/laudo/${est.slug}/`) history.replaceState(null, "", `/laudo/${est.slug}/${location.search}`);
  $("[data-r-titulo]").textContent = `${est.nome}${rede ? ` · ${NOME_REDE[rede]}` : ""}`;
  $("[data-r-periodo]").textContent = `${dataHora(de)} a ${dataHora(ate)} · ${ROTULO_FONTE[e.fonte]} · gerado em ${dataHora(Date.now())}`;

  const variacao = (a, b) => (temAnterior && b ? a / b - 1 : null);
  kpis.definir([
    { rotulo: "Menções", valor: atual.vol, formato: int, variacao: variacao(atual.vol, anterior.vol) },
    { rotulo: "% negativo", valor: atual.taxaNeg, formato: (v) => (v === null ? "—" : pct(v, 1)), variacao: variacao(atual.taxaNeg, anterior.taxaNeg) },
    { rotulo: "Sentimento médio", valor: atual.score, formato: fmtScore, detalhe: "% positivas − % negativas" },
    { rotulo: "Índice máximo", valor: atual.indiceMax, formato: fmtIndice, detalhe: `limite de alerta ${fmtIndice(limite)}` },
    { rotulo: "Crises", valor: lado ? crisesLado.length : crises.length, formato: int, detalhe: lado ? "detectadas por rede" : "no período" },
  ]);

  // Gráficos (versão de impressão: mesmos componentes, sem interação).
  const passo = passoPara(span);
  const faixas = (lista) => lista.map((a) => ({ de: a.inicio, ate: a.fim || Date.now(), peso: a.magnitude, rotulo: fmtIndice(a.magnitude) }));
  $("[data-r-volume]").hidden = lado;
  $("[data-r-volume-par]").hidden = !lado;
  if (lado) {
    const ls = Object.fromEntries(REDES.map((r) => [r, linhasSentimento(reagrupar(naJanela(H[r].horas, de, ate), passo))]));
    const maxY = Math.max(1, ...REDES.flatMap((r) => ls[r].map((l) => l.neg + l.neu + l.pos)));
    for (const r of REDES) parVolume[r].definir(ls[r], { dominioX: [de, ate], dominioY: [0, maxY], faixas: faixas(H[r].abalos) });
  } else {
    volume.definir(linhasSentimento(reagrupar(horas, passo)), { dominioX: [de, ate], faixas: faixas(crises) });
  }
  indice.definir(reagrupar(horas, passo), { dominioX: [de, ate], faixas: faixas(crises), limiar: { valor: limite, rotulo: `limite ${fmtIndice(limite)}` } });

  // Conclusões automáticas.
  $("[data-r-conclusoes]").innerHTML = conclusoes({ est, atual, anterior, temAnterior, horas, crises: lado ? crisesLado : crises, limite, lado, rede, principal })
    .map((c) => `<li>${c}</li>`).join("");

  // Bluesky × YouTube.
  $("[data-r-redes-secao]").hidden = !lado;
  if (lado) {
    const r = Object.fromEntries(REDES.map((x) => [x, resumo(naJanela(H[x].horas, de, ate))]));
    const linha = (rotulo, f) => `<tr><th scope="row">${rotulo}</th>${REDES.map((x) => `<td class="dir num">${f(r[x], x)}</td>`).join("")}</tr>`;
    $("[data-r-redes]").innerHTML = `<div class="tabela-rolagem"><table class="tabela"><thead><tr><th></th><th class="dir">● Bluesky</th><th class="dir">■ YouTube</th></tr></thead><tbody>
      ${linha("Menções", (v) => int(v.vol))}
      ${linha("Participação", (v) => pct((v.vol || 0) / ((r.bluesky.vol + r.youtube.vol) || 1)))}
      ${linha("% negativo", (v) => (v.taxaNeg === null ? "—" : pct(v.taxaNeg, 1)))}
      ${linha("Sentimento médio", (v) => fmtScore(v.score))}
      ${linha("Índice máximo", (v) => fmtIndice(v.indiceMax))}
      ${linha("Crises detectadas", (_, x) => int(H[x].abalos.filter((a) => (a.fim || Date.now()) >= de && a.inicio <= ate).length))}
      ${linha("Principal tópico", (_, x) => escapar(H[x].placas.slice().sort((a, b) => b.volume - a.volume)[0]?.nome || "—"))}
      </tbody></table></div>`;
  }

  // Crises.
  const listaCrises = lado ? crisesLado : crises;
  $("[data-r-crises]").innerHTML = !listaCrises.length ? '<p class="secundario">Nenhuma crise registrada no período.</p>'
    : `<div class="tabela-rolagem"><table class="tabela"><thead><tr><th>Início</th><th>Duração</th>${lado ? "<th>Rede</th>" : ""}<th class="dir">Índice máx.</th><th>Origem</th><th>Status</th></tr></thead><tbody>
      ${listaCrises.map((a) => `<tr><td class="num">${dataHora(a.inicio)}</td><td>${a.fim ? `${Math.round((a.fim - a.inicio) / 6e4)} min` : "em curso"}</td>
        ${lado ? `<td>${a.fonte === "youtube" ? "■ YT" : "● BSKY"}</td>` : ""}<td class="dir num">${fmtIndice(a.magnitude)}</td>
        <td>${escapar(a.placaNome)}</td><td>${a.status === "encerrado" ? "encerrada" : a.status === "ativo" ? "ativa" : "monitorando"}</td></tr>`).join("")}
      </tbody></table></div>
      ${listaCrises[0]?.laudo ? `<p class="secundario" style="margin-top:8px;font-size:12.5px">${escapar(traduzirRelatorio(listaCrises[0].laudo.split(/\n{2,}/)[0]))}</p>` : ""}`;

  // Tópicos.
  const placas = principal.placas.slice().sort((a, b) => b.volume - a.volume).slice(0, 8);
  $("[data-r-topicos]").innerHTML = !placas.length ? '<p class="secundario">Sem tópicos calculados para esta seleção.</p>'
    : `<div class="tabela-rolagem"><table class="tabela"><thead><tr><th>Tópico</th><th>Termos</th><th class="dir">Menções</th><th class="dir">Cresc. 7 d</th><th class="dir">Sentimento</th></tr></thead><tbody>
      ${placas.map((t) => `<tr><td>${escapar(t.nome)}</td><td class="mono" style="font-size:11.5px">${escapar(t.termos.join(" · "))}</td>
        <td class="dir num">${int(t.volume)}</td><td class="dir num">${sinal(t.crescimento)}</td><td class="dir num">${fmtScore(t.sentimento)}</td></tr>`).join("")}
      </tbody></table></div>`;

  $("[data-r-rodape]").textContent = `SISMO · dados públicos do Bluesky e do YouTube · autores anonimizados (LGPD) · índice de crise = min(10; 2,6·ln(1+z)) · ${location.host}${location.pathname}`;
}

/** Frases de conclusão geradas por regras sobre os números (sem IA externa). */
function conclusoes({ est, atual, anterior, temAnterior, horas, crises, limite, lado, rede, principal }) {
  const c = [];
  const onde = rede ? ` no ${NOME_REDE[rede]}` : "";
  if (!atual.vol) return [`Nenhuma menção a ${escapar(est.nome)}${onde} no período.`];
  c.push(`Foram <b>${int(atual.vol)}</b> menções a ${escapar(est.nome)}${onde}` +
    (temAnterior && anterior.vol ? `, ${atual.vol >= anterior.vol ? "alta" : "queda"} de <b>${Math.abs(Math.round((atual.vol / anterior.vol - 1) * 100))}%</b> em relação ao período anterior.` : "."));
  const neg = atual.taxaNeg, base = principal.negEsperado;
  c.push(`<b>${pct(neg)}</b> das menções foram negativas, ${Math.abs(neg - base) < 0.05 ? "em linha com" : neg > base ? "acima de" : "abaixo de"} a média histórica da marca (${pct(base)}).`);
  const pico = horas.reduce((a, b) => (b.vol > a.vol ? b : a), horas[0]);
  if (pico?.vol >= 3) c.push(`O maior volume foi em <b>${dataHora(pico.t)}</b>, com ${int(pico.vol)} menções em uma hora.`);
  if (crises.length) {
    const maior = crises.slice().sort((a, b) => b.magnitude - a.magnitude)[0];
    c.push(`${crises.length === 1 ? "Houve <b>1 crise</b>" : `Houve <b>${crises.length} crises</b>`}; a maior chegou ao índice <b>${fmtIndice(maior.magnitude)}</b> em ${dataHora(maior.inicio)}, com origem em “${escapar(maior.placaNome)}”` +
      (maior.fonteDominante ? ` (rede dominante: ${NOME_REDE[maior.fonteDominante]})` : "") + ".");
  } else {
    c.push(`Nenhuma crise foi aberta; o índice máximo foi ${fmtIndice(atual.indiceMax)}, abaixo do limite de alerta (${fmtIndice(limite)}).`);
  }
  const sobe = principal.placas.slice().sort((a, b) => b.crescimento - a.crescimento)[0];
  if (sobe && sobe.crescimento > 0.1) c.push(`O tópico que mais cresceu foi <b>${escapar(sobe.nome)}</b> (${sinal(sobe.crescimento)} sobre a média de 7 dias), com sentimento médio ${fmtScore(sobe.sentimento)}.`);
  if (lado) {
    const r = Object.fromEntries(REDES.map((x) => [x, resumo(naJanela(H[x].horas, ultimo.de, ultimo.ate))]));
    const totalNeg = r.bluesky.neg + r.youtube.neg;
    if (totalNeg >= 1) {
      const lider = r.youtube.neg >= r.bluesky.neg ? "youtube" : "bluesky";
      c.push(`O <b>${NOME_REDE[lider]}</b> concentrou <b>${pct(r[lider].neg / totalNeg)}</b> das menções negativas; ` +
        `participação na conversa: Bluesky ${pct(r.bluesky.vol / ((r.bluesky.vol + r.youtube.vol) || 1))}, YouTube ${pct(r.youtube.vol / ((r.bluesky.vol + r.youtube.vol) || 1))}.`);
    }
  }
  return c;
}

/** CSV (separador ";", vírgula decimal, BOM para o Excel) com a série horária do período. */
function exportarCsv() {
  if (!ultimo) return;
  const { est, de, ate, lado } = ultimo;
  const n = (v, casas = 4) => (v === null || v === undefined ? "" : Number(v).toFixed(casas).replace(".", ","));
  const fontes = lado ? [["combinado", H.combinado], ["bluesky", H.bluesky], ["youtube", H.youtube]] : [[ultimo.rede || "combinado", H.principal]];
  const cab = ["data_hora", ...fontes.flatMap(([f]) => [`${f}_mencoes`, `${f}_negativas`, `${f}_positivas`, `${f}_engajamento`, `${f}_indice`])];
  const linhas = naJanela(fontes[0][1].horas, de, ate).map((h) => {
    const cols = fontes.flatMap(([, hist]) => {
      const x = hist.horas.find((y) => y.t === h.t) || { vol: 0, neg: 0, pos: 0, eng: 0, indice: 0 };
      return [x.vol, Math.round(x.vol * x.neg), Math.round(x.vol * (x.pos ?? 0)), x.eng || 0, n(x.indice, 2)];
    });
    return [new Date(h.t).toLocaleString("pt-BR"), ...cols].join(";");
  });
  const csv = "﻿" + [cab.join(";"), ...linhas].join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  a.download = `sismo-${est.slug}-${ultimo.e.fonte}-${new Date(de).toISOString().slice(0, 10)}_${new Date(ate).toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
window.sismoExportarCsv = exportarCsv;

$("[data-csv]").addEventListener("click", exportarCsv);
$("[data-imprimir]").addEventListener("click", () => window.print());

assinar((e, mudou) => {
  if (`${e.marca}|${e.fonte}` !== carregado && (mudou.has("marca") || mudou.has("fonte") || !carregado)) { carregar(e); return; }
  render(e);
});

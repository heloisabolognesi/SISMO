/** Comparativo de estações: streamgraph, sentimento, tópicos e classificação. */
import { dica } from "../componentes/efeitos.js";
import { teclas } from "../componentes/instrumentos.js";
import { dados } from "../../../js/dados/fonte.js";
import { dataCurta, dec, escapar, int, mag, pct, sinalPct } from "../../../js/dados/formato.js";

const d3 = window.d3;
const $ = (s) => document.querySelector(s);
const todas = await dados.estacoes();
const params = new URLSearchParams(location.search);
let escolhidas = (params.get("estacoes") || "ifood,nubank,correios").split(",").filter((s) => todas.some((e) => e.slug === s)).slice(0, 5);
if (escolhidas.length < 2) escolhidas = ["ifood", "nubank"];

teclas($("[data-teclas]"), todas.map((e) => ({ valor: e.slug, codigo: e.codigo, nome: e.nome })), escolhidas, (v) => {
  escolhidas = todas.filter((e) => v.includes(e.slug)).map((e) => e.slug);
  history.replaceState(null, "", `?estacoes=${escolhidas.join(",")}`);
  render();
}, { multi: true, min: 2, max: 5 });

/** Tramas de impressão: uma por estação, só em tinta. */
const TRAMAS = [
  (p) => p.append("rect").attr("width", 6).attr("height", 6).style("fill", "rgb(var(--tinta))"),
  (p) => p.append("path").attr("d", "M-1 1 L1 -1 M0 6 L6 0 M5 7 L7 5").style("stroke", "rgb(var(--tinta))").attr("stroke-width", 1.3),
  (p) => p.append("circle").attr("cx", 3).attr("cy", 3).attr("r", 1.25).style("fill", "rgb(var(--tinta))"),
  (p) => p.append("path").attr("d", "M0 1.5 H6 M0 4.5 H6").style("stroke", "rgb(var(--tinta))").attr("stroke-width", 0.9),
  (p) => p.append("path").attr("d", "M0 0 L6 6 M6 0 L0 6").style("stroke", "rgb(var(--tinta))").attr("stroke-width", 0.7),
];
const amostraTrama = (i) => `<svg width="22" height="12" class="inline-block align-middle border border-tinta"><rect width="22" height="12" fill="url(#trama-${i})"/></svg>`;

async function metricas(slug) {
  const h = await dados.historico(slug);
  const vol = d3.sum(h.horas, (x) => x.vol);
  const neg = d3.sum(h.horas, (x) => x.vol * x.neg) / vol;
  // Dados reais trazem a proporção de positivos por hora; o simulador usa uma aproximação.
  const pos = h.horas[0]?.pos !== undefined ? d3.sum(h.horas, (x) => x.vol * x.pos) / (vol || 1) : (1 - neg) * 0.52;
  const ult7 = d3.sum(h.horas.slice(-168), (x) => x.vol);
  const ant7 = d3.sum(h.horas.slice(-336, -168), (x) => x.vol);
  return { est: h.estacao, h, vol, neg, pos, score: pos - neg, variacao: ult7 / ant7 - 1, abalos: h.abalos.length, maior: d3.max(h.abalos, (a) => a.magnitude) || 0 };
}

async function render() {
  const ms = await Promise.all(escolhidas.map(metricas));
  const total = d3.sum(ms, (m) => m.vol);
  const lider = ms.slice().sort((a, b) => b.vol - a.vol)[0];
  const pior = ms.slice().sort((a, b) => a.score - b.score)[0];
  $("[data-resumo]").textContent = `${lider.est.nome} lidera a conversa com ${pct(lider.vol / total)} das menções entre as ${ms.length} estações comparadas. ` +
    `${pior.est.nome} tem o pior sentimento médio (${pior.score >= 0 ? "+" : "−"}${dec(Math.abs(pior.score))}).`;

  // Barra de share total
  $("[data-share-total]").innerHTML = `
    <div class="flex w-full h-[18px] border border-tinta">${ms.map((m, i) => `<div class="h-full border-r border-papel last:border-r-0" style="width:${(m.vol / total) * 100}%"><svg width="100%" height="100%"><rect width="100%" height="100%" fill="url(#trama-${i})"/></svg></div>`).join("")}</div>
    <div class="flex flex-wrap gap-x-6 gap-y-1 mt-2 font-mono text-[12px]">${ms.map((m, i) => `<span class="flex items-center gap-2">${amostraTrama(i)} ${escapar(m.est.nome)} <span class="num">${pct(m.vol / total, 1)}</span></span>`).join("")}</div>`;

  stream(ms);
  sentimento(ms);
  matriz(ms);
  ranking(ms, total);
}

function stream(ms) {
  const el = $("[data-stream]");
  el.innerHTML = "";
  const W = el.clientWidth || 1000, H = W < 640 ? 260 : 380, m = { t: 16, b: 30 };
  const passo = 6;
  const n = ms[0].h.horas.length / passo;
  const linhas = d3.range(n).map((k) => {
    const o = { t: ms[0].h.horas[k * passo].t };
    for (const mm of ms) o[mm.est.slug] = d3.sum(mm.h.horas.slice(k * passo, k * passo + passo), (x) => x.vol);
    return o;
  });
  const chaves = ms.map((mm) => mm.est.slug);
  const serie = d3.stack().keys(chaves).offset(d3.stackOffsetWiggle).order(d3.stackOrderInsideOut)(linhas);
  const x = d3.scaleTime().domain(d3.extent(linhas, (d) => d.t)).range([0, W]);
  const y = d3.scaleLinear().domain([d3.min(serie, (s) => d3.min(s, (d) => d[0])), d3.max(serie, (s) => d3.max(s, (d) => d[1]))]).range([H - m.b, m.t]);

  const svg = d3.select(el).append("svg").attr("width", W).attr("height", H).attr("class", "block text-tinta");
  const defs = svg.append("defs");
  TRAMAS.forEach((fn, i) => {
    const p = defs.append("pattern").attr("id", `trama-${i}`).attr("patternUnits", "userSpaceOnUse").attr("width", 6).attr("height", 6);
    p.append("rect").attr("width", 6).attr("height", 6).style("fill", "rgb(var(--papel))");
    fn(p);
  });
  // Tramas também disponíveis para a barra de share (fora deste SVG).
  const defsGlobais = document.getElementById("tramas-globais") || (() => {
    const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    s.id = "tramas-globais"; s.setAttribute("width", 0); s.setAttribute("height", 0); s.style.position = "absolute";
    document.body.appendChild(s); return s;
  })();
  defsGlobais.innerHTML = defs.node().outerHTML;

  const area = d3.area().x((d) => x(d.data.t)).y0((d) => y(d[0])).y1((d) => y(d[1])).curve(d3.curveBasis);
  const camadas = svg.append("g").selectAll("path").data(serie).join("path")
    .attr("d", area).attr("fill", (_, i) => `url(#trama-${chaves.indexOf(serie[i].key)})`)
    .style("stroke", "rgb(var(--papel))").attr("stroke-width", 1.2);
  svg.append("g").selectAll("path").data(serie).join("path")
    .attr("d", d3.line().x((d) => x(d.data.t)).y((d) => y(d[1])).curve(d3.curveBasis))
    .attr("fill", "none").style("stroke", "rgb(var(--tinta))").attr("stroke-width", 0.8);

  // Rótulos no ponto mais largo de cada fluxo.
  svg.append("g").selectAll("text").data(serie).join("text")
    .each(function (s) {
      const i = d3.maxIndex(s, (d) => d[1] - d[0]);
      d3.select(this).attr("x", Math.min(W - 70, Math.max(70, x(s[i].data.t)))).attr("y", y((s[i][0] + s[i][1]) / 2) + 6);
    })
    .attr("text-anchor", "middle").attr("class", "font-display").style("font-stretch", "68%").style("font-variation-settings", '"wdth" 68')
    .attr("font-weight", 800).attr("font-size", 20).style("fill", "rgb(var(--tinta))")
    .style("paint-order", "stroke").style("stroke", "rgb(var(--papel))").attr("stroke-width", 6).attr("stroke-linejoin", "round")
    .text((s) => ms.find((mm) => mm.est.slug === s.key).est.nome);

  svg.append("g").attr("transform", `translate(0,${H - m.b + 6})`).call(d3.axisBottom(x).ticks(W < 640 ? 5 : 10).tickFormat(dataCurta).tickSizeOuter(0))
    .call((g) => g.selectAll("text").attr("class", "font-mono").attr("font-size", 10));

  // Leitura por data (agulha vertical + dica)
  const agulha = svg.append("line").attr("y1", m.t).attr("y2", H - m.b).style("stroke", "rgb(var(--sinal))").attr("stroke-width", 1.2).attr("visibility", "hidden");
  svg.on("mousemove", (ev) => {
    const [mx] = d3.pointer(ev);
    const k = Math.max(0, Math.min(linhas.length - 1, Math.round((mx / W) * (linhas.length - 1))));
    const d = linhas[k];
    const tot = d3.sum(chaves, (c) => d[c]);
    agulha.attr("x1", x(d.t)).attr("x2", x(d.t)).attr("visibility", "visible");
    dica.mostrar(`<div class="rotulo">${dataCurta(d.t)} · janela de 6 h</div>` +
      chaves.map((c, i) => `<div class="flex justify-between gap-4 font-mono text-[12px] mt-1"><span>${amostraTrama(i)} ${escapar(ms[i].est.nome)}</span><span class="num">${int(d[c])} · ${pct(d[c] / tot)}</span></div>`).join(""),
      ev.pageX, ev.pageY);
  }).on("mouseleave", () => { agulha.attr("visibility", "hidden"); dica.esconder(); });
  camadas.on("mouseenter", function () { d3.select(this).style("stroke", "rgb(var(--sinal))").attr("stroke-width", 2); })
    .on("mouseleave", function () { d3.select(this).style("stroke", "rgb(var(--papel))").attr("stroke-width", 1.2); });
}

function sentimento(ms) {
  const x = d3.scaleLinear().domain([-0.6, 0.6]).range([0, 100]).clamp(true);
  $("[data-sentimento]").innerHTML = `
    <div class="grid grid-cols-[7.5rem_1fr_3.5rem] items-center gap-x-3 pt-3 font-mono text-[10px] text-grafite">
      <span></span><div class="flex justify-between"><span>−0,6</span><span>0</span><span>+0,6</span></div><span></span>
    </div>
    ${ms.slice().sort((a, b) => b.score - a.score).map((m) => `
      <div class="grid grid-cols-[7.5rem_1fr_3.5rem] items-center gap-x-3 py-3 border-b border-linha">
        <span class="font-display cond font-semibold text-[18px] truncate">${escapar(m.est.nome)}</span>
        <div class="relative h-5">
          <span class="absolute inset-x-0 top-1/2 h-px bg-linha"></span>
          <span class="absolute left-1/2 top-0 bottom-0 w-px bg-tinta"></span>
          <span class="absolute top-1/2 h-[3px] -translate-y-1/2 ${m.score < 0 ? "bg-sinal" : "bg-cobalto"}" style="left:${Math.min(50, x(m.score))}%;width:${Math.abs(x(m.score) - 50)}%"></span>
          <span class="absolute top-1/2 w-[11px] h-[11px] -translate-x-1/2 -translate-y-1/2 border-2 border-tinta ${m.score < 0 ? "bg-sinal" : "bg-cobalto"}" style="left:${x(m.score)}%"></span>
        </div>
        <span class="num text-right text-[13px]">${m.score >= 0 ? "+" : "−"}${dec(Math.abs(m.score))}</span>
      </div>`).join("")}
    <p class="mt-3 font-mono text-[11px] text-grafite">score = % positivos − % negativos no período.</p>`;
}

function matriz(ms) {
  const presenca = new Map();
  for (const m of ms) for (const p of m.h.placas) for (const t of p.termos) {
    if (!presenca.has(t)) presenca.set(t, new Set());
    presenca.get(t).add(m.est.slug);
  }
  const termos = [...presenca.entries()].sort((a, b) => b[1].size - a[1].size || a[0].localeCompare(b[0])).slice(0, 18);
  const compart = termos.filter(([, s]) => s.size > 1).length;
  $("[data-matriz]").innerHTML = `
    <table class="w-full min-w-[460px] text-[13px]">
      <thead><tr class="border-b border-tinta">
        <th class="py-2 text-left rotulo font-normal">termo</th>
        ${ms.map((m) => `<th class="py-2 px-1 font-display cond font-semibold text-[14px] uppercase text-center">${escapar(m.est.nome)}</th>`).join("")}
        <th class="py-2 rotulo font-normal text-right">tipo</th>
      </tr></thead>
      <tbody>${termos.map(([t, s], i) => `
        <tr class="${i === compart - 1 ? "border-b-2 border-tinta" : "border-b border-linha"}">
          <td class="py-1.5 font-mono">${escapar(t)}</td>
          ${ms.map((m) => `<td class="text-center">${s.has(m.est.slug) ? `<span class="inline-block w-3 h-3 ${s.size > 1 ? "bg-sinal" : "bg-tinta"}"></span>` : '<span class="inline-block w-3 h-px bg-linha align-middle"></span>'}</td>`).join("")}
          <td class="text-right rotulo ${s.size > 1 ? "text-sinal" : ""}">${s.size > 1 ? "compartilhado" : "exclusivo"}</td>
        </tr>`).join("")}</tbody>
    </table>
    <p class="mt-3 font-mono text-[11px] text-grafite">${compart} termo(s) compartilhado(s): pontos onde uma crise de uma marca pode respingar na outra.</p>`;
}

function ranking(ms, total) {
  const linhas = ms.slice().sort((a, b) => b.vol - a.vol);
  const th = (t, cls = "") => `<th class="py-2 px-2 rotulo font-normal ${cls}">${t}</th>`;
  $("[data-ranking]").innerHTML = `
    <thead><tr class="border-b border-tinta text-left">
      ${th("pos.")}${th("estação")}${th("menções 30 d", "text-right")}${th("share", "text-right")}${th("7 d vs. 7 d ant.", "text-right")}${th("% negativos", "text-right")}${th("sentimento", "text-right")}${th("abalos", "text-right")}${th("maior M", "text-right")}
    </tr></thead>
    <tbody>${linhas.map((m, i) => `
      <tr class="border-b border-linha align-baseline">
        <td class="py-3 px-2 font-display cond-x font-black text-[34px] leading-none num">${i + 1}º</td>
        <td class="py-3 px-2"><span class="font-display cond font-bold text-[24px] leading-none">${escapar(m.est.nome)}</span><span class="block rotulo mt-1">${escapar(m.est.setor)}</span></td>
        <td class="py-3 px-2 num text-right">${int(m.vol)}</td>
        <td class="py-3 px-2 num text-right">${pct(m.vol / total, 1)}</td>
        <td class="py-3 px-2 num text-right">${sinalPct(m.variacao)}</td>
        <td class="py-3 px-2 num text-right ${m.neg > 0.45 ? "text-sinal" : ""}">${pct(m.neg, 1)}</td>
        <td class="py-3 px-2 num text-right">${m.score >= 0 ? "+" : "−"}${dec(Math.abs(m.score))}</td>
        <td class="py-3 px-2 num text-right">${m.abalos}</td>
        <td class="py-3 px-2 num text-right ${m.maior >= 6 ? "text-sinal font-semibold" : ""}">${mag(m.maior).replace(".", ",")}</td>
      </tr>`).join("")}</tbody>`;
}

render();
let espera;
window.addEventListener("resize", () => { clearTimeout(espera); espera = setTimeout(render, 250); });
window.addEventListener("sismo:turno", () => setTimeout(render, 450));

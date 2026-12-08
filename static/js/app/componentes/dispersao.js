/**
 * Dispersão sentimento médio (x) × volume diário (y) com o rastro dos últimos
 * dias de cada série: mostra para onde a percepção de cada marca está indo.
 * Séries em cinza com rótulo direto no ponto mais recente; passar o mouse (ou
 * focar pelo teclado) destaca a série.
 *
 * series = [{ id, rotulo, pontos: [{ t, x, y }] }]  (pontos em ordem cronológica)
 */
import { dataCurta, escapar, int } from "../../dados/formato.js";

const d3 = window.d3;

export function dispersao(container, { altura = 300, rotuloX = "sentimento médio", rotuloY = "menções por dia", descricao = "" } = {}) {
  container.classList.add("grafico");
  container.setAttribute("role", "img");
  if (descricao) container.setAttribute("aria-label", descricao);
  const m = { t: 12, r: 24, b: 34, l: 46 };
  const svg = d3.select(container).append("svg");
  const gGrade = svg.append("g").attr("class", "grade");
  const gEixoX = svg.append("g").attr("class", "eixo");
  const gEixoY = svg.append("g").attr("class", "eixo");
  const gZero = svg.append("line").style("stroke", "var(--borda-forte)").attr("stroke-dasharray", "2 3");
  const gSeries = svg.append("g");
  const rx = svg.append("text").attr("class", "rotulo-direto").attr("text-anchor", "end");
  const ry = svg.append("text").attr("class", "rotulo-direto");
  const leitura = d3.select(container).append("div").attr("class", "leitura").attr("hidden", true);
  let series = [], foco = null, W = 0;

  function desenhar() {
    W = Math.max(260, container.clientWidth);
    svg.attr("width", W).attr("height", altura);
    const todos = series.flatMap((s) => s.pontos);
    const maxAbs = Math.min(1, Math.max(0.2, d3.max(todos, (p) => Math.abs(p.x)) || 0.2) * 1.15);
    const x = d3.scaleLinear().domain([-maxAbs, maxAbs]).range([m.l, W - m.r]).nice();
    const y = d3.scaleLinear().domain([0, (d3.max(todos, (p) => p.y) || 1) * 1.1]).range([altura - m.b, m.t]).nice();
    gGrade.attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(4).tickSize(-(W - m.l - m.r)).tickFormat(""));
    gEixoY.attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(4).tickSize(0).tickPadding(8).tickFormat((v) => int(v))).call((g) => g.select(".domain").remove());
    gEixoX.attr("transform", `translate(0,${altura - m.b})`).call(d3.axisBottom(x).ticks(5).tickSizeOuter(0).tickSize(3).tickFormat((v) => `${v > 0 ? "+" : ""}${v.toFixed(1).replace(".", ",")}`));
    gZero.attr("x1", x(0)).attr("x2", x(0)).attr("y1", m.t).attr("y2", altura - m.b);
    rx.attr("x", W - m.r).attr("y", altura - 4).text(`${rotuloX} →`);
    ry.attr("x", m.l + 4).attr("y", m.t + 10).text(`↑ ${rotuloY}`);

    const linha = d3.line().x((p) => x(p.x)).y((p) => y(p.y));
    const g = gSeries.selectAll("g.serie").data(series, (s) => s.id).join((en) => {
      const gg = en.append("g").attr("class", "serie").attr("tabindex", 0).style("cursor", "default");
      gg.append("path").attr("class", "rastro").attr("fill", "none");
      gg.append("g").attr("class", "pontos");
      gg.append("text").attr("class", "rotulo-direto");
      return gg;
    });
    g.attr("aria-label", (s) => `${s.rotulo}: ${s.pontos.length} dias`)
      .on("pointerenter focus", (_, s) => { foco = s.id; pintar(); })
      .on("pointerleave blur", () => { foco = null; pintar(); leitura.attr("hidden", true); });
    g.select(".rastro").attr("d", (s) => linha(s.pontos));
    g.select(".pontos").selectAll("circle").data((s) => s.pontos.map((p, i) => ({ ...p, s, ult: i === s.pontos.length - 1, i, n: s.pontos.length })))
      .join("circle").attr("cx", (p) => x(p.x)).attr("cy", (p) => y(p.y)).attr("r", (p) => (p.ult ? 5 : 2.2))
      .on("pointerenter", (ev, p) => {
        leitura.attr("hidden", null).html(`<div class="hora">${escapar(p.s.rotulo)} · ${dataCurta(p.t)}</div>
          <div class="linha"><span>sentimento</span><span>${p.x >= 0 ? "+" : "−"}${Math.abs(p.x).toFixed(2).replace(".", ",")}</span></div>
          <div class="linha"><span>menções</span><span>${int(p.y)}</span></div>`);
        const lw = leitura.node().offsetWidth;
        leitura.style("left", `${x(p.x) + 12 + lw > W ? x(p.x) - lw - 12 : x(p.x) + 12}px`).style("top", `${Math.max(4, y(p.y) - 30)}px`);
      });
    g.select("text").attr("x", (s) => x(s.pontos.at(-1)?.x ?? 0) + 8).attr("y", (s) => y(s.pontos.at(-1)?.y ?? 0) + 4).text((s) => s.rotulo);
    pintar();
  }

  function pintar() {
    const g = gSeries.selectAll("g.serie");
    g.select(".rastro").style("stroke", (s) => (s.id === foco ? "var(--destaque)" : "var(--grafico-3)")).attr("stroke-width", (s) => (s.id === foco ? 2 : 1.2));
    g.select(".pontos").selectAll("circle").style("fill", (p) => (p.s.id === foco ? "var(--destaque)" : p.ult ? "var(--grafico-1)" : "var(--grafico-3)"))
      .style("opacity", (p) => (foco && p.s.id !== foco ? 0.35 : 0.35 + 0.65 * ((p.i + 1) / p.n)));
    g.select("text").attr("class", (s) => `rotulo-direto${s.id === foco ? " forte" : ""}`).style("opacity", (s) => (foco && s.id !== foco ? 0.5 : 1));
    if (foco) g.filter((s) => s.id === foco).raise();
  }

  new ResizeObserver(() => { if (Math.abs(container.clientWidth - W) > 2 && series.length) desenhar(); }).observe(container);
  window.addEventListener("sismo:tema", () => series.length && desenhar());
  return { definir(novas) { series = novas; desenhar(); } };
}

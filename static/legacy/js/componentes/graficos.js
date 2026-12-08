/** Pequenos gráficos D3 compartilhados entre telas. */
import { dataCurta } from "../../../js/dados/formato.js";

const d3 = window.d3;

/** Escala divergente de sentimento: vermelho-sinal ↔ grafite ↔ cobalto. */
export function corSentimento() {
  const css = (n) => `rgb(${getComputedStyle(document.documentElement).getPropertyValue(`--${n}`).trim().split(/\s+/).join(",")})`;
  return d3.scaleLinear().domain([-0.6, 0, 0.6]).range([css("sinal"), css("grafite"), css("cobalto")]).clamp(true).interpolate(d3.interpolateLab);
}

/** Sparkline com régua: série de valores diários (último ponto destacado). */
export function sparkline(container, serie, { altura = 70, inicio = Date.now() - (serie.length - 1) * 864e5, passo = 864e5 } = {}) {
  const largura = 320, m = { t: 6, r: 6, b: 16, l: 4 };
  const svg = d3.select(container).append("svg").attr("viewBox", `0 0 ${largura} ${altura}`).attr("width", "100%").attr("height", altura).attr("class", "text-tinta overflow-visible");
  const x = d3.scaleLinear().domain([0, serie.length - 1]).range([m.l, largura - m.r]);
  const y = d3.scaleLinear().domain([0, d3.max(serie) * 1.1 || 1]).range([altura - m.b, m.t]);
  svg.append("g").selectAll("line").data(d3.range(0, serie.length)).join("line")
    .attr("x1", (i) => x(i)).attr("x2", (i) => x(i)).attr("y1", altura - m.b).attr("y2", (i) => altura - m.b + (i % 7 === 0 ? 5 : 2.5))
    .attr("stroke", "currentColor").attr("stroke-width", 0.7);
  svg.append("line").attr("x1", m.l).attr("x2", largura - m.r).attr("y1", altura - m.b + 0.5).attr("y2", altura - m.b + 0.5).attr("stroke", "currentColor");
  svg.append("path").datum(serie).attr("d", d3.area().x((_, i) => x(i)).y0(altura - m.b).y1((v) => y(v)).curve(d3.curveStepAfter))
    .style("fill", "rgb(var(--tinta) / 0.07)");
  svg.append("path").datum(serie).attr("d", d3.line().x((_, i) => x(i)).y((v) => y(v)).curve(d3.curveStepAfter))
    .attr("fill", "none").attr("stroke", "currentColor").attr("stroke-width", 1.2);
  const ult = serie.length - 1;
  svg.append("circle").attr("cx", x(ult)).attr("cy", y(serie[ult])).attr("r", 3).style("fill", "rgb(var(--sinal))");
  svg.append("text").attr("x", m.l).attr("y", altura - 2).attr("font-size", 9).attr("class", "font-mono").style("fill", "rgb(var(--grafite))").text(dataCurta(inicio));
  svg.append("text").attr("x", largura - m.r).attr("y", altura - 2).attr("text-anchor", "end").attr("font-size", 9).attr("class", "font-mono").style("fill", "rgb(var(--grafite))").text(dataCurta(inicio + passo * ult));
  return svg;
}

/** Escala horizontal -1..+1 com marcador (sentimento médio). */
export function escalaSentimento(valor, { largura = 180 } = {}) {
  const p = ((Math.max(-1, Math.min(1, valor)) + 1) / 2) * 100;
  return `<span class="relative inline-block align-middle h-3" style="width:${largura}px">
    <span class="absolute inset-x-0 top-1/2 h-px bg-tinta"></span>
    <span class="absolute left-0 top-0 h-3 w-px bg-tinta"></span><span class="absolute left-1/2 top-0 h-3 w-px bg-tinta"></span><span class="absolute right-0 top-0 h-3 w-px bg-tinta"></span>
    <span class="absolute top-[-3px] w-[7px] h-[18px] -translate-x-1/2 ${valor < -0.15 ? "bg-sinal" : valor > 0.15 ? "bg-cobalto" : "bg-grafite"}" style="left:${p}%"></span>
  </span>`;
}

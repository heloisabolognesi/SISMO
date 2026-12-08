/**
 * Streamgraph sóbrio: camadas em tons de cinza alternados, a camada em foco no
 * destaque, rótulos diretos no ponto mais largo de cada camada, brush ligado ao
 * store e leitura dos valores ao passar o mouse.
 *
 * dados = [{ t, [chave]: n }], camadas = [{ chave, rotulo }]
 */
import { escapar, int } from "../../dados/formato.js";
import { formatarInstante, intervaloTicks } from "./serie.js";

const d3 = window.d3;

export function fluxo(container, { altura = 260, aoSelecionar = null, aoClicar = null, descricao = "" } = {}) {
  container.classList.add("grafico");
  container.setAttribute("role", "img");
  if (descricao) container.setAttribute("aria-label", descricao);
  const m = { t: 8, r: 12, b: 22, l: 12 };
  const svg = d3.select(container).append("svg");
  const gCamadas = svg.append("g");
  const gRotulos = svg.append("g");
  const gEixo = svg.append("g").attr("class", "eixo");
  const gBrush = svg.append("g").attr("class", "brush");
  const mira = svg.append("line").attr("class", "mira").attr("visibility", "hidden");
  const leitura = d3.select(container).append("div").attr("class", "leitura").attr("hidden", true);
  const x = d3.scaleTime(), y = d3.scaleLinear();
  let W = 0, dados = [], camadas = [], foco = null, selecao = null, dominio = null, movendo = false;

  const pincel = d3.brushX().on("end", (ev) => {
    if (movendo || !ev.sourceEvent) return;
    if (!ev.selection) { aoSelecionar?.(null); return; }
    const [a, b] = ev.selection.map(x.invert).map(Number);
    aoSelecionar?.(b - a < 60e3 ? null : [a, b]);
  });

  function desenhar() {
    W = Math.max(240, container.clientWidth);
    svg.attr("width", W).attr("height", altura);
    x.domain(dominio || d3.extent(dados, (d) => d.t)).range([m.l, W - m.r]);
    const chaves = camadas.map((c) => c.chave);
    const pilha = d3.stack().keys(chaves).offset(d3.stackOffsetWiggle).order(d3.stackOrderInsideOut).value((d, k) => d[k] || 0)(dados);
    const ymin = d3.min(pilha, (s) => d3.min(s, (d) => d[0])) ?? 0, ymax = d3.max(pilha, (s) => d3.max(s, (d) => d[1])) ?? 1;
    y.domain([ymin, ymax === ymin ? ymin + 1 : ymax]).range([altura - m.b, m.t]);
    const area = d3.area().x((d) => x(d.data.t)).y0((d) => y(d[0])).y1((d) => y(d[1])).curve(d3.curveBasis);
    const tons = ["var(--grafico-3)", "var(--borda-forte)"];
    gCamadas.selectAll("path").data(pilha, (s) => s.key).join("path")
      .attr("d", area)
      .style("fill", (s, i) => (s.key === foco ? "var(--destaque)" : tons[i % 2]))
      .style("fill-opacity", (s) => (foco && s.key !== foco ? 0.55 : 0.95))
      .style("stroke", "var(--superficie)").attr("stroke-width", 0.8)
      .style("cursor", aoClicar ? "pointer" : null)
      .on("click", (ev, s) => aoClicar?.(s.key));
    // Rótulos diretos no ponto mais largo (só camadas com espaço).
    const rot = pilha.map((s) => {
      const i = d3.maxIndex(s, (d) => d[1] - d[0]);
      const larg = y(s[i][0]) - y(s[i][1]);
      return { s, d: s[i], larg };
    }).filter((r) => r.larg >= 13);
    gRotulos.selectAll("text").data(rot, (r) => r.s.key).join("text")
      .attr("class", (r) => `rotulo-direto${r.s.key === foco ? " forte" : ""}`)
      .attr("x", (r) => Math.min(W - m.r - 80, Math.max(m.l + 4, x(r.d.data.t) - 40)))
      .attr("y", (r) => (y(r.d[0]) + y(r.d[1])) / 2 + 4)
      .style("pointer-events", "none")
      .text((r) => camadas.find((c) => c.chave === r.s.key)?.rotulo || r.s.key);
    const span = x.domain()[1] - x.domain()[0];
    gEixo.attr("transform", `translate(0,${altura - m.b})`)
      // Até 2 dias: "HH:mm"; acima: só "dd/mm".
      .call(d3.axisBottom(x).ticks(intervaloTicks(span, W - m.l - m.r)).tickSizeOuter(0).tickSize(3)
        .tickFormat((t) => (span > 2 * 864e5 ? formatarInstante(t, span).split(" ")[0] : formatarInstante(t, 0))));
    if (aoSelecionar) {
      pincel.extent([[m.l, m.t], [W - m.r, altura - m.b]]);
      gBrush.call(pincel);
      gBrush.select(".overlay").style("cursor", "crosshair");
      gBrush.lower(); gCamadas.lower();
      moverBrush();
    }
  }
  function moverBrush() {
    if (!aoSelecionar) return;
    movendo = true;
    const [d0, d1] = x.domain();
    gBrush.call(pincel.move, selecao && selecao[1] > d0 && selecao[0] < d1 ? [x(Math.max(selecao[0], d0)), x(Math.min(selecao[1], d1))] : null);
    movendo = false;
  }

  svg.on("pointermove", (ev) => {
    if (!dados.length) return;
    const [px] = d3.pointer(ev);
    const i = d3.bisector((d) => d.t).center(dados, x.invert(px));
    const d = dados[Math.max(0, Math.min(dados.length - 1, i))];
    mira.attr("visibility", "visible").attr("x1", x(d.t)).attr("x2", x(d.t)).attr("y1", m.t).attr("y2", altura - m.b);
    const ordem = camadas.slice().sort((a, b) => (d[b.chave] || 0) - (d[a.chave] || 0)).filter((c) => d[c.chave]).slice(0, 6);
    leitura.attr("hidden", ordem.length ? null : true).html(`<div class="hora">${formatarInstante(d.t, x.domain()[1] - x.domain()[0])}</div>` +
      ordem.map((c) => `<div class="linha"><span${c.chave === foco ? ' style="font-weight:600"' : ""}>${escapar(c.rotulo)}</span><span>${int(d[c.chave])}</span></div>`).join(""));
    const lw = leitura.node().offsetWidth;
    leitura.style("left", `${x(d.t) + 12 + lw > W ? x(d.t) - lw - 12 : x(d.t) + 12}px`);
  }).on("pointerleave", () => { mira.attr("visibility", "hidden"); leitura.attr("hidden", true); });

  new ResizeObserver(() => { if (Math.abs(container.clientWidth - W) > 2 && dados.length) desenhar(); }).observe(container);
  window.addEventListener("sismo:tema", () => dados.length && desenhar());

  return {
    definir(novos, novasCamadas, opcoes = {}) {
      dados = novos; camadas = novasCamadas;
      if ("foco" in opcoes) foco = opcoes.foco;
      if ("selecao" in opcoes) selecao = opcoes.selecao;
      if ("dominio" in opcoes) dominio = opcoes.dominio;
      desenhar();
    },
  };
}

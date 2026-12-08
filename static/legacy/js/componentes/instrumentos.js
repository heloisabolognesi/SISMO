/**
 * Instrumentos: régua de magnitude (escala 0–10 com ponteiro), dial seletor
 * de estação e helicorder (registro empilhado em linhas, como nos
 * observatórios sismológicos).
 */
import { classeMagnitude, escapar } from "../../../js/dados/formato.js";
import { magnitudeDeZ } from "../../../js/dados/sim.js";

const d3 = window.d3;

// --- Régua de magnitude ---------------------------------------------------
export function reguaMagnitude(container, { altura = 300, limiarZ = 2.5 } = {}) {
  const largura = 118;
  const m = { t: 8, b: 8 };
  const svg = d3.select(container).append("svg")
    .attr("viewBox", `0 0 ${largura} ${altura}`).attr("width", largura).attr("height", altura)
    .attr("class", "overflow-visible text-tinta").attr("aria-hidden", "true");
  const y = d3.scaleLinear().domain([0, 10]).range([altura - m.b, m.t]);

  const faixas = [[0, 2, "micro"], [2, 4, "leve"], [4, 6, "moderado"], [6, 8, "forte"], [8, 10, "severo"]];
  const rotulosFaixa = svg.append("g").selectAll("text").data(faixas).join("text")
    .attr("x", largura - 2).attr("y", (d) => y((d[0] + d[1]) / 2) + 3)
    .attr("text-anchor", "end").attr("class", "font-mono").attr("font-size", 9)
    .style("fill", "rgb(var(--grafite))").text((d) => d[2].toUpperCase());

  const eixoX = 34;
  svg.append("line").attr("x1", eixoX).attr("x2", eixoX).attr("y1", y(0)).attr("y2", y(10))
    .attr("stroke", "currentColor");
  const ticks = d3.range(0, 10.01, 0.25);
  svg.append("g").selectAll("line").data(ticks).join("line")
    .attr("x1", eixoX).attr("x2", (d) => eixoX + (d % 1 === 0 ? 14 : d % 0.5 === 0 ? 8 : 4))
    .attr("y1", (d) => Math.round(y(d)) + 0.5).attr("y2", (d) => Math.round(y(d)) + 0.5)
    .attr("stroke", "currentColor").attr("stroke-width", (d) => (d % 1 === 0 ? 1.2 : 0.8));
  svg.append("g").selectAll("text").data(d3.range(0, 11)).join("text")
    .attr("x", eixoX - 6).attr("y", (d) => y(d) + 3.5).attr("text-anchor", "end")
    .attr("class", "font-mono").attr("font-size", 10).attr("fill", "currentColor").text((d) => d);

  // Limiar de alerta da estação (magnitude correspondente ao z-score limite).
  const limiar = svg.append("g");
  const desenharLimiar = (z) => {
    const ml = magnitudeDeZ(z);
    limiar.selectAll("*").remove();
    // Esconde o nome da faixa que ficaria embaixo do rótulo do limiar.
    rotulosFaixa.attr("visibility", (d) => (Math.abs((d[0] + d[1]) / 2 - ml) < 0.7 ? "hidden" : "visible"));
    limiar.append("line").attr("x1", eixoX).attr("x2", largura).attr("y1", y(ml)).attr("y2", y(ml))
      .style("stroke", "rgb(var(--sinal))").attr("stroke-dasharray", "2 2");
    limiar.append("text").attr("x", largura - 2).attr("y", y(ml) + 10).attr("font-size", 8.5).attr("text-anchor", "end")
      .attr("class", "font-mono").style("fill", "rgb(var(--sinal))").text(`LIMIAR z≥${String(z).replace(".", ",")}`);
  };
  desenharLimiar(limiarZ);

  const ponteiro = svg.append("g").attr("transform", `translate(0,${y(0)})`)
    .style("transition", "transform 700ms cubic-bezier(.3,.7,.2,1)");
  ponteiro.append("path").attr("d", "M2 -6 L14 0 L2 6 Z").style("fill", "rgb(var(--sinal))");
  ponteiro.append("line").attr("x1", 14).attr("x2", eixoX + 16).style("stroke", "rgb(var(--sinal))").attr("stroke-width", 1.6);

  return {
    definir(mag) { ponteiro.attr("transform", `translate(0,${y(Math.max(0, Math.min(10, mag)))})`); },
    limiar: desenharLimiar,
  };
}

// --- Dial seletor de estação ---------------------------------------------
export function dialEstacoes(container, estacoes, selecionada, aoMudar, { tamanho = 210 } = {}) {
  const S = tamanho, c = S / 2, rTick = S * 0.27, rRotulo = S * 0.43;
  const n = estacoes.length;
  const angulo = (i) => -135 + (270 * i) / Math.max(1, n - 1);
  const rad = (a) => ((a - 90) * Math.PI) / 180;

  container.innerHTML = "";
  container.classList.add("relative", "select-none");
  container.style.width = `${S}px`;
  container.style.height = `${S * 0.92}px`;
  container.setAttribute("role", "radiogroup");
  container.setAttribute("aria-label", "Seletor de estação");

  const svg = d3.select(container).append("svg").attr("width", S).attr("height", S).attr("class", "absolute inset-0 text-tinta");
  svg.append("circle").attr("cx", c).attr("cy", c).attr("r", rTick + 10).attr("fill", "none").style("stroke", "rgb(var(--linha))");
  for (let a = -135; a <= 135; a += 9) {
    const r1 = rTick + 4, r2 = rTick + (a % 27 === 0 ? 14 : 9);
    svg.append("line").attr("x1", c + r1 * Math.cos(rad(a))).attr("y1", c + r1 * Math.sin(rad(a)))
      .attr("x2", c + r2 * Math.cos(rad(a))).attr("y2", c + r2 * Math.sin(rad(a)))
      .attr("stroke", "currentColor").attr("stroke-width", 0.8);
  }
  // Botão (knob) serrilhado.
  const knob = svg.append("g").attr("transform", `translate(${c},${c})`);
  const serrilha = d3.range(0, 360, 10).map((a) => {
    const r = a % 20 === 0 ? rTick - 2 : rTick - 6;
    return [r * Math.cos((a * Math.PI) / 180), r * Math.sin((a * Math.PI) / 180)];
  });
  knob.append("path").attr("d", d3.line().curve(d3.curveLinearClosed)(serrilha))
    .style("fill", "rgb(var(--papel2))").attr("stroke", "currentColor");
  knob.append("circle").attr("r", rTick * 0.55).style("fill", "rgb(var(--papel))").attr("stroke", "currentColor");
  const indicador = knob.append("g").style("transition", "transform 380ms cubic-bezier(.3,.8,.3,1.15)");
  indicador.append("line").attr("y1", -rTick * 0.2).attr("y2", -rTick + 4).style("stroke", "rgb(var(--sinal))").attr("stroke-width", 3);

  const botoes = estacoes.map((e, i) => {
    const a = angulo(i);
    const b = document.createElement("button");
    b.type = "button";
    b.setAttribute("role", "radio");
    b.dataset.slug = e.slug;
    b.className = "absolute -translate-x-1/2 -translate-y-1/2 font-mono text-[10.5px] uppercase leading-tight text-center hover:text-sinal whitespace-nowrap";
    b.style.left = `${c + rRotulo * Math.cos(rad(a))}px`;
    b.style.top = `${c + rRotulo * Math.sin(rad(a))}px`;
    b.innerHTML = `<span class="block text-grafite">${e.codigo}</span>${escapar(e.nome)}`;
    b.addEventListener("click", () => selecionar(e.slug, true));
    container.appendChild(b);
    return b;
  });

  function selecionar(slug, avisar) {
    const i = Math.max(0, estacoes.findIndex((e) => e.slug === slug));
    indicador.style("transform", `rotate(${angulo(i)}deg)`);
    botoes.forEach((b, k) => {
      b.setAttribute("aria-checked", String(k === i));
      b.tabIndex = k === i ? 0 : -1;
      b.classList.toggle("font-semibold", k === i);
      b.classList.toggle("text-sinal", k === i);
    });
    if (avisar) aoMudar(estacoes[i].slug);
  }
  container.addEventListener("keydown", (ev) => {
    const i = botoes.findIndex((b) => b.getAttribute("aria-checked") === "true");
    const passo = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[ev.key];
    if (!passo) return;
    ev.preventDefault();
    const j = (i + passo + n) % n;
    selecionar(estacoes[j].slug, true);
    botoes[j].focus();
  });
  selecionar(selecionada, false);
  return { selecionar: (s) => selecionar(s, false) };
}

// --- Helicorder -----------------------------------------------------------
/**
 * Registro empilhado: cada linha é um dia (24 h), o traço é o volume horário
 * convertido em oscilação; horas com taxa de negativos acima do esperado
 * saem em vermelho.
 */
export function helicorder(container, horas, { dias = 7, negEsperado = 0.3, largura = 300, alturaLinha = 15 } = {}) {
  const fatia = horas.slice(-dias * 24);
  const maxVol = d3.max(fatia, (h) => h.vol / Math.max(1, h.esperado)) || 1;
  const H = dias * alturaLinha + 6;
  const svg = d3.select(container).append("svg").attr("viewBox", `0 0 ${largura} ${H}`)
    .attr("width", "100%").attr("height", H).attr("preserveAspectRatio", "none").attr("aria-hidden", "true");
  const x = d3.scaleLinear().domain([0, 24 * 8]).range([0, largura]);
  for (let d = 0; d < dias; d++) {
    const linha = fatia.slice(d * 24, d * 24 + 24);
    const y0 = 3 + d * alturaLinha + alturaLinha / 2;
    svg.append("line").attr("x1", 0).attr("x2", largura).attr("y1", y0).attr("y2", y0)
      .style("stroke", "rgb(var(--grade-forte))").attr("stroke-width", 0.6);
    // Cada hora vira 8 amostras de oscilação para parecer traço de agulha.
    const pts = [];
    const vermelhos = [];
    linha.forEach((h, i) => {
      const amp = Math.min(1, (h.vol / Math.max(1, h.esperado)) / maxVol) * (alturaLinha * 0.95);
      const ruim = h.neg > negEsperado + 0.12 || h.abalo !== null;
      for (let k = 0; k < 8; k++) {
        const fase = (i * 8 + k) * 2.3 + d;
        const yy = y0 + Math.sin(fase) * amp * 0.5 * (0.6 + 0.4 * Math.cos(fase * 0.37));
        pts.push([x(i * 8 + k), yy]);
        if (ruim) vermelhos.push([x(i * 8 + k), yy, i * 8 + k]);
      }
    });
    svg.append("path").attr("d", d3.line()(pts)).attr("fill", "none").style("stroke", "rgb(var(--tinta))").attr("stroke-width", 0.8);
    // Segmentos vermelhos sobrepostos onde houve vibração negativa.
    let seg = [];
    const fechar = () => { if (seg.length > 1) svg.append("path").attr("d", d3.line()(seg)).attr("fill", "none").style("stroke", "rgb(var(--sinal))").attr("stroke-width", 1.1); seg = []; };
    vermelhos.forEach((p, i) => { if (i && p[2] !== vermelhos[i - 1][2] + 1) fechar(); seg.push([p[0], p[1]]); });
    fechar();
  }
  return svg;
}

export { classeMagnitude };

// --- Seletor de canal (teclas de pré-sintonia) -----------------------------
/**
 * Fileira de teclas como as de pré-sintonia de um rádio de bancada.
 * itens: [{valor, codigo, nome}]; multi=true permite várias teclas.
 */
export function teclas(container, itens, selecionados, aoMudar, { multi = false, min = 1, max = 99 } = {}) {
  let sel = new Set([].concat(selecionados));
  container.classList.add("flex", "flex-wrap", "border-l", "border-tinta");
  container.setAttribute("role", multi ? "group" : "radiogroup");
  function render() {
    container.innerHTML = "";
    for (const it of itens) {
      const ativo = sel.has(it.valor);
      const b = document.createElement("button");
      b.type = "button";
      b.setAttribute(multi ? "aria-pressed" : "aria-checked", String(ativo));
      if (!multi) b.setAttribute("role", "radio");
      b.className = `border border-l-0 border-tinta px-3 py-1.5 text-left leading-tight transition-colors duration-100 ${ativo ? "bg-tinta text-papel" : "hover:bg-tinta/10"}`;
      b.innerHTML = `<span class="block font-mono text-[9.5px] ${ativo ? "opacity-70" : "text-grafite"}">${escapar(it.codigo)}</span><span class="font-display cond font-semibold text-[15px] uppercase">${escapar(it.nome)}</span>`;
      b.addEventListener("click", () => {
        if (multi) {
          if (sel.has(it.valor)) { if (sel.size > min) sel.delete(it.valor); }
          else if (sel.size < max) sel.add(it.valor);
        } else sel = new Set([it.valor]);
        render();
        aoMudar(multi ? [...sel] : it.valor);
      });
      container.appendChild(b);
    }
  }
  render();
  return { valores: () => [...sel] };
}

/**
 * TimeSeries (D3) + CrosshairSync.
 *
 * - tipo "empilhado" (áreas por sentimento) ou "linhas" (uma por camada).
 * - Brush horizontal: arrastar um intervalo chama `aoSelecionar([de, ate])`
 *   (as telas ligam isso ao store, filtrando todos os outros componentes).
 * - Mira sincronizada: passar o mouse num gráfico desenha a mesma linha
 *   vertical em todos os gráficos do mesmo `grupo`, cada um com a leitura
 *   dos seus valores naquele instante.
 * - Rótulos diretos no fim das séries, sem legenda separada.
 * - Atualizações com transição curta (var(--dur)) quando a forma é compatível.
 *
 * camadas = [{ chave, rotulo, cor: "var(--neg)", tracejada?: bool }]
 * dados   = [{ t: ms, [chave]: número }]
 */
import { escapar, int } from "../../dados/formato.js";

const d3 = window.d3;

// --- Mira sincronizada --------------------------------------------------------
const grupos = new Map();
export const mira = {
  registrar(grupo, fn) {
    if (!grupos.has(grupo)) grupos.set(grupo, new Set());
    grupos.get(grupo).add(fn);
    return () => grupos.get(grupo).delete(fn);
  },
  emitir(grupo, t, origem) { (grupos.get(grupo) || []).forEach((fn) => fn(t, origem)); },
};

const formatarHora = (t) => { const d = new Date(t); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
const formatarDia = (t) => { const d = new Date(t); return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`; };
export function formatarInstante(t, intervaloMs) {
  return intervaloMs > 2 * 864e5 ? `${formatarDia(t)} ${formatarHora(t)}` : formatarHora(t);
}
/** Ticks em intervalos "redondos": horas para até 2 dias, dias acima disso (sem datas repetidas). */
export function intervaloTicks(span, largura) {
  const max = Math.max(3, Math.floor(largura / 80));
  if (span <= 2 * 864e5) {
    const h = [1, 2, 3, 6, 12].find((n) => span / (n * 3600e3) <= max) || 24;
    return d3.timeHour.every(h);
  }
  const d = [1, 2, 5, 7, 14].find((n) => span / (n * 864e5) <= max) || 30;
  return d3.timeDay.every(d);
}
/** Remove ticks a menos de 48 px do anterior (ex.: 29/11 e 01/12 quando o mês vira). */
function espacar(ticks, escala, minimo = 48) {
  const saida = [];
  for (const t of ticks) if (!saida.length || escala(t) - escala(saida.at(-1)) >= minimo) saida.push(t);
  return saida;
}
const duracao = () => (window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 160);

export function serieTemporal(container, {
  altura = 220, tipo = "linhas", camadas = [], formatoY = null, formatoLeitura = null, limiar = null,
  brush = true, aoSelecionar = null, grupo = "tela", rotulosDiretos = true, descricao = "",
  margem = {}, eixoX = true, dominioY = null, pontos = false,
} = {}) {
  const fmtY = formatoY || ((v) => int(v));
  container.classList.add("grafico");
  container.setAttribute("role", "img");
  if (descricao) container.setAttribute("aria-label", descricao);
  const m = { t: 10, r: rotulosDiretos ? 84 : 12, b: eixoX ? 22 : 6, l: 44, ...margem };
  const svg = d3.select(container).append("svg");
  const idRecorte = `recorte-${Math.random().toString(36).slice(2, 9)}`;
  const recorte = svg.append("defs").append("clipPath").attr("id", idRecorte).append("rect");
  const gGrade = svg.append("g").attr("class", "grade");
  const gFaixas = svg.append("g").attr("clip-path", `url(#${idRecorte})`);
  const gDados = svg.append("g").attr("clip-path", `url(#${idRecorte})`);
  const gLimiar = svg.append("g");
  const gEixoX = svg.append("g").attr("class", "eixo");
  const gEixoY = svg.append("g").attr("class", "eixo");
  const gRotulos = svg.append("g");
  const gBrush = svg.append("g").attr("class", "brush");
  const linhaMira = svg.append("line").attr("class", "mira").attr("visibility", "hidden");
  const leitura = d3.select(container).append("div").attr("class", "leitura").attr("hidden", true);

  let W = 0, H = altura;
  let dados = [], dominioX = null, faixas = [], selecao = null, limiarAtual = limiar;
  const x = d3.scaleTime(), y = d3.scaleLinear();
  let movendoBrushProgramaticamente = false;

  const pincel = d3.brushX()
    .on("end", (ev) => {
      if (movendoBrushProgramaticamente || !ev.sourceEvent) return;
      if (!ev.selection) { aoSelecionar?.(null); return; }
      const [a, b] = ev.selection.map(x.invert).map(Number);
      if (b - a < 60e3) { aoSelecionar?.(null); return; }
      aoSelecionar?.([a, b]);
    });

  function medir() {
    W = Math.max(240, container.clientWidth);
    svg.attr("width", W).attr("height", H).attr("viewBox", `0 0 ${W} ${H}`);
    x.range([m.l, W - m.r]);
    y.range([H - m.b, m.t]);
    recorte.attr("x", m.l).attr("y", 0).attr("width", Math.max(0, W - m.l - m.r)).attr("height", H);
  }

  function empilhar() {
    const chaves = camadas.map((c) => c.chave);
    return d3.stack().keys(chaves).value((d, k) => d[k] || 0)(dados);
  }

  function desenhar(animar = true) {
    medir();
    const dur = animar ? duracao() : 0;
    const dom = dominioX || (dados.length ? d3.extent(dados, (d) => d.t) : [Date.now() - 864e5, Date.now()]);
    x.domain(dom);
    const pilhas = tipo === "empilhado" ? empilhar() : null;
    const maxY = dominioY ? dominioY[1] : Math.max(
      limiarAtual?.valor || 0,
      pilhas ? d3.max(pilhas.at(-1) || [], (d) => d[1]) || 0 : d3.max(dados, (d) => d3.max(camadas, (c) => d[c.chave] || 0)) || 0,
    ) * 1.08 || 1;
    y.domain([dominioY ? dominioY[0] : 0, maxY]).nice(4);

    // Contagens: só ticks inteiros (evita "0, 0, 1, 1" quando o máximo é pequeno).
    const marcasY = formatoY ? y.ticks(4) : y.ticks(4).filter(Number.isInteger);
    gGrade.attr("transform", `translate(${m.l},0)`)
      .call(d3.axisLeft(y).tickValues(marcasY).tickSize(-(W - m.l - m.r)).tickFormat(""));
    gEixoY.attr("transform", `translate(${m.l},0)`)
      .call(d3.axisLeft(y).tickValues(marcasY).tickSize(0).tickPadding(8).tickFormat(fmtY))
      .call((g) => g.select(".domain").remove());
    if (eixoX) {
      const span = dom[1] - dom[0];
      gEixoX.attr("transform", `translate(0,${H - m.b})`)
        .call(d3.axisBottom(x).tickValues(espacar(x.ticks(intervaloTicks(span, W - m.l - m.r)), x)).tickSizeOuter(0).tickSize(3)
          .tickFormat((t) => (span > 2 * 864e5 ? formatarDia(t) : formatarHora(t))));
    }

    // Faixas de crise (áreas sombreadas) com rótulo.
    const fx = gFaixas.selectAll("g").data(faixas.filter((f) => f.ate > dom[0] && f.de < dom[1]), (f) => `${f.de}`);
    const fxEnter = fx.enter().append("g");
    fxEnter.append("rect").attr("class", "faixa-crise");
    fxEnter.append("text").attr("class", "faixa-crise-rotulo");
    fx.exit().remove();
    const ocupados = [];  // rótulos já desenhados: crises simultâneas (combinado e por rede) não se sobrepõem
    gFaixas.selectAll("g").sort((p, q) => (q.peso ?? 0) - (p.peso ?? 0) || p.de - q.de).each(function (f) {
      const a = Math.max(x.range()[0], x(f.de)), b = Math.min(x.range()[1], x(f.ate));
      d3.select(this).select("rect").attr("x", a).attr("width", Math.max(2, b - a)).attr("y", m.t).attr("height", H - m.b - m.t);
      // Rótulo dentro da área: à direita da faixa, ou alinhado ao fim se a faixa está colada na borda.
      const perto = a > x.range()[1] - 150;
      const t = d3.select(this).select("text").attr("x", perto ? b - 3 : a + 3).attr("text-anchor", perto ? "end" : "start")
        .attr("y", m.t + 10).text(f.rotulo || "");
      // Telas estreitas: mantém o rótulo dentro da área do gráfico (ou mostra só o índice, depois do "·").
      const [x0, x1] = x.range(), caber = () => {
        const w = t.node().getComputedTextLength?.() || 0;
        const ini = perto ? b - 3 - w : a + 3;
        if (ini < x0 + 2) t.attr("text-anchor", "start").attr("x", x0 + 3);
        else if (ini + w > x1 - 2) t.attr("text-anchor", "end").attr("x", x1 - 3);
        return w;
      };
      if (caber() > (x1 - x0) * 0.6 && f.rotulo?.includes("·")) { t.text(f.rotulo.split("·").pop().trim()); caber(); }
      const caixa = t.node().getBBox?.();
      if (caixa && caixa.width) {
        const colide = ocupados.some(([i, j]) => caixa.x < j + 6 && caixa.x + caixa.width > i - 6);
        t.attr("visibility", colide ? "hidden" : null);
        if (!colide) ocupados.push([caixa.x, caixa.x + caixa.width]);
      }
    });

    // Séries.
    if (tipo === "empilhado") {
      const area = d3.area().x((d) => x(d.data.t)).y0((d) => y(d[0])).y1((d) => y(d[1])).curve(d3.curveMonotoneX);
      const sel = gDados.selectAll("path").data(pilhas, (p) => p.key);
      sel.enter().append("path").attr("d", area)
        .style("fill", (p) => camadas.find((c) => c.chave === p.key).cor).style("fill-opacity", 0.85)
        .merge(sel).transition().duration(dur).attr("d", area);
      sel.exit().remove();
    } else {
      const linha = (c) => d3.line().defined((d) => Number.isFinite(d[c.chave])).x((d) => x(d.t)).y((d) => y(d[c.chave])).curve(d3.curveMonotoneX)(dados);
      const sel = gDados.selectAll("path").data(camadas, (c) => c.chave);
      sel.enter().append("path").attr("fill", "none").attr("d", linha)
        .merge(sel)
        .style("stroke", (c) => c.cor || "var(--grafico-1)").attr("stroke-width", (c) => c.espessura || 1.5)
        .attr("stroke-dasharray", (c) => (c.tracejada ? "5 3" : null))
        .transition().duration(dur).attr("d", linha);
      sel.exit().remove();
    }

    // Pontos (séries esparsas: valores isolados entre lacunas também aparecem).
    gDados.selectAll("circle").remove();
    if (pontos && tipo !== "empilhado") {
      for (const c of camadas) {
        gDados.selectAll(null).data(dados.filter((d) => Number.isFinite(d[c.chave]))).join("circle")
          .attr("cx", (d) => x(d.t)).attr("cy", (d) => y(d[c.chave])).attr("r", 2.6).style("fill", c.cor || "var(--grafico-1)");
      }
    }

    // Limiar.
    gLimiar.selectAll("*").remove();
    if (limiarAtual && Number.isFinite(limiarAtual.valor)) {
      gLimiar.append("line").attr("class", "limiar").attr("x1", m.l).attr("x2", W - m.r).attr("y1", y(limiarAtual.valor)).attr("y2", y(limiarAtual.valor));
      gLimiar.append("text").attr("class", "rotulo-direto").attr("x", W - m.r + 6).attr("y", y(limiarAtual.valor) + 4).text(limiarAtual.rotulo || "limite");
    }

    // Rótulos diretos no fim das séries, empurrados para não colidirem.
    gRotulos.selectAll("*").remove();
    if (rotulosDiretos && dados.length) {
      const ult = dados[dados.length - 1];
      const rot = camadas.map((c, i) => {
        const yy = tipo === "empilhado" ? (y(pilhas[i].at(-1)[0]) + y(pilhas[i].at(-1)[1])) / 2 : y(ult[c.chave] || 0);
        return { c, y: yy };
      }).filter((r) => Number.isFinite(r.y)).sort((a, b) => a.y - b.y);
      for (let i = 1; i < rot.length; i++) rot[i].y = Math.max(rot[i].y, rot[i - 1].y + 12);
      gRotulos.selectAll("text").data(rot).join("text").attr("class", "rotulo-direto")
        .attr("x", W - m.r + 6).attr("y", (r) => r.y + 4).text((r) => `${r.c.marcador || ""}${r.c.rotulo}`);
    }

    // Brush.
    if (brush) {
      pincel.extent([[m.l, m.t], [W - m.r, H - m.b]]);
      gBrush.call(pincel);
      gBrush.select(".overlay").style("cursor", "crosshair");
      moverBrush();
    }
  }

  function moverBrush() {
    if (!brush) return;
    movendoBrushProgramaticamente = true;
    const [d0, d1] = x.domain();
    if (selecao && selecao[1] > d0 && selecao[0] < d1) gBrush.call(pincel.move, [x(Math.max(selecao[0], d0)), x(Math.min(selecao[1], d1))]);
    else gBrush.call(pincel.move, null);
    movendoBrushProgramaticamente = false;
  }

  // Mira.
  function linhaMaisProxima(t) {
    if (!dados.length) return null;
    const i = d3.bisector((d) => d.t).center(dados, t);
    return dados[Math.max(0, Math.min(dados.length - 1, i))];
  }
  function mostrarMira(t) {
    if (t === null || !dados.length) { linhaMira.attr("visibility", "hidden"); leitura.attr("hidden", true); return; }
    const [d0, d1] = x.domain();
    if (t < d0 || t > d1) { linhaMira.attr("visibility", "hidden"); leitura.attr("hidden", true); return; }
    const d = linhaMaisProxima(t);
    const px = x(d.t);
    linhaMira.attr("visibility", "visible").attr("x1", px).attr("x2", px).attr("y1", m.t).attr("y2", H - m.b);
    const span = d1 - d0;
    leitura.attr("hidden", null).html(
      `<div class="hora">${formatarInstante(d.t, span)}</div>` +
      camadas.slice().reverse().map((c) => `<div class="linha"><span>${c.marcador ? escapar(c.marcador) : `<i class="amostra" style="background:${c.cor || "var(--grafico-1)"}"></i>`}${escapar(c.rotulo)}</span><span>${(formatoLeitura || fmtY)(d[c.chave] ?? 0)}</span></div>`).join(""));
    const lw = leitura.node().offsetWidth;
    leitura.style("left", `${px + 12 + lw > W ? px - lw - 12 : px + 12}px`);
  }
  const sair = mira.registrar(grupo, (t) => mostrarMira(t));
  svg.on("pointermove", (ev) => {
    const [px] = d3.pointer(ev);
    if (px < m.l || px > W - m.r) { mira.emitir(grupo, null); return; }
    mira.emitir(grupo, +x.invert(px), container);
  }).on("pointerleave", () => mira.emitir(grupo, null));

  const ro = new ResizeObserver(() => { if (Math.abs(container.clientWidth - W) > 2) desenhar(false); });
  ro.observe(container);
  const aoTrocarTema = () => desenhar(false);
  window.addEventListener("sismo:tema", aoTrocarTema);

  return {
    /** Atualiza dados e contexto. Chamadas repetidas fazem transição, não redesenho. */
    definir(novos, opcoes = {}) {
      dados = (novos || []).slice().sort((a, b) => a.t - b.t);
      if ("dominioX" in opcoes) dominioX = opcoes.dominioX;
      if ("faixas" in opcoes) faixas = opcoes.faixas || [];
      if ("limiar" in opcoes) limiarAtual = opcoes.limiar;
      if ("selecao" in opcoes) selecao = opcoes.selecao;
      if ("dominioY" in opcoes) dominioY = opcoes.dominioY;
      desenhar(true);
    },
    selecionar(intervalo) { selecao = intervalo; moverBrush(); },
    maxY: () => y.domain()[1],
    destruir() { sair(); ro.disconnect(); window.removeEventListener("sismo:tema", aoTrocarTema); container.innerHTML = ""; },
  };
}

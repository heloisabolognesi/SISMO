/** Registro de abalos: linha do tempo vertical em estilo boletim sismológico. */
import { teclas } from "../componentes/instrumentos.js";
import { dados } from "../../../js/dados/fonte.js";
import { classeMagnitude, dataExtenso, diaMes, duracao, escapar, horaCurta, mag, pct } from "../../../js/dados/formato.js";

const d3 = window.d3;
const $ = (s) => document.querySelector(s);
let filtroEst = "todas";
let filtroStatus = "todos";

const todos = await dados.abalos();
const ESTACOES = await dados.estacoes();

teclas($("[data-filtro-estacao]"), [{ valor: "todas", codigo: "00", nome: "Todas" }, ...ESTACOES.map((e) => ({ valor: e.slug, codigo: e.codigo, nome: e.nome }))], "todas", (v) => { filtroEst = v; render(); });
teclas($("[data-filtro-status]"), [
  { valor: "todos", codigo: "—", nome: "Todos" },
  { valor: "ativo", codigo: "●", nome: "Ativo" },
  { valor: "monitorando", codigo: "◐", nome: "Monitorando" },
  { valor: "encerrado", codigo: "○", nome: "Encerrado" },
], "todos", (v) => { filtroStatus = v; render(); });

const selo = (s) => ({
  ativo: '<span class="plaqueta bg-sinal">ativo</span>',
  monitorando: '<span class="inline-block border border-sinal text-sinal font-mono text-rotulo uppercase px-1.5 py-[1px] leading-none">monitorando</span>',
  encerrado: '<span class="inline-block border border-grafite text-grafite font-mono text-rotulo uppercase px-1.5 py-[1px] leading-none">encerrado</span>',
}[s]);

function render() {
  const lista = todos.filter((a) => (filtroEst === "todas" || a.estacao === filtroEst) && (filtroStatus === "todos" || a.status === filtroStatus));
  const maior = lista.slice().sort((a, b) => b.magnitude - a.magnitude)[0];
  $("[data-resumo]").textContent = lista.length
    ? `${lista.length} abalos registrados. O maior, de magnitude ${mag(maior.magnitude).replace(".", ",")}, atingiu a estação ${maior.estacaoNome} em ${diaMes(maior.inicio)}, com epicentro em '${maior.placaNome}'. ` +
      `${lista.filter((a) => a.status !== "encerrado").length} seguem em observação.`
    : "Nenhum abalo com esses filtros.";

  const ol = $("[data-linha-tempo]");
  ol.innerHTML = "";
  let diaAnterior = "";
  for (const a of lista) {
    const dia = new Date(a.inicio).toDateString();
    if (dia !== diaAnterior) {
      diaAnterior = dia;
      const cab = document.createElement("li");
      cab.className = "grid grid-cols-[5.5rem_2rem_1fr] md:grid-cols-[7.5rem_3rem_1fr] pt-6 first:pt-0";
      cab.innerHTML = `<span></span><span class="relative"><span class="absolute left-1/2 top-0 bottom-0 w-px bg-tinta"></span></span>
        <span class="font-display cond font-bold uppercase text-[15px] border-b border-tinta pb-1">${dataExtenso(a.inicio)}</span>`;
      ol.appendChild(cab);
    }
    const r = 5 + a.magnitude * 1.6;
    const li = document.createElement("li");
    li.className = "grid grid-cols-[5.5rem_2rem_1fr] md:grid-cols-[7.5rem_3rem_1fr]";
    li.innerHTML = `
      <div class="pt-4 text-right pr-2">
        <div class="num text-[20px] leading-none">${horaCurta(a.inicio)}</div>
        <div class="rotulo mt-1">${a.fim ? duracao(a.fim - a.inicio) : "em curso"}</div>
      </div>
      <div class="relative">
        <span class="absolute left-1/2 top-0 bottom-0 w-px bg-tinta"></span>
        <span class="absolute left-1/2 top-[26px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 ${a.status === "encerrado" ? "border-tinta bg-papel" : "border-sinal bg-sinal"}" style="width:${r}px;height:${r}px"></span>
      </div>
      <a href="/abalos/${encodeURIComponent(a.id)}/" class="group block py-4 pl-2 border-b border-linha hover:bg-tinta/[0.04]">
        <div class="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <span class="font-display cond-x font-black text-[56px] leading-[0.8] num ${a.magnitude >= 6 ? "text-sinal" : ""}">${mag(a.magnitude).replace(".", ",")}</span>
          <div class="min-w-0">
            <div class="flex flex-wrap items-center gap-2">${selo(a.status)}<span class="rotulo">${escapar(a.id)}</span></div>
            <div class="font-display cond font-bold text-[24px] leading-tight mt-1">${escapar(a.estacaoNome)} · ${escapar(a.placaNome)}</div>
          </div>
        </div>
        <div class="mt-2 font-mono text-[12px] text-grafite flex flex-wrap gap-x-5">
          <span>${classeMagnitude(a.magnitude)}</span>
          <span>z pico ${String(a.zpico).replace(".", ",")}</span>
          <span>gatilho: ${a.metrica}</span>
          <span>negativos ${pct(a.negPico)} (base ${pct(a.negMedia)})</span>
          <span>${a.replicas.length} réplica(s)</span>
          <span class="text-tinta group-hover:underline">abrir boletim →</span>
        </div>
      </a>`;
    ol.appendChild(li);
  }
  histograma(lista);
}

/** Distribuição de magnitudes (histograma em traços verticais). */
function histograma(lista) {
  const el = $("[data-histograma]");
  el.innerHTML = '<h2 class="rotulo">Distribuição · magnitudes</h2>';
  const W = 260, H = 90;
  const bins = d3.bin().domain([0, 10]).thresholds(d3.range(0, 10.5, 0.5))(lista.map((a) => a.magnitude));
  const x = d3.scaleLinear().domain([0, 10]).range([4, W - 4]);
  const y = d3.scaleLinear().domain([0, d3.max(bins, (b) => b.length) || 1]).range([H - 16, 6]);
  const svg = d3.select(el).append("svg").attr("viewBox", `0 0 ${W} ${H}`).attr("width", "100%").attr("class", "mt-2 text-tinta");
  svg.selectAll("rect").data(bins).join("rect")
    .attr("x", (b) => x(b.x0) + 1).attr("width", (b) => Math.max(0, x(b.x1) - x(b.x0) - 2))
    .attr("y", (b) => y(b.length)).attr("height", (b) => H - 16 - y(b.length))
    .style("fill", (b) => (b.x0 >= 6 ? "rgb(var(--sinal))" : "rgb(var(--tinta))"));
  svg.append("line").attr("x1", 0).attr("x2", W).attr("y1", H - 15.5).attr("y2", H - 15.5).attr("stroke", "currentColor");
  svg.selectAll("text").data(d3.range(0, 11, 2)).join("text").attr("x", (d) => x(d)).attr("y", H - 3).attr("text-anchor", "middle")
    .attr("font-size", 9).attr("class", "font-mono").attr("fill", "currentColor").text((d) => d);
}

render();

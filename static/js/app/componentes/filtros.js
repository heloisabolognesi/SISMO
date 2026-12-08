/**
 * FilterBar: marca, fonte (SourceToggle), período, chip da seleção do brush
 * e o botão da barra de comando. Tudo lido e escrito no store (estado.js).
 */
import { escapar } from "../../dados/formato.js";
import { assinar, definir, FONTES, intervalo, obter, PERIODOS, ROTULO_FONTE, ROTULO_PERIODO } from "../estado.js";
import { icone } from "./icones.js";
import { formatarInstante } from "./serie.js";

/** Controle segmentado acessível (radiogroup com setas). */
export function segmentado(container, opcoes, valor, aoMudar, { rotulo = "", classe = "" } = {}) {
  container.className = `segmentado ${classe}`;
  container.setAttribute("role", "radiogroup");
  if (rotulo) container.setAttribute("aria-label", rotulo);
  container.innerHTML = opcoes.map((o) => `<button type="button" role="radio" data-valor="${o.valor}" title="${escapar(o.titulo || o.rotulo)}">${o.html || escapar(o.rotulo)}</button>`).join("");
  const botoes = [...container.querySelectorAll("button")];
  const marcar = (v) => botoes.forEach((b) => { const s = b.dataset.valor === String(v); b.setAttribute("aria-checked", String(s)); b.tabIndex = s ? 0 : -1; });
  botoes.forEach((b) => b.addEventListener("click", () => aoMudar(b.dataset.valor)));
  container.addEventListener("keydown", (ev) => {
    const passo = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[ev.key];
    if (!passo) return;
    ev.preventDefault();
    const i = botoes.findIndex((b) => b.getAttribute("aria-checked") === "true");
    const j = (i + passo + botoes.length) % botoes.length;
    botoes[j].focus();
    aoMudar(botoes[j].dataset.valor);
  });
  marcar(valor);
  return { marcar };
}

const ROTULOS_REDE = {
  combinado: "Combinado",
  bluesky: '<span class="rede" data-rede="bluesky">Bluesky</span>',
  youtube: '<span class="rede" data-rede="youtube">YouTube</span>',
  lado: "Lado a lado",
};

export function barraFiltros(container, { marcas = [], mostrarMarca = true, mostrarFonte = true, mostrarPeriodo = true } = {}) {
  container.className = "filtros";
  container.setAttribute("role", "toolbar");
  container.setAttribute("aria-label", "Filtros da tela");
  container.innerHTML = `
    <button type="button" class="botao filtros-resumo" data-resumo aria-expanded="false" aria-controls="campos-filtro">
      ${icone("filtro")}<span data-resumo-texto>Filtros</span></button>
    <div class="filtros-campos" id="campos-filtro">
    ${mostrarMarca ? `<label class="campo-filtro"><span class="rotulo-secao">Marca</span>
      <select class="select" data-marca aria-label="Marca">${marcas.map((m) => `<option value="${m.slug}">${escapar(m.nome)}</option>`).join("")}</select></label>` : ""}
    ${mostrarFonte ? '<div class="campo-filtro"><span class="rotulo-secao">Fonte</span><div data-fonte></div></div>' : ""}
    ${mostrarPeriodo ? '<div class="campo-filtro" style="position:relative"><span class="rotulo-secao">Período</span><div data-periodo></div><div data-custom class="popover" hidden style="top:38px;right:0;width:250px"></div></div>' : ""}
    </div>
    <span data-chip></span>
    <span class="espaco"></span>
    <button type="button" class="botao botao-comando" data-comando aria-keyshortcuts="Control+K">
      <span style="display:inline-flex;gap:8px;align-items:center">${icone("busca")}<span class="texto-botao">Buscar ou comandar</span></span><kbd>Ctrl K</kbd>
    </button>`;

  const sel = container.querySelector("[data-marca]");
  sel?.addEventListener("change", () => definir({ marca: sel.value }, { historico: "push" }));

  const fonte = !mostrarFonte ? null : segmentado(container.querySelector("[data-fonte]"),
    FONTES.map((f, i) => ({ valor: f, rotulo: ROTULO_FONTE[f], html: `${ROTULOS_REDE[f]} <kbd>${i + 1}</kbd>`, titulo: `${ROTULO_FONTE[f]} (tecla ${i + 1})` })),
    obter().fonte, (v) => definir({ fonte: v }, { historico: "push" }), { rotulo: "Fonte dos dados" });

  const pop = container.querySelector("[data-custom]");
  const periodo = !mostrarPeriodo ? null : segmentado(container.querySelector("[data-periodo]"),
    [...Object.keys(PERIODOS).map((p) => ({ valor: p, rotulo: ROTULO_PERIODO[p] })), { valor: "custom", rotulo: "Personalizado", html: icone("calendario") + " Personalizado" }],
    obter().periodo, (v) => {
      if (v === "custom") { abrirCustom(); return; }
      definir({ periodo: v, de: null, ate: null }, { historico: "push" });
    }, { rotulo: "Período", classe: "periodo" });

  const paraInput = (ms) => { const d = new Date(ms - new Date(ms).getTimezoneOffset() * 60e3); return d.toISOString().slice(0, 16); };
  function abrirCustom() {
    const [de, ate] = intervalo();
    pop.innerHTML = `
      <div style="display:grid;gap:10px">
        <label>De <input class="entrada" type="datetime-local" data-de value="${paraInput(de)}"></label>
        <label>Até <input class="entrada" type="datetime-local" data-ate value="${paraInput(ate)}"></label>
        <div style="display:flex;gap:8px;justify-content:flex-end">
          <button type="button" class="botao" data-cancelar>Cancelar</button>
          <button type="button" class="botao botao-primario" data-aplicar>Aplicar</button>
        </div>
      </div>`;
    pop.hidden = false;
    pop.querySelector("[data-de]").focus();
    pop.querySelector("[data-cancelar]").onclick = () => { pop.hidden = true; periodo.marcar(obter().periodo); };
    pop.querySelector("[data-aplicar]").onclick = () => {
      const a = new Date(pop.querySelector("[data-de]").value).getTime();
      const b = new Date(pop.querySelector("[data-ate]").value).getTime();
      if (!(b > a)) { pop.querySelector("[data-ate]").focus(); return; }
      pop.hidden = true;
      definir({ periodo: "custom", de: a, ate: b }, { historico: "push" });
    };
  }
  document.addEventListener("pointerdown", (ev) => {
    if (pop && !pop.hidden && !pop.contains(ev.target) && !ev.target.closest("[data-periodo]")) { pop.hidden = true; periodo.marcar(obter().periodo); }
  });

  // Telas estreitas: os campos ficam num painel recolhível, com um resumo no botão.
  const resumo = container.querySelector("[data-resumo]");
  const alternarPainel = (aberto) => { container.toggleAttribute("data-aberto", aberto); resumo.setAttribute("aria-expanded", String(aberto)); };
  resumo.addEventListener("click", () => alternarPainel(!container.hasAttribute("data-aberto")));
  container.addEventListener("keydown", (ev) => { if (ev.key === "Escape" && container.hasAttribute("data-aberto")) { alternarPainel(false); resumo.focus(); } });

  const chip = container.querySelector("[data-chip]");
  container.querySelector("[data-comando]").addEventListener("click", () => window.dispatchEvent(new CustomEvent("sismo:comando")));

  assinar((e) => {
    if (sel && e.marca) sel.value = e.marca;
    fonte?.marcar(e.fonte);
    periodo?.marcar(e.periodo);
    const nomeMarca = sel?.selectedOptions[0]?.textContent;
    container.querySelector("[data-resumo-texto]").textContent = [nomeMarca, mostrarFonte && ROTULO_FONTE[e.fonte],
      mostrarPeriodo && ROTULO_PERIODO[e.periodo]].filter(Boolean).join(" · ") || "Filtros";
    const partes = [];
    if (e.selecao) {
      // Mostra a data quando a seleção cruza a meia-noite.
      const span = new Date(e.selecao[0]).toDateString() === new Date(e.selecao[1]).toDateString() ? 0 : 3 * 864e5;
      partes.push(`<span class="chip">Período selecionado: <span class="num">${formatarInstante(e.selecao[0], span)}–${formatarInstante(e.selecao[1], span)}</span>
        <button type="button" data-limpar="selecao" aria-label="Limpar período selecionado (Esc)">${icone("fechar", { tamanho: 12 })}</button></span>`);
    }
    if (e.termo) partes.push(`<span class="chip">Termo: ${escapar(e.termo)} <button type="button" data-limpar="termo" aria-label="Remover filtro de termo">${icone("fechar", { tamanho: 12 })}</button></span>`);
    if (e.sentimento) partes.push(`<span class="chip">Sentimento: ${{ pos: "positivo", neu: "neutro", neg: "negativo" }[e.sentimento]} <button type="button" data-limpar="sentimento" aria-label="Remover filtro de sentimento">${icone("fechar", { tamanho: 12 })}</button></span>`);
    chip.innerHTML = partes.join(" ");
  });
  chip.addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-limpar]");
    if (b) definir({ [b.dataset.limpar]: null });
  });

  return { container };
}

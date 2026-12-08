/**
 * DataTable: tabela semântica com cabeçalho fixo, linhas de 36 px, ordenação
 * por coluna (aria-sort), seleção de linha, navegação por teclado e inserção
 * ao vivo no topo sem pular a rolagem de quem está lendo.
 *
 * colunas = [{ chave, rotulo, dir?: bool, largura?, ordenavel?: bool,
 *              valor?(linha) (para ordenar), html?(linha) (célula), classe?,
 *              soLargo?: bool (coluna escondida em telas de celular),
 *              rotuloCurto? (cabeçalho usado em telas de celular) }]
 */
import { escapar } from "../../dados/formato.js";

export function dataTable(container, { colunas, chaveLinha = (l) => l.id, aoClicar = null, limite = 500,
  vazio = "Nenhum registro no período.", rotulo = "", alturaMax = null, ordenacao = null } = {}) {
  container.classList.add("tabela-rolagem");
  if (alturaMax) container.style.setProperty("--altura-tabela", typeof alturaMax === "number" ? `${alturaMax}px` : alturaMax);
  container.innerHTML = `
    <table class="tabela">
      ${rotulo ? `<caption class="sr">${escapar(rotulo)}</caption>` : ""}
      <thead><tr>${colunas.map((c) => `<th scope="col" class="${[c.dir ? "dir" : "", c.soLargo ? "so-largo" : ""].join(" ")}" ${c.largura ? `style="width:${c.largura}"` : ""}
        ${c.ordenavel === false ? "" : 'aria-sort="none" tabindex="0"'} data-chave="${c.chave}">${c.rotuloCurto ? `<span class="rotulo-longo">${escapar(c.rotulo)}</span><span class="rotulo-curto">${escapar(c.rotuloCurto)}</span>` : escapar(c.rotulo)}</th>`).join("")}</tr></thead>
      <tbody></tbody>
    </table>
    <div class="tabela-vazia" hidden>${escapar(vazio)}</div>`;
  const tbody = container.querySelector("tbody");
  const msgVazia = container.querySelector(".tabela-vazia");
  let linhas = [];
  let ordem = ordenacao; // {chave, dir: 1 | -1}
  let selecionada = null;

  const valorDe = (c, l) => (c.valor ? c.valor(l) : l[c.chave]);
  const celula = (c, l) => `<td class="${[c.dir ? "dir num" : "", c.classe || "", c.soLargo ? "so-largo" : ""].join(" ")}">${c.html ? c.html(l) : escapar(l[c.chave] ?? "—")}</td>`;

  function tr(l) {
    const el = document.createElement("tr");
    el.dataset.chave = chaveLinha(l);
    if (aoClicar) { el.dataset.clicavel = ""; el.tabIndex = -1; }
    if (selecionada !== null && String(selecionada) === el.dataset.chave) el.setAttribute("aria-selected", "true");
    el.innerHTML = colunas.map((c) => celula(c, l)).join("");
    return el;
  }

  function ordenar() {
    if (!ordem) return;
    const c = colunas.find((x) => x.chave === ordem.chave);
    if (!c) return;
    linhas.sort((a, b) => {
      const va = valorDe(c, a), vb = valorDe(c, b);
      if (va === vb) return 0;
      if (va === null || va === undefined) return 1;
      if (vb === null || vb === undefined) return -1;
      return (va > vb ? 1 : -1) * ordem.dir;
    });
  }

  function marcarCabecalho() {
    container.querySelectorAll("th[aria-sort]").forEach((th) => {
      th.setAttribute("aria-sort", ordem && th.dataset.chave === ordem.chave ? (ordem.dir === 1 ? "ascending" : "descending") : "none");
    });
  }

  function render() {
    ordenar();
    marcarCabecalho();
    const frag = document.createDocumentFragment();
    linhas.slice(0, limite).forEach((l) => frag.appendChild(tr(l)));
    tbody.replaceChildren(frag);
    msgVazia.hidden = linhas.length > 0;
  }

  container.querySelector("thead").addEventListener("click", (ev) => alternarOrdem(ev.target.closest("th[aria-sort]")));
  container.querySelector("thead").addEventListener("keydown", (ev) => {
    if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); alternarOrdem(ev.target.closest("th[aria-sort]")); }
  });
  function alternarOrdem(th) {
    if (!th) return;
    const chave = th.dataset.chave;
    ordem = { chave, dir: ordem && ordem.chave === chave ? -ordem.dir : (colunas.find((c) => c.chave === chave).dir ? -1 : 1) };
    render();
  }

  tbody.addEventListener("click", (ev) => {
    const el = ev.target.closest("tr");
    if (!el || !aoClicar || ev.target.closest("a, button")) return;
    api.selecionar(el.dataset.chave);
    aoClicar(linhas.find((l) => String(chaveLinha(l)) === el.dataset.chave), el);
  });

  const api = {
    definir(novas) { linhas = novas.slice(); render(); },
    linhas: () => linhas,
    /** Insere no topo com realce de 2 s, preservando a posição de leitura. */
    inserirNoTopo(novas, { realce = true } = {}) {
      if (!novas.length) return;
      const lidando = container.scrollTop > 4;
      const antes = container.scrollHeight;
      linhas = [...novas, ...linhas].slice(0, limite);
      const frag = document.createDocumentFragment();
      novas.forEach((l) => { const el = tr(l); if (realce) el.classList.add("realce"); frag.appendChild(el); });
      tbody.prepend(frag);
      while (tbody.children.length > limite) tbody.lastElementChild.remove();
      msgVazia.hidden = true;
      if (lidando) container.scrollTop += container.scrollHeight - antes;
    },
    selecionar(chave) {
      selecionada = chave;
      tbody.querySelectorAll("tr").forEach((el) => {
        if (el.dataset.chave === String(chave)) el.setAttribute("aria-selected", "true");
        else el.removeAttribute("aria-selected");
      });
    },
    /** Move a seleção (J/K). Retorna a linha selecionada. */
    mover(passo) {
      const els = [...tbody.querySelectorAll("tr")];
      if (!els.length) return null;
      let i = els.findIndex((el) => el.getAttribute("aria-selected") === "true");
      i = i < 0 ? 0 : Math.max(0, Math.min(els.length - 1, i + passo));
      api.selecionar(els[i].dataset.chave);
      els[i].scrollIntoView({ block: "nearest" });
      return linhas.find((l) => String(chaveLinha(l)) === els[i].dataset.chave);
    },
  };
  return api;
}

/** Células prontas reutilizadas por várias telas. */
export const celulas = {
  rede: (fonte) => `<span class="rede" data-rede="${fonte}">${fonte === "youtube" ? "YT" : "BSKY"}</span>`,
  sentimento(s) {
    if (!s) return '<span class="terciario">—</span>';
    const rot = { pos: "pos", neu: "neu", neg: "neg" }[s.rotulo] || "neu";
    const intens = Math.min(1, Math.abs(s.score ?? 0));
    return `<span class="sent" data-s="${rot}" title="score ${(s.score ?? 0).toFixed(2)}"><span>${rot}</span><span class="sent-barra"><i style="width:${(intens * 100).toFixed(0)}%"></i></span></span>`;
  },
};

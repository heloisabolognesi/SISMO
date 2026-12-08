/**
 * Shell comum a todas as telas do novo front: navegação lateral (recolhível),
 * status real das fontes, tema claro/escuro e atalhos globais básicos.
 */
import { dados, MODO } from "../dados/fonte.js";
import { horaCurta, mag } from "../dados/formato.js";
import { avisar } from "./componentes/avisos.js";
import { iniciarComando } from "./componentes/comando.js";
import { icone } from "./componentes/icones.js";
import { aplicarTema, definir, FONTES, obter } from "./estado.js";

const CHAVE_RECOLHIDA = "sismo.lateral";
let ultimoStatus = null;
/** Último /api/status/ lido (as telas usam para o ritmo do YouTube). */
export const statusAtual = () => ultimoStatus;
const $ = (s, el = document) => el.querySelector(s);

export function iniciarShell() {
  const app = $(".app");
  aplicarTema(obter().tema);

  // Ícones declarados no HTML com data-icone.
  document.querySelectorAll("[data-icone]").forEach((el) => { el.innerHTML = icone(el.dataset.icone); });

  try { if (localStorage.getItem(CHAVE_RECOLHIDA) === "1") app.dataset.recolhida = ""; } catch { /* sem storage */ }
  $("[data-recolher]")?.addEventListener("click", () => {
    const recolher = !("recolhida" in app.dataset);
    if (recolher) app.dataset.recolhida = ""; else delete app.dataset.recolhida;
    $("[data-recolher]").innerHTML = icone(recolher ? "expandir" : "recolher");
    $("[data-recolher]").setAttribute("aria-label", recolher ? "Expandir navegação" : "Recolher navegação");
    try { localStorage.setItem(CHAVE_RECOLHIDA, recolher ? "1" : "0"); } catch { /* sem storage */ }
  });
  if ("recolhida" in app.dataset) $("[data-recolher]").innerHTML = icone("expandir");

  const botaoTema = $("[data-alternar-tema]");
  const pintarTema = () => {
    const escuro = obter().tema === "escuro";
    botaoTema.innerHTML = icone(escuro ? "sol" : "lua");
    botaoTema.setAttribute("aria-label", escuro ? "Usar tema claro" : "Usar tema escuro");
    botaoTema.setAttribute("aria-pressed", String(escuro));
  };
  botaoTema?.addEventListener("click", () => { definir({ tema: obter().tema === "escuro" ? "claro" : "escuro" }); pintarTema(); });
  if (botaoTema) pintarTema();

  // Atalhos globais: 1–4 fonte, Esc limpa a seleção.
  document.addEventListener("keydown", (ev) => {
    const alvo = ev.target;
    if (alvo.closest?.("input, textarea, select, [contenteditable]") || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (/^[1-4]$/.test(ev.key) && document.querySelector("[data-fonte]")) definir({ fonte: FONTES[Number(ev.key) - 1] }, { historico: "push" });
    if (ev.key === "Escape" && obter().selecao) definir({ selecao: null });
    if (ev.key === "f" || ev.key === "F") alternarApresentacao();
    if (ev.key === "?") mostrarAtalhos();
  });

  iniciarComando({ acoes: {
    tema: () => { definir({ tema: obter().tema === "escuro" ? "claro" : "escuro" }); pintarTema?.(); },
    csv: exportarCsv, apresentacao: alternarApresentacao, atalhos: mostrarAtalhos,
  } });
  document.addEventListener("fullscreenchange", () => {
    if (!document.fullscreenElement) delete document.documentElement.dataset.apresentacao;
    window.dispatchEvent(new CustomEvent("sismo:tema", { detail: { tema: obter().tema } })); // gráficos se redesenham no tamanho novo
  });

  atualizarStatus();
  setInterval(atualizarStatus, 60000);
  iniciarAlertas();
}

/**
 * Canal global de alertas (ws/alertas/, mesmo do front atual): contador de
 * crises ativas na navegação e avisos de crise nova, pico secundário e fim.
 */
function iniciarAlertas() {
  if (MODO !== "api") { definirConexao("aberta", "simulador"); return; }
  const canal = dados.alertas();
  const linkCrises = document.querySelector('.nav a[href="/abalos/"]');
  const contador = (n) => {
    if (!linkCrises) return;
    let el = linkCrises.querySelector(".contador-nav");
    if (!n) { el?.remove(); return; }
    if (!el) { el = document.createElement("span"); el.className = "contador-nav"; linkCrises.appendChild(el); }
    el.textContent = n;
    el.setAttribute("aria-label", `${n} crise(s) ativa(s)`);
  };
  canal.on("conexao", (c) => {
    if (c.estado === "aberta") definirConexao("aberta", c.modo === "polling" ? "ao vivo · polling" : "ao vivo");
    else if (c.estado === "caindo") definirConexao("caindo", `reconectando (${c.tentativa})`);
    else definirConexao("fechada", "desconectado");
  });
  canal.on("abalos.ativos", (d) => { contador(d.total); window.dispatchEvent(new CustomEvent("sismo:crises-ativas", { detail: d })); });
  const link = (ab) => `/abalos/${encodeURIComponent(ab.id)}/`;
  canal.on("abalo.novo", (ab) => {
    if (ab.notificar !== false) avisar({ titulo: `Crise detectada · ${ab.estacaoNome}`, texto: `Índice ${mag(ab.magnitude).replace(".", ",")} · ${ab.placaNome}`, link: link(ab), linkTexto: "Ver crise", grave: true });
    window.dispatchEvent(new CustomEvent("sismo:abalo", { detail: ab }));
  });
  canal.on("abalo.atualizado", (ab) => {
    if (ab.notificar === false) { window.dispatchEvent(new CustomEvent("sismo:abalo", { detail: ab })); return; }
    if (ab.evento === "replica") avisar({ titulo: `Pico secundário · ${ab.estacaoNome}`, texto: `Crise ${ab.id} voltou a subir`, link: link(ab), linkTexto: "Ver crise", grave: true });
    if (ab.evento === "encerrado") avisar({ titulo: `Crise encerrada · ${ab.estacaoNome}`, texto: `${ab.id} voltou ao normal`, link: link(ab), linkTexto: "Ver relatório" });
    window.dispatchEvent(new CustomEvent("sismo:abalo", { detail: ab }));
  });
}

/** Status das fontes no rodapé da navegação (mesmo endpoint do front atual). */
async function atualizarStatus() {
  const b = $("[data-status-bsky]"), y = $("[data-status-yt]");
  if (!b || !y) return;
  try {
    const r = await fetch("/api/status/", { headers: { Accept: "application/json" } });
    const s = await r.json();
    b.querySelector(".ponto").dataset.estado = s.bluesky.aoVivo ? "vivo" : "parado";
    b.querySelector("span:last-child").textContent = s.bluesky.aoVivo ? "ao vivo" : s.bluesky.ultimoEvento ? `parado desde ${horaCurta(s.bluesky.ultimoEvento)}` : "coletor parado";
    y.querySelector(".ponto").dataset.estado = s.youtube.ultimaColeta ? "ok" : "parado";
    // O YouTube chega em lotes (coleta a cada 20 min): mostra a última e a próxima, para não parecer quebrado.
    const proxima = s.youtube.ultimaColeta ? s.youtube.ultimaColeta + 20 * 60e3 : null;
    y.querySelector("span:last-child").textContent = !s.youtube.ultimaColeta ? "sem coleta"
      : `coleta ${horaCurta(s.youtube.ultimaColeta)} · próx. ${proxima > Date.now() ? `~${horaCurta(proxima)}` : "atrasada"}`;
    ultimoStatus = s;
    window.dispatchEvent(new CustomEvent("sismo:status", { detail: s }));
    y.title = `Cota do YouTube hoje: ${s.youtube.cotaUsada} de ${s.youtube.cotaLimite} unidades`;
  } catch {
    b.querySelector("span:last-child").textContent = "status indisponível";
  }
}

/** Indicador da conexão em tempo real (WebSocket) no rodapé. */
export function definirConexao(estado, texto) {
  const el = $("[data-status-ws]");
  if (!el) return;
  el.querySelector(".ponto").dataset.estado = estado === "aberta" ? "vivo" : "parado";
  el.querySelector("span:last-child").textContent = texto;
}


/** Modo apresentação (F): tela cheia, fonte maior, sem navegação lateral. */
export function alternarApresentacao() {
  const raiz = document.documentElement;
  if ("apresentacao" in raiz.dataset) {
    delete raiz.dataset.apresentacao;
    if (document.fullscreenElement) document.exitFullscreen?.();
  } else {
    raiz.dataset.apresentacao = "";
    raiz.requestFullscreen?.().catch(() => { /* tela cheia negada: mantém só a fonte maior */ });
  }
  window.dispatchEvent(new CustomEvent("sismo:tema", { detail: { tema: obter().tema } }));
}

/** Exportar CSV: a tela atual exporta se souber; senão abre o relatório já exportando. */
export function exportarCsv() {
  if (typeof window.sismoExportarCsv === "function") { window.sismoExportarCsv(); return; }
  const e = obter();
  const q = new URLSearchParams(location.search);
  q.set("exportar", "1");
  location.href = `/laudo/${encodeURIComponent(e.marca && e.marca !== "todas" ? e.marca : "")}/?${q}`;
}

const ATALHOS = [
  ["Ctrl K", "Barra de comando (buscar, filtrar, navegar)"], ["1 · 2 · 3 · 4", "Fonte: Combinado · Bluesky · YouTube · Lado a lado"],
  ["J · K", "Próxima / anterior linha do feed"], ["Enter", "Abrir o post selecionado"], ["Esc", "Limpar o período selecionado"],
  ["F", "Modo apresentação (tela cheia)"], ["Espaço", "Replay da crise: tocar / pausar"], ["?", "Esta lista"],
];
function mostrarAtalhos() {
  let el = document.getElementById("atalhos");
  if (!el) {
    el = document.createElement("div");
    el.id = "atalhos";
    el.className = "comando-fundo nao-imprimir";
    el.innerHTML = `<div class="comando atalhos" role="dialog" aria-modal="true" aria-labelledby="t-atalhos">
      <div class="painel-cabeca" style="padding:14px 16px 0"><h2 class="rotulo-secao" id="t-atalhos">Atalhos de teclado</h2>
        <span class="acoes"><button type="button" class="botao botao-icone" data-fechar aria-label="Fechar">${icone("fechar")}</button></span></div>
      <dl>${ATALHOS.map(([k, d]) => `<dt>${k.split(" · ").map((x) => `<kbd>${x}</kbd>`).join(" ")}</dt><dd>${d}</dd>`).join("")}</dl></div>`;
    document.body.appendChild(el);
    const fechar = () => { el.hidden = true; el.dataset.aberto = "0"; };
    el.querySelector("[data-fechar]").addEventListener("click", fechar);
    el.addEventListener("pointerdown", (ev) => { if (ev.target === el) fechar(); });
    el.addEventListener("keydown", (ev) => { if (ev.key === "Escape" || ev.key === "?") { ev.stopPropagation(); fechar(); } });
  }
  el.hidden = !(el.dataset.aberto !== "1");
  el.dataset.aberto = el.hidden ? "0" : "1";
  if (!el.hidden) el.querySelector("[data-fechar]").focus();
}

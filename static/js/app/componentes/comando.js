/**
 * Barra de comando (Ctrl+K). Interpreta frases em português com regras locais
 * (sem IA externa): marcas cadastradas, sentimentos, redes, expressões de tempo
 * e intenções de navegação. Mostra, enquanto a pessoa digita, como a frase está
 * sendo entendida (chips) e as ações possíveis.
 *
 * Exemplos: "ifood negativo youtube últimos 7 dias", "crises ativas",
 *           "comparar ifood nubank", "relatório ifood 30 dias", "entrega".
 */
import { dados } from "../../dados/fonte.js";
import { escapar } from "../../dados/formato.js";
import { definir, obter, ROTULO_FONTE, ROTULO_PERIODO } from "../estado.js";

const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const SENTIMENTOS = [[/^negativ|^critic|^reclama/, "neg"], [/^positiv|^elogi/, "pos"], [/^neutr/, "neu"]];
const REDES = [[/^(youtube|yt)$/, "youtube"], [/^(bluesky|bsky)$/, "bluesky"], [/^combinad/, "combinado"]];
const TELAS = [
  { chave: "visao", rotulo: "Visão geral", url: "/", palavras: ["visao", "geral", "inicio", "painel", "feed"] },
  { chave: "marcas", rotulo: "Marcas", url: "/estacoes/", palavras: ["marcas", "estacoes", "cadastro"] },
  { chave: "topicos", rotulo: "Tópicos", url: "/topicos/", palavras: ["topicos", "assuntos", "hashtags"] },
  { chave: "crises", rotulo: "Crises", url: "/abalos/", palavras: ["crises", "crise", "abalos", "alertas"] },
  { chave: "comparativo", rotulo: "Comparativo", url: "/comparativo/", palavras: ["comparar", "comparativo", "versus", "vs"] },
  { chave: "relatorio", rotulo: "Relatório", url: "/laudo/", palavras: ["relatorio", "relatorios", "laudo", "pdf"] },
];
const ACOES = [
  { chave: "tema", rotulo: "Alternar tema claro/escuro", palavras: ["tema", "escuro", "claro", "noite"] },
  { chave: "csv", rotulo: "Exportar CSV do período", palavras: ["exportar", "csv", "planilha", "baixar"] },
  { chave: "apresentacao", rotulo: "Modo apresentação (F)", palavras: ["apresentacao", "projetor", "tela cheia"] },
  { chave: "atalhos", rotulo: "Atalhos de teclado (?)", palavras: ["atalhos", "teclado", "ajuda"] },
];
const IGNORAR = new Set(["de", "da", "do", "das", "dos", "e", "o", "a", "os", "as", "no", "na", "nos", "nas", "em", "para", "com", "por",
  "ultimos", "ultimas", "ultimo", "ultima", "mostrar", "ver", "abrir", "ir", "sobre", "menções", "mencoes", "posts", "rede", "redes"]);

/** Interpreta a frase. Retorna { marcas, sentimento, fonte, periodo, de, ate, status, tela, acao, termo, desconhecidos }. */
export function interpretar(frase, marcas) {
  let t = norm(frase).replace(/[,;]/g, " ");
  const r = { marcas: [], sentimento: null, fonte: null, periodo: null, de: null, ate: null, status: null, tela: null, acao: null, termo: null, desconhecidos: [] };

  // Expressões de tempo (antes de quebrar em palavras).
  const tempo = [
    [/\b(hoje|24\s?h(oras)?|1 dia|ontem)\b/, "24h"], [/\b(7\s?d(ias)?|semana|7 dias)\b/, "7d"], [/\b(30\s?d(ias)?|mes|30 dias)\b/, "30d"],
  ];
  for (const [re, p] of tempo) if (re.test(t)) { r.periodo = p; t = t.replace(re, " "); break; }
  if (!r.periodo) {
    const m = t.match(/\b(\d{1,2})\s?(d|dias|h|horas)\b/);
    if (m) {
      const ms = Number(m[1]) * (m[2].startsWith("h") ? 3600e3 : 864e5);
      r.periodo = "custom"; r.ate = Date.now(); r.de = r.ate - ms;
      t = t.replace(m[0], " ");
    }
  }
  if (/\blado a lado\b/.test(t)) { r.fonte = "lado"; t = t.replace(/\blado a lado\b/, " "); }
  if (/\bmodo apresentacao\b|\btela cheia\b/.test(t)) { r.acao = "apresentacao"; t = t.replace(/\bmodo apresentacao\b|\btela cheia\b/, " "); }

  // Marcas cadastradas: nome completo (ex.: "pão dourado") antes de palavras soltas.
  const porNome = marcas.map((m) => ({ m, chaves: [norm(m.nome), norm(m.slug).replace(/-/g, " "), ...m.termos.map(norm)] }))
    .flatMap(({ m, chaves }) => chaves.map((c) => ({ m, c }))).sort((a, b) => b.c.length - a.c.length);
  for (const { m, c } of porNome) {
    const re = new RegExp(`\\b${c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`);
    if (c && re.test(t)) { if (!r.marcas.includes(m.slug)) r.marcas.push(m.slug); t = t.replace(re, " "); }
  }

  const sobra = [];
  for (const p of t.split(/\s+/).filter(Boolean)) {
    const s = SENTIMENTOS.find(([re]) => re.test(p));
    if (s) { r.sentimento = s[1]; continue; }
    const f = REDES.find(([re]) => re.test(p));
    if (f) { r.fonte = f[1]; continue; }
    if (/^ativ/.test(p)) { r.status = "ativo"; r.tela ||= "crises"; continue; }
    if (/^encerrad/.test(p)) { r.status = "encerrado"; r.tela ||= "crises"; continue; }
    const tela = TELAS.find((x) => x.palavras.includes(p));
    if (tela) { r.tela = tela.chave; continue; }
    const acao = ACOES.find((x) => x.palavras.includes(p));
    if (acao && !r.acao) { r.acao = acao.chave; continue; }
    if (IGNORAR.has(p)) continue;
    sobra.push(p);
  }
  if (r.marcas.length >= 2 && !r.tela) r.tela = "comparativo";
  // Com "comparar", palavras que não são marcas viram "não reconhecido" (não inventa marca).
  if (r.tela === "comparativo") r.desconhecidos = sobra;
  else if (sobra.length) r.termo = sobra.join(" ");
  return r;
}

/** URL de destino a partir da interpretação e do estado atual. */
function destino(r, e) {
  const q = new URLSearchParams();
  const marca = r.marcas[0] || (e.marca !== "todas" ? e.marca : null);
  const fonte = r.fonte || (e.fonte !== "combinado" ? e.fonte : null);
  if (fonte && fonte !== "combinado") q.set("fonte", fonte);
  if (r.periodo) {
    if (r.periodo !== "24h") q.set("periodo", r.periodo);
    if (r.periodo === "custom") { q.set("de", Math.round(r.de)); q.set("ate", Math.round(r.ate)); }
  }
  if (r.sentimento) q.set("sentimento", r.sentimento);
  let caminho;
  switch (r.tela) {
    case "comparativo": caminho = "/comparativo/"; if (r.marcas.length) q.set("marcas", r.marcas.join(",")); break;
    case "relatorio": caminho = `/laudo/${encodeURIComponent(marca || "")}/`; break;
    case "crises": caminho = "/abalos/"; if (marca && r.marcas.length) q.set("marca", marca); if (r.status) q.set("status", r.status); if (!r.periodo) q.set("periodo", "30d"); break;
    case "marcas": caminho = "/estacoes/"; break;
    case "topicos": caminho = "/topicos/"; if (marca) q.set("marca", marca); if (r.termo) q.set("termo", r.termo); break;
    default: caminho = "/"; if (marca) q.set("marca", marca); if (r.termo) q.set("termo", r.termo);
  }
  return `${caminho}${q.toString() ? `?${q}` : ""}`;
}

let aberto = false;

export function iniciarComando({ acoes }) {
  const raiz = document.createElement("div");
  raiz.className = "comando-fundo nao-imprimir";
  raiz.hidden = true;
  raiz.innerHTML = `
    <div class="comando" role="dialog" aria-modal="true" aria-label="Barra de comando">
      <input class="comando-entrada" type="text" placeholder="Ex.: ifood negativo youtube últimos 7 dias" aria-label="Comando ou busca"
             autocomplete="off" spellcheck="false" role="combobox" aria-expanded="true" aria-controls="comando-lista">
      <div class="comando-chips" aria-live="polite"></div>
      <ul class="comando-lista" id="comando-lista" role="listbox"></ul>
      <div class="comando-rodape"><span><kbd>↑</kbd> <kbd>↓</kbd> escolher</span><span><kbd>Enter</kbd> executar</span><span><kbd>Esc</kbd> fechar</span></div>
    </div>`;
  document.body.appendChild(raiz);
  const entrada = raiz.querySelector("input");
  const chips = raiz.querySelector(".comando-chips");
  const lista = raiz.querySelector("ul");
  let marcas = [];
  let opcoes = [];
  let ativo = 0;
  dados.estacoes().then((m) => { marcas = m; });

  const nomeMarca = (s) => marcas.find((m) => m.slug === s)?.nome || s;

  function montar() {
    const frase = entrada.value.trim();
    const r = interpretar(frase, marcas);
    const e = obter();
    const c = [];
    r.marcas.forEach((s) => c.push(`Marca: ${nomeMarca(s)}`));
    if (r.sentimento) c.push(`Sentimento: ${{ pos: "positivo", neu: "neutro", neg: "negativo" }[r.sentimento]}`);
    if (r.fonte) c.push(`Fonte: ${ROTULO_FONTE[r.fonte]}`);
    if (r.periodo) c.push(`Período: ${r.periodo === "custom" ? `${Math.round((r.ate - r.de) / (r.ate - r.de >= 864e5 ? 864e5 : 3600e3))} ${r.ate - r.de >= 864e5 ? "dias" : "h"}` : ROTULO_PERIODO[r.periodo]}`);
    if (r.status) c.push(`Status: ${r.status === "ativo" ? "ativas" : "encerradas"}`);
    if (r.tela) c.push(`Tela: ${TELAS.find((t) => t.chave === r.tela).rotulo}`);
    if (r.termo) c.push(`Busca: “${r.termo}”`);
    chips.innerHTML = c.map((x) => `<span class="chip chip-neutro">${escapar(x)}</span>`).join("") +
      r.desconhecidos.map((x) => `<span class="chip chip-erro" title="Não há marca cadastrada com esse nome">não reconhecido: ${escapar(x)}</span>`).join("");

    opcoes = [];
    if (frase) {
      const entendeu = c.length > 0 || r.acao;
      if (r.acao) opcoes.push({ rotulo: ACOES.find((a) => a.chave === r.acao).rotulo, executar: () => acoes[r.acao]?.() });
      if (entendeu && (c.length || !r.acao)) {
        const url = destino(r, e);
        opcoes.push({ rotulo: `Aplicar: ${c.join(" · ") || "abrir"}`, detalhe: url, executar: () => irPara(url) });
      }
      if (r.termo) {
        opcoes.push({ rotulo: `Buscar “${r.termo}” nas menções`, detalhe: "Visão geral", executar: () => irPara(destino({ ...r, tela: "visao" }, e)) });
        opcoes.push({ rotulo: `Buscar “${r.termo}” nos tópicos`, detalhe: "Tópicos", executar: () => irPara(destino({ ...r, tela: "topicos" }, e)) });
      }
    }
    const n = norm(frase);
    for (const t of TELAS) if (!n || norm(t.rotulo).includes(n) || t.palavras.some((p) => p.startsWith(n))) opcoes.push({ rotulo: `Ir para ${t.rotulo}`, detalhe: "navegação", executar: () => irPara(destino({ ...interpretar("", marcas), tela: t.chave }, e)) });
    for (const a of ACOES) if (!n || a.palavras.some((p) => p.startsWith(n)) || norm(a.rotulo).includes(n)) if (a.chave !== r.acao) opcoes.push({ rotulo: a.rotulo, detalhe: "ação", executar: () => acoes[a.chave]?.() });
    ativo = 0;
    lista.innerHTML = opcoes.slice(0, 9).map((o, i) => `<li role="option" id="cmd-${i}" aria-selected="${i === ativo}" data-i="${i}">
      <span>${escapar(o.rotulo)}</span>${o.detalhe ? `<span class="mono terciario">${escapar(o.detalhe)}</span>` : ""}</li>`).join("") ||
      '<li class="terciario">Nenhuma ação para essa frase.</li>';
    entrada.setAttribute("aria-activedescendant", opcoes.length ? "cmd-0" : "");
  }

  function marcar(i) {
    ativo = Math.max(0, Math.min(Math.min(opcoes.length, 9) - 1, i));
    lista.querySelectorAll("li[data-i]").forEach((li) => li.setAttribute("aria-selected", String(Number(li.dataset.i) === ativo)));
    entrada.setAttribute("aria-activedescendant", `cmd-${ativo}`);
  }
  function executar(i) { const o = opcoes[i]; if (!o) return; fechar(); o.executar(); }

  /** Mesma tela: aplica no store (sem recarregar); outra tela: navega. */
  function irPara(url) {
    const u = new URL(url, location.origin);
    if (u.pathname !== location.pathname) { location.href = url; return; }
    const q = u.searchParams;
    const num = (k) => (q.get(k) ? Number(q.get(k)) : null);
    definir({
      marca: q.get("marca") || obter().marca, fonte: q.get("fonte") || "combinado", periodo: q.get("periodo") || "24h",
      de: num("de"), ate: num("ate"), sentimento: q.get("sentimento"), termo: q.get("termo"),
      ...(q.get("marcas") ? { marcas: q.get("marcas").split(",") } : {}),
    }, { historico: "push" });
    if (q.get("status")) window.dispatchEvent(new CustomEvent("sismo:status-crise", { detail: q.get("status") }));
  }

  function abrir() {
    if (aberto) return;
    aberto = true; raiz.hidden = false; entrada.value = ""; montar(); entrada.focus();
  }
  function fechar() { aberto = false; raiz.hidden = true; }

  entrada.addEventListener("input", montar);
  entrada.addEventListener("keydown", (ev) => {
    if (ev.key === "ArrowDown") { ev.preventDefault(); marcar(ativo + 1); }
    else if (ev.key === "ArrowUp") { ev.preventDefault(); marcar(ativo - 1); }
    else if (ev.key === "Enter") { ev.preventDefault(); executar(ativo); }
    else if (ev.key === "Escape") { ev.preventDefault(); fechar(); }
  });
  lista.addEventListener("click", (ev) => { const li = ev.target.closest("li[data-i]"); if (li) executar(Number(li.dataset.i)); });
  raiz.addEventListener("pointerdown", (ev) => { if (ev.target === raiz) fechar(); });
  window.addEventListener("sismo:comando", abrir);
  document.addEventListener("keydown", (ev) => {
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "k") { ev.preventDefault(); aberto ? fechar() : abrir(); }
  });
  return { abrir, fechar, interpretar: (f) => interpretar(f, marcas) };
}

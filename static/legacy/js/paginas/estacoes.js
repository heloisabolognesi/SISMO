/** Estações: fichas técnicas com helicorder de 7 dias + formulário técnico. */
import { carregando } from "../componentes/efeitos.js";
import { helicorder } from "../componentes/instrumentos.js";
import { dados, ErroApi, MODO, USUARIO } from "../../../js/dados/fonte.js";
import { dataCurta, escapar, int, pct } from "../../../js/dados/formato.js";
import { DIA } from "../../../js/dados/sim.js";

const $ = (s, el = document) => el.querySelector(s);
const lista = $("[data-lista]");
const form = $("[data-form]");
const secaoForm = $("[data-form-secao]");
let editando = null;

const DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const texto = (arr) => (arr && arr.length ? arr.map(escapar).join(", ") : '<span class="text-grafite">—</span>');

function sensRegua(z) {
  const p = ((z - 1.5) / 2.5) * 100;
  return `<span class="relative inline-block w-28 h-3 align-middle regua-x opacity-90">
    <span class="absolute -top-[3px] w-[2px] h-[15px] bg-sinal" style="left:${p}%"></span></span>
    <span class="num ml-2">z ≥ ${String(z).replace(".", ",")}</span>`;
}

function ficha(est, h) {
  const vol7 = h.horas.slice(-7 * 24).reduce((s, x) => s + x.vol, 0);
  const abalos30 = h.abalos.length;
  const li = document.createElement("li");
  li.className = "grid grid-cols-12 gap-x-8 gap-y-5 py-8";
  li.innerHTML = `
    <div class="col-span-12 lg:col-span-2 flex lg:flex-col items-baseline lg:items-start gap-4">
      <span class="font-display cond-x font-black text-[88px] leading-[0.8] num">${escapar(est.codigo)}</span>
      <div>
        <span class="rotulo flex items-center gap-1.5"><span class="led ${est.ativa ? "led-vivo" : ""}"></span>${est.ativa ? "em registro" : "pausada"}</span>
        <span class="rotulo block mt-1">${escapar(est.setor || "—")}</span>
      </div>
    </div>
    <div class="col-span-12 md:col-span-7 lg:col-span-5">
      <h2 class="font-display cond font-bold text-[40px] leading-none">${escapar(est.nome)}</h2>
      <dl class="mt-4 grid grid-cols-[9.5rem_1fr] text-[13.5px] border-t border-linha">
        ${[
          ["Termos", texto(est.termos)],
          ["Hashtags", texto(est.hashtags)],
          ["Bluesky", texto(est.handles)],
          ["Canais YouTube", texto(est.canais)],
          ["Vídeos fixos", texto(est.videos)],
          ["Idiomas", texto(est.idiomas)],
          ["Sensibilidade", sensRegua(est.sensibilidade)],
          ["Cooldown", `<span class="num">${est.cooldown} min</span>`],
        ].map(([k, v]) => `<dt class="rotulo py-1.5 border-b border-linha">${k}</dt><dd class="py-1.5 border-b border-linha font-mono text-[12.5px] break-words">${v}</dd>`).join("")}
      </dl>
      <div class="mt-4 flex flex-wrap gap-2">
        <button class="botao" type="button" data-editar="${est.slug}">Editar ficha</button>
        <button class="botao" type="button" data-pausar="${est.slug}">${est.ativa ? "Pausar" : "Retomar"}</button>
        <a class="botao" href="/?estacao=${est.slug}">Abrir na sala</a>
        <a class="botao" href="/laudo/${est.slug}/">Laudo</a>
      </div>
    </div>
    <div class="col-span-12 md:col-span-5">
      <div class="flex items-baseline justify-between">
        <span class="rotulo">Helicorder · 7 dias · 1 linha = 24 h</span>
        <span class="rotulo num">${int(vol7)} menções</span>
      </div>
      <div class="mt-2 grid grid-cols-[2.2rem_1fr] border-y border-tinta milimetrado">
        <div class="flex flex-col pt-[3px]" data-dias></div>
        <div data-heli></div>
      </div>
      <div class="flex justify-between font-mono text-[10px] text-grafite pl-[2.2rem] mt-1"><span>00h</span><span>06h</span><span>12h</span><span>18h</span><span>24h</span></div>
      <p class="mt-3 font-mono text-[11.5px] text-grafite">
        ${abalos30} abalo(s) em 30 dias · base de negativos ${pct(h.negEsperado)} ·
        <span class="text-sinal">vermelho</span> = hora com negatividade anormal
      </p>
    </div>`;
  const diasEl = $("[data-dias]", li);
  for (let d = 6; d >= 0; d--) {
    const t = Date.now() - d * DIA;
    const s = document.createElement("span");
    s.className = "font-mono text-[9.5px] leading-[15px] text-grafite uppercase";
    s.textContent = `${DIAS[new Date(t).getDay()]}`;
    s.title = dataCurta(t);
    diasEl.appendChild(s);
  }
  helicorder($("[data-heli]", li), h.horas, { dias: 7, negEsperado: h.negEsperado, largura: 420, alturaLinha: 15 });
  return li;
}

let estacoes = [];

async function render() {
  lista.innerHTML = "";
  const parar = carregando(lista, "lendo as fichas das estações");
  estacoes = await dados.estacoes();
  const historicos = await Promise.all(estacoes.map((e) => dados.historico(e.slug)));
  parar();
  estacoes.forEach((e, i) => lista.appendChild(ficha(e, historicos[i])));
  $("[data-resumo]").textContent = `${estacoes.length} estações · ${estacoes.filter((e) => e.ativa).length} em registro`;
}

// --- Formulário -----------------------------------------------------------
const separar = (s) => s.split(",").map((x) => x.trim()).filter(Boolean);
const slugify = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const alavanca = $("[data-ativa]");
const erro = $("[data-form-erro]");
alavanca.addEventListener("click", () => alavanca.setAttribute("aria-checked", String(alavanca.getAttribute("aria-checked") !== "true")));
form.sensibilidade.addEventListener("input", () => { $("[data-sens-valor]").textContent = String(form.sensibilidade.value).replace(".", ","); });

const precisaLogin = MODO === "api" && !USUARIO;
$("[data-form-aviso]").textContent = MODO === "simulador"
  ? "Modo simulador: as alterações ficam só nesta sessão do navegador"
  : precisaLogin ? "Para gravar, entre como administrador em /admin/" : `Gravando como ${USUARIO}`;

function mensagemErro(e) {
  if (e instanceof ErroApi && (e.status === 401 || e.status === 403)) return "ERRO · é preciso entrar como administrador (/admin/) para alterar estações.";
  if (e instanceof ErroApi && e.status === 400) return `ERRO · ${e.message}`;
  return `ERRO · não foi possível gravar (${e.message || e}).`;
}

function abrirForm(est) {
  editando = est || null;
  secaoForm.hidden = false;
  $("[data-form-titulo]").textContent = est ? `Ficha da estação ${est.codigo} · ${est.nome}` : "Ficha de cadastro de estação";
  const v = est || { nome: "", codigo: String(estacoes.length + 1).padStart(2, "0"), slug: "", termos: [], hashtags: [], handles: [], canais: [], videos: [], idiomas: ["pt"], sensibilidade: 2.5, cooldown: 45, ativa: true };
  form.nome.value = v.nome; form.codigo.value = v.codigo; form.slug.value = v.slug;
  form.slug.readOnly = Boolean(est);
  for (const k of ["termos", "hashtags", "handles", "canais", "videos"]) form[k].value = (v[k] || []).join(", ");
  form.querySelectorAll('[name="idiomas"]').forEach((c) => { c.checked = (v.idiomas || []).includes(c.value); });
  form.sensibilidade.value = v.sensibilidade; form.sensibilidade.dispatchEvent(new Event("input"));
  form.cooldown.value = v.cooldown;
  alavanca.setAttribute("aria-checked", String(v.ativa));
  erro.textContent = "";
  secaoForm.scrollIntoView({ behavior: "smooth", block: "start" });
  form.nome.focus({ preventScroll: true });
}

form.addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const nome = form.nome.value.trim();
  const termos = separar(form.termos.value);
  if (!nome || !termos.length) { erro.textContent = "ERRO · campos 01 e 04 são obrigatórios."; return; }
  const slug = editando?.slug || slugify(form.slug.value || nome);
  if (!editando && estacoes.some((e) => e.slug === slug)) { erro.textContent = `ERRO · já existe uma estação com o identificador "${slug}".`; return; }
  const valores = {
    nome, codigo: form.codigo.value.trim().padStart(2, "0"), termos,
    hashtags: separar(form.hashtags.value).map((h) => (h.startsWith("#") ? h : `#${h}`)),
    handles: separar(form.handles.value), canais: separar(form.canais.value), videos: separar(form.videos.value),
    idiomas: [...form.querySelectorAll('[name="idiomas"]:checked')].map((c) => c.value),
    sensibilidade: Number(form.sensibilidade.value), cooldown: Number(form.cooldown.value) || 45,
    ativa: alavanca.getAttribute("aria-checked") === "true",
    ...(editando ? {} : { slug }),
  };
  erro.textContent = "gravando…";
  try {
    await dados.salvarEstacao(valores, editando?.slug);
  } catch (e) {
    erro.textContent = mensagemErro(e);
    return;
  }
  secaoForm.hidden = true;
  await render();
  lista.querySelector(`[data-editar="${slug}"]`)?.closest("li")?.scrollIntoView({ behavior: "smooth", block: "center" });
});

$("[data-nova]").addEventListener("click", () => abrirForm(null));
$("[data-cancelar]").addEventListener("click", () => { secaoForm.hidden = true; });
lista.addEventListener("click", async (ev) => {
  const ed = ev.target.closest("[data-editar]");
  const pa = ev.target.closest("[data-pausar]");
  if (ed) abrirForm(estacoes.find((e) => e.slug === ed.dataset.editar));
  if (pa) {
    const e = estacoes.find((x) => x.slug === pa.dataset.pausar);
    try {
      await dados.salvarEstacao({ ativa: !e.ativa }, e.slug);
      await render();
    } catch (err) {
      pa.textContent = "sem permissão";
      pa.title = mensagemErro(err);
    }
  }
});

render();

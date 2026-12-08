/**
 * Marcas (/estacoes/): tabela das marcas monitoradas e formulário de criar/editar.
 * A sensibilidade mostra quantas crises teria gerado nos últimos 30 dias
 * (estimativa a partir do índice de crise por hora, mesma regra do detector).
 */
import { dados, ErroApi, MODO, USUARIO } from "../../dados/fonte.js";
import { escapar, int, pct } from "../../dados/formato.js";
import { magnitudeDeZ } from "../../dados/sim.js";
import { sparkline } from "../componentes/sparkline.js";
import { dataTable } from "../componentes/tabela.js";
import { $, DIA, crisesEstimadas, fmtIndice, historicosPara, naJanela, NOME_REDE, plural, prepararTela, reagrupar, REDES, resumo } from "../tela.js";
import { assinar, obter } from "../estado.js";

await prepararTela({ filtros: { mostrarMarca: false, mostrarPeriodo: false }, marcaObrigatoria: false });

let marcas = [];
let historicos = {};
let editando = null;

const tabela = dataTable($("[data-tabela]"), {
  rotulo: "Marcas monitoradas", chaveLinha: (m) => m.slug, aoClicar: (m) => abrirForm(m),
  vazio: "Nenhuma marca cadastrada.",
  colunas: [
    { chave: "nome", rotulo: "Marca", largura: "190px", classe: "celula-duas", html: (m) => `<strong style="font-weight:500">${escapar(m.nome)}</strong><span class="rotulo-topico">${escapar(m.setor || m.slug)}</span>` },
    { chave: "termos", rotulo: "Termos", ordenavel: false, soLargo: true, classe: "trecho", html: (m) => `<span class="mono" style="font-size:12px">${escapar([...m.termos, ...m.hashtags].join(", "))}</span>` },
    { chave: "fontes", rotulo: "Fontes", ordenavel: false, largura: "120px", html: (m) => fontesAtivas(m) },
    { chave: "vol7", rotulo: "Menções 7 d", dir: true, largura: "170px", valor: (m) => m._vol7,
      html: (m) => (m._porRede
        ? `<span class="mono" style="white-space:nowrap">● ${int(m._porRede.bluesky)} · ■ ${int(m._porRede.youtube)}</span>`
        : `<span style="display:inline-flex;gap:10px;align-items:center">${sparkline(m._serie7, { largura: 72, rotulo: `menções diárias de ${m.nome}` })}<span>${int(m._vol7)}</span></span>`) },
    { chave: "neg7", rotulo: "% negativo", dir: true, largura: "96px", valor: (m) => m._neg7 ?? -1, html: (m) => (m._neg7 === null ? "—" : pct(m._neg7, 1)) },
    { chave: "crises", rotulo: "Crises 30 d", dir: true, largura: "96px", valor: (m) => m._crises, html: (m) => int(m._crises) },
    { chave: "ativa", rotulo: "Status", largura: "100px", valor: (m) => (m.ativa ? 1 : 0),
      html: (m) => `<span class="estado-marca"><span class="ponto" data-estado="${m.ativa ? "ok" : "parado"}"></span>${m.ativa ? "coletando" : "pausada"}</span>` },
  ],
});

function fontesAtivas(m) {
  if (!m.ativa) return '<span class="terciario">nenhuma</span>';
  // Bluesky e a busca de vídeos do YouTube usam os termos; canais e vídeos fixos reforçam o YouTube.
  const yt = m.termos.length || m.canais.length || m.videos.length;
  return `<span class="fontes-ativas">${m.termos.length || m.handles.length ? '<span class="rede" data-rede="bluesky">BSKY</span>' : ""}${yt ? '<span class="rede" data-rede="youtube">YT</span>' : ""}</span>`;
}

async function carregar() {
  $("[data-carregando]").hidden = false;
  const fonte = obter().fonte;
  marcas = await dados.estacoes();
  const hs = await Promise.all(marcas.map((m) => historicosPara(m.slug, fonte)));
  if (fonte !== obter().fonte) return;
  // A estimativa de crises da sensibilidade usa sempre o combinado (é o que o detector principal mede).
  historicos = Object.fromEntries(marcas.map((m, i) => [m.slug, hs[i].combinado]));
  const agora = Date.now();
  const seteDe = (h) => naJanela(h.horas, agora - 7 * DIA, agora);
  marcas.forEach((m, i) => {
    const h = hs[i].principal;  // rede escolhida (ou combinado)
    const sete = seteDe(h);
    const r = resumo(sete);
    m._vol7 = r.vol;
    m._neg7 = r.taxaNeg;
    m._serie7 = reagrupar(sete, DIA).map((d) => d.vol);
    m._crises = fonte === "lado" ? REDES.reduce((n, rede) => n + hs[i][rede].abalos.length, 0) : h.abalos.length;
    m._porRede = fonte === "lado" ? Object.fromEntries(REDES.map((rede) => [rede, resumo(seteDe(hs[i][rede])).vol])) : null;
  });
  $("[data-carregando]").hidden = true;
  tabela.definir(marcas);
  const ativas = marcas.filter((m) => m.ativa).length;
  const rede = fonte === "bluesky" || fonte === "youtube" ? ` · números do ${NOME_REDE[fonte]}` : fonte === "lado" ? " · menções: ● Bluesky · ■ YouTube" : "";
  $("[data-resumo]").textContent = `${plural(marcas.length, "marca", "marcas")} · ${plural(ativas, "coletando", "coletando")}${rede}`;
}

// --- Formulário ------------------------------------------------------------------
const form = $("[data-form]");
const painel = $("[data-form-painel]");
const erro = $("[data-erro]");
const separar = (s) => s.split(",").map((x) => x.trim()).filter(Boolean);
const slugify = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const podeGravar = MODO === "simulador" || Boolean(USUARIO);
$("[data-aviso-login]").innerHTML = MODO === "simulador" ? "Modo simulador: as alterações valem só nesta aba."
  : USUARIO ? `Gravando como ${escapar(USUARIO)}` : 'Para salvar, <a href="/admin/login/?next=/estacoes/">entre como administrador</a>.';

function atualizarSensibilidade() {
  const z = Number(form.sensibilidade.value);
  const limite = magnitudeDeZ(z);
  $("[data-sens-valor]").textContent = `z ≥ ${z.toFixed(1).replace(".", ",")}`;
  const h = editando && historicos[editando.slug];
  if (!h) {
    $("[data-sens-ajuda]").textContent = `Uma crise é aberta quando o índice passa de ${fmtIndice(limite)}. Valores menores deixam o alerta mais sensível.`;
    return;
  }
  const cooldown = Number(form.cooldown.value) || editando.cooldown;
  const n = crisesEstimadas(h.horas, limite, cooldown);
  const atual = crisesEstimadas(h.horas, magnitudeDeZ(editando.sensibilidade), editando.cooldown);
  $("[data-sens-ajuda]").textContent = `Limite do índice: ${fmtIndice(limite)}. Com esta sensibilidade, cerca de ${plural(n, "crise teria sido aberta", "crises teriam sido abertas")} nos últimos 30 dias` +
    (n !== atual ? ` (hoje: ${int(atual)}).` : ".") + " Estimativa a partir do índice por hora.";
}
form.sensibilidade.addEventListener("input", atualizarSensibilidade);
form.cooldown.addEventListener("input", atualizarSensibilidade);

function abrirForm(m) {
  editando = m || null;
  painel.hidden = false;
  $("[data-form-titulo]").textContent = m ? `Editar ${m.nome}` : "Nova marca";
  const v = m || { nome: "", codigo: String(marcas.length + 1).padStart(2, "0"), slug: "", termos: [], hashtags: [], handles: [], canais: [], videos: [], idiomas: ["pt"], sensibilidade: 2.5, cooldown: 45, ativa: true };
  form.nome.value = v.nome; form.codigo.value = v.codigo; form.slug.value = v.slug; form.slug.readOnly = Boolean(m);
  for (const k of ["termos", "hashtags", "handles", "canais", "videos"]) form[k].value = (v[k] || []).join(", ");
  form.querySelectorAll('[name="idiomas"]').forEach((c) => { c.checked = (v.idiomas || []).includes(c.value); });
  form.sensibilidade.value = v.sensibilidade; form.cooldown.value = v.cooldown; form.ativa.checked = v.ativa;
  erro.textContent = "";
  atualizarSensibilidade();
  painel.scrollIntoView({ behavior: "smooth", block: "start" });
  form.nome.focus({ preventScroll: true });
}
function fecharForm() { painel.hidden = true; editando = null; tabela.selecionar(null); }

form.addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const nome = form.nome.value.trim();
  const termos = separar(form.termos.value);
  if (!nome || !termos.length) { erro.textContent = "Informe o nome e ao menos um termo."; (nome ? form.termos : form.nome).focus(); return; }
  if (!podeGravar) { erro.textContent = "É preciso entrar como administrador para salvar."; return; }
  const slug = editando?.slug || slugify(form.slug.value || nome);
  if (!editando && marcas.some((m) => m.slug === slug)) { erro.textContent = `Já existe uma marca com o identificador "${slug}".`; return; }
  const valores = {
    nome, codigo: form.codigo.value.trim().padStart(2, "0"), termos,
    hashtags: separar(form.hashtags.value).map((h) => (h.startsWith("#") ? h : `#${h}`)),
    handles: separar(form.handles.value), canais: separar(form.canais.value), videos: separar(form.videos.value),
    idiomas: [...form.querySelectorAll('[name="idiomas"]:checked')].map((c) => c.value),
    sensibilidade: Number(form.sensibilidade.value), cooldown: Number(form.cooldown.value) || 45, ativa: form.ativa.checked,
    ...(editando ? {} : { slug }),
  };
  erro.textContent = "";
  try {
    await dados.salvarEstacao(valores, editando?.slug);
  } catch (e) {
    erro.textContent = e instanceof ErroApi && (e.status === 401 || e.status === 403)
      ? "Sem permissão: entre como administrador para salvar." : `Não foi possível salvar: ${e.message}`;
    return;
  }
  fecharForm();
  await carregar();
  tabela.selecionar(slug);
});
$("[data-nova]").addEventListener("click", () => { tabela.selecionar(null); abrirForm(null); });
$("[data-cancelar]").addEventListener("click", fecharForm);
$("[data-fechar]").addEventListener("click", fecharForm);
document.addEventListener("keydown", (ev) => { if (ev.key === "Escape" && !painel.hidden) fecharForm(); });

let fonteCarregada = null;
assinar((e) => { if (e.fonte !== fonteCarregada) { fonteCarregada = e.fonte; carregar(); } });

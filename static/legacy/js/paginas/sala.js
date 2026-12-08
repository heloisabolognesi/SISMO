/** Sala do Sismógrafo: manchete, sismograma ao vivo, magnitude, fita, composição, placas. */
import { definirAbalosAtivos } from "../componentes/cabecalho.js";
import { carimbar, tremer } from "../componentes/efeitos.js";
import { dialEstacoes, reguaMagnitude } from "../componentes/instrumentos.js";
import { odometro } from "../componentes/odometro.js";
import { criarSismograma } from "../componentes/sismograma.js";
import { dados, MODO } from "../../../js/dados/fonte.js";
import { classeMagnitude, dec, escapar, fonteCurta, hora, horaCurta, int, mag, marca, pct, sinalPct } from "../../../js/dados/formato.js";
import { magnitudeDeZ } from "../../../js/dados/sim.js";
import { manchete } from "../../../js/dados/textos.js";

const $ = (s) => document.querySelector(s);
const params = new URLSearchParams(location.search);

const sismo = criarSismograma($("[data-sismograma]"), { janelaSeg: 180, altura: 300 });
const regua = reguaMagnitude($("[data-regua]"), { altura: 300 });
const contadorMag = odometro($("[data-magnitude]"));
contadorMag.definir(0, { casas: 1 });

const estacoes = await dados.estacoes();
let slug = estacoes.some((e) => e.slug === params.get("estacao")) ? params.get("estacao") : estacoes[0]?.slug;
let ativosHistorico = 0;
let canal = null;
let hist = null;
let ultimaManchete = 0;
let ultimaComposicao = null;
let abaloVivo = null;

if (MODO === "simulador") {
  ativosHistorico = (await dados.abalos()).filter((a) => a.status !== "encerrado").length;
}

dialEstacoes($("[data-dial]"), estacoes, slug, (novo) => {
  slug = novo;
  history.replaceState(null, "", `?estacao=${novo}${MODO === "simulador" && params.get("fonte") ? "&fonte=simulador" : ""}`);
  ligar();
}, { tamanho: window.innerWidth < 640 ? 190 : 214 });

// --- Fita de posts --------------------------------------------------------
const fita = $("[data-fita]");
function marcador(s) {
  const v = `${s.score >= 0 ? "+" : "−"}${Math.abs(s.score).toFixed(2).replace(".", ",")}`;
  if (s.rotulo === "pos") return `<span class="text-cobalto">▲ ${v}</span>`;
  if (s.rotulo === "neg") return `<span class="text-sinal">▼ ${v}</span>`;
  return `<span class="text-grafite">■ ${v}</span>`;
}
function itemFita(p, animar = true) {
  fita.querySelector("[data-vazio]")?.remove();
  const li = document.createElement("li");
  li.className = "border-b border-linha py-2.5 grid grid-cols-[1fr_auto] gap-x-3";
  li.innerHTML = `
    <div class="rotulo flex gap-2"><span class="text-tinta">${fonteCurta(p.fonte)}</span><span class="num">${hora(p.criado)}</span><span>autor ${escapar(String(p.autor).slice(0, 4))}</span>${p.video ? `<span class="hidden sm:inline truncate max-w-[12rem] normal-case">em “${escapar(p.video)}”</span>` : ""}</div>
    <div class="font-mono text-[11px] text-right">${marcador(p.sentimento)}</div>
    <p class="col-span-2 mt-1 text-[14px] leading-snug line-clamp-2">${escapar(p.texto)}</p>`;
  if (animar) {
    li.style.cssText = "opacity:0;transform:translateY(-10px);transition:opacity .35s ease,transform .35s ease";
    requestAnimationFrame(() => requestAnimationFrame(() => { li.style.opacity = "1"; li.style.transform = "none"; }));
  }
  fita.prepend(li);
  while (fita.children.length > 40) fita.lastElementChild.remove();
}
function fitaVazia() {
  fita.innerHTML = `<li data-vazio class="py-6 text-[14px] leading-relaxed text-grafite">
    Agulha em repouso: nenhuma menção ${marca(hist.estacao, "a")} nos últimos minutos.
    Os posts aparecem aqui assim que o coletor do Bluesky ou do YouTube os registra.</li>`;
}

// --- Composição -----------------------------------------------------------
function barra(comp, rotulo, altura = 12) {
  const seg = (cls, v) => `<div class="${cls} h-full" style="width:${(v * 100).toFixed(2)}%"></div>`;
  return `
    <div class="flex items-baseline justify-between rotulo mb-1"><span>${rotulo}</span></div>
    <div class="flex w-full border border-tinta" style="height:${altura}px">
      ${seg("bg-cobalto", comp.pos)}${seg("bg-grafite/40", comp.neu)}${seg("bg-sinal", comp.neg)}
    </div>
    <div class="grid grid-cols-3 mt-1.5 font-mono text-[12px] num">
      <span><span class="text-cobalto">pos</span> ${pct(comp.pos, 1)}</span>
      <span class="text-center"><span class="text-grafite">neu</span> ${pct(comp.neu, 1)}</span>
      <span class="text-right"><span class="text-sinal">neg</span> ${pct(comp.neg, 1)}</span>
    </div>`;
}
function desenharComposicao(vivo, janelaMin = 1) {
  const c = hist.composicao;
  $("[data-composicao]").innerHTML =
    (c.volume ? barra(c, "Últimas 24 horas", 14) : '<p class="text-[14px] text-grafite">Sem menções classificadas nas últimas 24 horas.</p>') +
    (vivo ? `<div class="mt-5">${barra(vivo, janelaMin > 1 ? `Últimos ${janelaMin} minutos` : "Último minuto", 6)}</div>` : "") +
    `<p class="mt-3 font-mono text-[11px] text-grafite">base de negativos da estação: ${pct(hist.negEsperado, 1)}</p>`;
  $("[data-comp-total]").textContent = `${int(c.volume)} menções`;
}

// --- Placas em movimento ---------------------------------------------------
function desenharPlacas() {
  const alvo = $("[data-placas]");
  const top = hist.placas.slice().sort((a, b) => b.crescimento - a.crescimento).slice(0, 5);
  if (!top.length) {
    alvo.innerHTML = `<li class="py-4 text-[14px] leading-relaxed text-grafite">Ainda sem placas para esta estação.
      Os tópicos são recalculados a cada hora quando há ao menos 12 menções nos últimos 7 dias.</li>`;
    return;
  }
  const max = Math.max(...top.map((p) => Math.abs(p.crescimento)), 0.01);
  alvo.innerHTML = top.map((p, i) => `
    <li class="grid grid-cols-[1.6rem_1fr_auto] gap-x-2 items-baseline border-b border-linha py-2.5">
      <span class="num text-[12px] text-grafite">${String(i + 1).padStart(2, "0")}</span>
      <div>
        <div class="font-display cond font-semibold text-[19px] leading-tight">${escapar(p.nome)}</div>
        <div class="font-mono text-[11px] text-grafite">${escapar(p.rotulo)} · ${int(p.volume)} menções</div>
        <div class="mt-1.5 h-[3px] bg-linha"><div class="h-full ${p.sentimento < -0.2 ? "bg-sinal" : p.sentimento > 0.2 ? "bg-cobalto" : "bg-tinta"}" style="width:${Math.max(2, (Math.abs(p.crescimento) / max) * 100)}%"></div></div>
      </div>
      <span class="num text-[15px] font-medium ${p.crescimento < 0 ? "text-grafite" : ""}">${sinalPct(p.crescimento)}</span>
    </li>`).join("");
}

// --- Manchete -------------------------------------------------------------
function atualizarManchete(forcar = false) {
  if (!forcar && Date.now() - ultimaManchete < 30e3) return;
  ultimaManchete = Date.now();
  const dominante = hist.placas.slice().sort((a, b) => b.volume - a.volume)[0] || null;
  const comp = ultimaComposicao || (hist.composicao.volume ? hist.composicao : null);
  $("[data-manchete]").innerHTML = manchete({ estacao: hist.estacao, placaDominante: abaloVivo ? null : dominante, composicao: comp, abalo: abaloVivo, negEsperado: hist.negEsperado });
  const crescendo = hist.placas.slice().sort((a, b) => b.crescimento - a.crescimento)[0];
  let sub = `${int(hist.composicao.volume)} menções ${marca(hist.estacao, "a")} nas últimas 24 horas` +
    (hist.composicao.volume ? `, ${pct(hist.composicao.neg)} negativas. ` : ". ");
  if (dominante) {
    sub += `A placa '${dominante.nome}' concentra o maior volume; ` +
      (crescendo.crescimento > 0.05 ? `'${crescendo.nome}' é a que mais cresce (${sinalPct(crescendo.crescimento)}).` : "nenhuma placa cresce acima da média dos últimos 7 dias.");
  }
  $("[data-submanchete]").textContent = sub;
  $("[data-linha-manchete]").textContent = `Manchete automática · ${horaCurta(Date.now())}`;
}

// --- Abalo ----------------------------------------------------------------
function painelAbalo(ab) {
  const p = $("[data-abalo-painel]");
  if (!ab) { p.hidden = true; return; }
  p.hidden = false;
  $("[data-abalo-titulo]").innerHTML = `M ${mag(ab.magnitude)} · ${escapar(ab.placaNome)}`;
  $("[data-abalo-meta]").innerHTML = `início ${hora(ab.inicio)} · ${ab.status} · ${ab.replicas.length} réplica(s) · métrica: ${ab.metrica}` +
    (MODO === "api" ? ` · <a class="underline" href="/abalos/${encodeURIComponent(ab.id)}/">boletim</a>` : "");
}

// --- Ligação com o canal ---------------------------------------------------
async function ligar() {
  canal?.fechar();
  sismo.limpar();
  fita.innerHTML = "";
  abaloVivo = null;
  painelAbalo(null);
  if (MODO === "simulador") definirAbalosAtivos(ativosHistorico);

  hist = await dados.historico(slug);
  const est = hist.estacao;
  regua.limiar(est.sensibilidade);
  $("[data-estacao-codigo]").textContent = `Estação ${est.codigo} · ${est.nome}`;
  desenharComposicao(null);
  desenharPlacas();
  atualizarManchete(true);
  // Abalo em curso (dados reais): a sala já abre com o painel do abalo.
  abaloVivo = hist.abalos.find((a) => a.status !== "encerrado") || null;
  if (abaloVivo) { painelAbalo(abaloVivo); sismo.abalo(abaloVivo.status === "ativo"); atualizarManchete(true); }

  const meuSlug = slug;
  canal = dados.conectar(slug);

  canal.on("recentes", (lista) => {
    sismo.carregar(lista);
    fita.innerHTML = "";
    lista.slice(-16).forEach((p) => itemFita(p, false));
    if (!lista.length) fitaVazia();
  });

  canal.on("post.novo", (p) => { sismo.adicionar(p); itemFita(p); });

  canal.on("metricas.tick", (m) => {
    contadorMag.definir(Math.round(m.magnitude * 10) / 10, { casas: 1 });
    regua.definir(m.magnitude);
    $("[data-magnitude]").classList.toggle("text-sinal", m.magnitude >= magnitudeDeZ(est.sensibilidade));
    $("[data-classe]").textContent = classeMagnitude(m.magnitude);
    $("[data-z]").textContent = `${m.z >= 0 ? "+" : ""}${dec(m.z)}`;
    $("[data-ppm]").textContent = int(m.porMinuto);
    $("[data-neg]").textContent = pct(m.taxaNeg, 1);
    $("[data-janela-mag]").textContent = `janela ${m.janelaMin ? `${m.janelaMin} min` : "60 s"} · z vs. base 7 d`;
    $("[data-sismo-legenda]").textContent = `Estação ${est.codigo} · ${est.nome} · janela 3 min · ${int(m.porMinuto)} posts/min · ${horaCurta(m.t)}`;
    ultimaComposicao = m.composicao;
    if (m.composicao) desenharComposicao(m.composicao, m.janelaMin || 1);
    atualizarManchete();
  });

  canal.on("abalo.novo", (ab) => {
    if (meuSlug !== slug) return;
    abaloVivo = ab;
    sismo.abalo(true);
    painelAbalo(ab);
    atualizarManchete(true);
    // No modo real, o carimbo, o tremor e o contador vêm do canal global (comum.js).
    if (MODO === "simulador") { tremer(); carimbar(ab); definirAbalosAtivos(ativosHistorico + 1); }
  });

  canal.on("abalo.atualizado", (ab) => {
    abaloVivo = ab.status === "encerrado" ? null : ab;
    if (ab.evento === "replica") { if (MODO === "simulador") tremer(); sismo.abalo(true); }
    if (ab.evento === "monitorando" || ab.status === "monitorando") sismo.abalo(false);
    if (ab.status === "encerrado") {
      sismo.abalo(false);
      painelAbalo(null);
      atualizarManchete(true);
      if (MODO === "simulador") definirAbalosAtivos(ativosHistorico);
    } else painelAbalo(ab);
  });
}

ligar();

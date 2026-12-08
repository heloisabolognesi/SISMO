/**
 * Visão geral (/): KPIs, menções por sentimento + índice de crise (eixo de
 * tempo compartilhado, brush e mira sincronizada), feed e tópicos em alta.
 *
 * Fonte: Combinado (como antes), Bluesky ou YouTube (a tela inteira mostra só
 * aquela rede) e Lado a lado (cada gráfico vira um par BSKY | YT na mesma
 * escala e cada KPI mostra as duas redes e a diferença).
 *
 * Ritmo do YouTube: os comentários chegam em lotes; o lote entra no feed como
 * um grupo recolhido ("+38 comentários do YouTube · coleta 14:30") e cada
 * comentário vai para o horário real em que foi publicado.
 */
import { dados, MODO } from "../../dados/fonte.js";
import { dataHora, escapar, hora, horaCurta, int, marca as comArtigo, pct } from "../../dados/formato.js";
import { magnitudeDeZ } from "../../dados/sim.js";
import { kpiStrip } from "../componentes/kpis.js";
import { formatarInstante, serieTemporal } from "../componentes/serie.js";
import { sparkline } from "../componentes/sparkline.js";
import { celulas, dataTable } from "../componentes/tabela.js";
import { assinar, definir, intervalo, intervaloEfetivo, obter, ROTULO_FONTE, ROTULO_PERIODO } from "../estado.js";
import { definirConexao, statusAtual } from "../shell.js";
import {
  $, engajamento, fmtIndice, fmtScore, HORA, historicosPara, naJanela, NOME_REDE, normalizar, parDeGraficos,
  prepararTela, REDES, resumo, ritmoYoutube, sinal,
} from "../tela.js";

const marcas = await prepararTela();
if (!marcas.length) {
  $("#conteudo").innerHTML = '<p class="tabela-vazia">Nenhuma marca cadastrada. Cadastre uma em <a href="/estacoes/">Marcas</a>.</p>';
  throw new Error("sem marcas");
}

// --- Componentes ---------------------------------------------------------------
const kpis = kpiStrip($("[data-kpis]"));
const aoSelecionar = (sel) => definir({ selecao: sel });
const CAMADAS_SENT = [
  { chave: "neg", rotulo: "negativas", cor: "var(--neg)" },
  { chave: "neu", rotulo: "neutras", cor: "var(--neu)" },
  { chave: "pos", rotulo: "positivas", cor: "var(--pos)" },
];
const criarVolume = (el, altura = 230, rotulos = true) => serieTemporal(el, {
  altura, tipo: "empilhado", aoSelecionar, rotulosDiretos: rotulos, ...(rotulos ? {} : { margem: { r: 52 } }), descricao: "Menções por hora, empilhadas por sentimento", camadas: CAMADAS_SENT,
});
const criarIndice = (el, altura = 110, rotulos = true) => serieTemporal(el, {
  altura, tipo: "linhas", aoSelecionar, rotulosDiretos: rotulos, ...(rotulos ? {} : { margem: { r: 52 } }), formatoY: (v) => v.toFixed(0), formatoLeitura: fmtIndice,
  descricao: "Índice de crise por hora (0 a 10)", dominioY: [0, 10], camadas: [{ chave: "indice", rotulo: "índice", cor: "var(--grafico-1)" }],
});
const serieVolume = criarVolume($("[data-serie-volume]"));
const serieIndice = criarIndice($("[data-serie-indice]"));
const parVolume = parDeGraficos($("[data-par-volume]"), (el) => criarVolume(el, 200, false));
const parIndice = parDeGraficos($("[data-par-indice]"), (el) => criarIndice(el, 100, false));

const feed = dataTable($("[data-feed]"), {
  rotulo: "Feed de menções", alturaMax: 460, limite: 500, vazio: "Nenhuma menção com os filtros atuais.",
  chaveLinha: (p) => p.id, aoClicar: () => {},
  colunas: [
    { chave: "criado", rotulo: "Horário", largura: "92px", html: (p) => `<span class="num">${formatarHora(p.criado)}</span>`, valor: (p) => p.criado },
    { chave: "fonte", rotulo: "Fonte", largura: "64px", html: (p) => celulas.rede(p.fonte) },
    { chave: "texto", rotulo: "Trecho", classe: "trecho", ordenavel: false, html: (p) => `<span title="${escapar(p.texto)}">${escapar(p.texto)}</span>` },
    { chave: "sent", rotulo: "Sentimento", rotuloCurto: "Sent.", largura: "104px", valor: (p) => p.sentimento.score, html: (p) => celulas.sentimento(p.sentimento) },
    { chave: "eng", rotulo: "Engaj.", dir: true, soLargo: true, largura: "72px", valor: engajamento, html: (p) => int(engajamento(p)) },
  ],
});
const topicos = dataTable($("[data-topicos]"), {
  rotulo: "Tópicos em alta", alturaMax: 460, limite: 50, vazio: "Sem tópicos calculados para esta seleção ainda.",
  chaveLinha: (t) => t.id, aoClicar: (t) => definir({ termo: obter().termo === t.nome ? null : t.nome }, { historico: "push" }),
  ordenacao: { chave: "crescimento", dir: -1 },
  colunas: [
    { chave: "nome", rotulo: "Tópico", classe: "duas-linhas", html: (t) => `${escapar(t.nome)}<span class="rotulo-topico">${escapar(t.rotulo)}</span>` },
    { chave: "volume", rotulo: "Vol.", dir: true, largura: "52px", html: (t) => int(t.volume) },
    { chave: "crescimento", rotulo: "Cresc.", dir: true, largura: "64px", html: (t) => sinal(t.crescimento) },
    { chave: "sentimento", rotulo: "Sent.", dir: true, largura: "56px", html: (t) => `<span class="metrica-sentimento" data-s="${t.sentimento < -0.15 ? "neg" : t.sentimento > 0.15 ? "pos" : "neu"}">${fmtScore(t.sentimento)}</span>` },
    { chave: "serie", rotulo: "14 dias", ordenavel: false, soLargo: true, largura: "64px", html: (t) => sparkline(t.serie.slice(-14), { largura: 56, rotulo: `menções diárias de ${t.nome}` }) },
  ],
});

function formatarHora(t) { const [de, ate] = intervalo(); return ate - de > 864e5 ? dataHora(t) : hora(t); }

// --- Estado da tela ------------------------------------------------------------
let H = null;                // { combinado, principal, bluesky?, youtube? } (historicosPara)
let posts = [];              // todas as menções carregadas (mais novas primeiro)
let indice = { combinado: null, bluesky: null, youtube: null }; // último metricas.tick
let canal = null;
let carregado = null;        // "slug|fonte"
let redesenhoPendente = false;
let loteYT = [], timerLote = null;
const lotes = [];            // lotes do YouTube ainda recolhidos

const chave = (e) => `${e.marca}|${e.fonte === "lado" ? "lado" : e.fonte}`;

async function carregar(e) {
  $("[data-carregando]").hidden = false;
  const alvo = chave(e);
  const [h, recentes] = await Promise.all([
    historicosPara(e.marca, e.fonte),
    MODO === "api" && carregado?.split("|")[0] !== e.marca
      ? fetch(`/api/estacoes/${encodeURIComponent(e.marca)}/recentes/?segundos=${30 * 86400}&limite=1000`).then((r) => r.json()).then((l) => l.slice().reverse())
      : Promise.resolve(null),
  ]);
  if (alvo !== chave(obter())) return;
  const trocouMarca = carregado?.split("|")[0] !== e.marca;
  H = h;
  if (recentes) posts = recentes;
  carregado = alvo;
  $("[data-carregando]").hidden = true;
  if (trocouMarca) { lotes.length = 0; desenharLotes(); conectar(e.marca); }
  render(obter());
}

function conectar(slug) {
  canal?.fechar();
  indice = { combinado: null, bluesky: null, youtube: null };
  canal = dados.conectar(slug);
  const status = $("[data-feed-status]");
  canal.on("conexao", (c) => {
    const vivo = c.estado === "aberta";
    status.querySelector(".ponto").dataset.estado = vivo ? "vivo" : "parado";
    status.querySelector("span:last-child").textContent = vivo ? "ao vivo" : c.estado === "caindo" ? "reconectando" : "desconectado";
    if (MODO === "simulador") definirConexao("aberta", "simulador");
  });
  canal.on("recentes", (lista) => {
    if (MODO !== "simulador") return; // no modo API o feed vem do endpoint (janela maior)
    posts = lista.slice().reverse();
    render(obter());
  });
  canal.on("post.novo", (p) => {
    if (posts.some((x) => x.id === p.id)) return;
    posts.unshift(p);
    posts.sort((a, b) => b.criado - a.criado);
    if (posts.length > 2000) posts.length = 2000;
    for (const h of historicosDoPost(p)) somarNaHora(h, p);
    // YouTube chega em lote: acumula e decide depois se vira grupo recolhido.
    if (p.fonte === "youtube") { loteYT.push(p); clearTimeout(timerLote); timerLote = setTimeout(fecharLote, 2500); }
    else inserirNoFeed([p]);
    agendarRedesenho();
  });
  canal.on("metricas.tick", (m) => {
    indice.combinado = m.magnitude;
    for (const r of REDES) indice[r] = m.por_fonte?.[r]?.magnitude ?? null;
    const atualizar = (hist, v) => { const u = hist?.horas.at(-1); if (u && v !== null && m.t - u.t < HORA) u.indice = Math.max(u.indice || 0, v); };
    atualizar(H?.combinado, indice.combinado);
    if (H?.principal !== H?.combinado) atualizar(H.principal, indice[obter().fonte]);
    for (const r of REDES) atualizar(H?.[r], indice[r]);
    agendarRedesenho();
  });
  canal.on("abalo.novo", () => recarregarHistorico());
  canal.on("abalo.atualizado", () => recarregarHistorico());
}

function historicosDoPost(p) {
  if (!H) return [];
  const lista = new Set([H.combinado]);
  if (H.principal !== H.combinado && obter().fonte === p.fonte) lista.add(H.principal);
  if (H[p.fonte]) lista.add(H[p.fonte]);
  return [...lista];
}

/** Post ao vivo entra na hora em que foi publicado (comentário antigo do YouTube vai para a hora dele). */
function somarNaHora(hist, p) {
  const t = Math.floor(p.criado / HORA) * HORA;
  let h = hist.horas.findLast((x) => x.t === t);
  if (!h) {
    if (t <= hist.horas.at(-1).t) return; // mais antigo que o histórico carregado
    h = { t, vol: 0, neg: 0, pos: 0, eng: 0, indice: 0, esperado: 0, abalo: null };
    hist.horas.push(h);
  }
  const n = h.vol, s = p.sentimento.rotulo;
  h.neg = (h.neg * n + (s === "neg" ? 1 : 0)) / (n + 1);
  h.pos = (h.pos * n + (s === "pos" ? 1 : 0)) / (n + 1);
  h.vol = n + 1;
  h.eng = (h.eng || 0) + engajamento(p);
}

function inserirNoFeed(lista) {
  const e = obter();
  const [, ate] = intervalo(e);
  const visiveis = lista.filter((p) => passaFiltros(p, e));
  if (!visiveis.length || e.selecao || ate < Date.now() - 60e3) return;
  // Mais novo que tudo no feed: entra no topo com realce; senão, o feed é reordenado pelo horário real.
  const topo = feed.linhas()[0]?.criado ?? 0;
  if (visiveis.every((p) => p.criado >= topo)) feed.inserirNoTopo(visiveis.sort((a, b) => b.criado - a.criado));
  else render(e);
}

function fecharLote() {
  const lote = loteYT; loteYT = [];
  if (lote.length < 3) { inserirNoFeed(lote); return; }
  lotes.unshift({ posts: lote, coleta: Date.now() });
  desenharLotes();
  render(obter());
}

function desenharLotes() {
  $("[data-lotes]").innerHTML = lotes.map((l, i) => {
    const de = Math.min(...l.posts.map((p) => p.criado)), ate = Math.max(...l.posts.map((p) => p.criado));
    return `<button type="button" class="lote-yt" data-lote="${i}" aria-label="Mostrar ${l.posts.length} comentários do YouTube">
      <span class="rede" data-rede="youtube">YT</span><strong>+${l.posts.length} comentários do YouTube</strong>
      <span>coleta ${horaCurta(l.coleta)}</span><span class="num">publicados entre ${horaCurta(de)} e ${horaCurta(ate)} · mostrar</span></button>`;
  }).join("");
}
$("[data-lotes]").addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-lote]");
  if (!b) return;
  lotes.splice(Number(b.dataset.lote), 1);
  desenharLotes();
  render(obter()); // os comentários entram no feed nos horários em que foram publicados
});

function agendarRedesenho() {
  if (redesenhoPendente) return;
  redesenhoPendente = true;
  setTimeout(() => { redesenhoPendente = false; render(obter()); }, 1000); // throttle de 1 s
}

async function recarregarHistorico() {
  const e = obter();
  // Busca direto (sem o cache de 30 s) para refletir crises e janelas novas.
  const buscar = (f) => fetch(`/api/estacoes/${encodeURIComponent(e.marca)}/historico/${f ? `?fonte=${f}` : ""}`).then((r) => r.json());
  const c = await buscar(null);
  const novo = { combinado: c, principal: c };
  if (e.fonte === "bluesky" || e.fonte === "youtube") novo.principal = await buscar(e.fonte);
  if (e.fonte === "lado") [novo.bluesky, novo.youtube] = await Promise.all(REDES.map(buscar));
  if (chave(e) === carregado) { H = novo; render(obter()); }
}

// Comentários do YouTube acumulando (loteYT) ou num lote ainda recolhido ficam fora do feed.
const emLote = (p) => loteYT.includes(p) || lotes.some((l) => l.posts.includes(p));
function passaFiltros(p, e) {
  if ((e.fonte === "bluesky" || e.fonte === "youtube") && p.fonte !== e.fonte) return false;
  if (e.sentimento && p.sentimento.rotulo !== e.sentimento) return false;
  if (e.termo && !normalizar(p.texto).includes(normalizar(e.termo))) return false;
  return true;
}

/** Menções carregadas agregadas por hora (para filtros de termo/sentimento). */
function horasDosPosts(lista, eixo) {
  const mapa = new Map();
  for (const p of lista) {
    const t = Math.floor(p.criado / HORA) * HORA;
    const h = mapa.get(t) || { vol: 0, negN: 0, posN: 0, eng: 0 };
    h.vol += 1; h.eng += engajamento(p);
    if (p.sentimento.rotulo === "neg") h.negN += 1;
    if (p.sentimento.rotulo === "pos") h.posN += 1;
    mapa.set(t, h);
  }
  return eixo.map((hh) => {
    const h = mapa.get(hh.t);
    return h ? { t: hh.t, vol: h.vol, neg: h.negN / h.vol, pos: h.posN / h.vol, eng: h.eng, indice: hh.indice } : { t: hh.t, vol: 0, neg: 0, pos: 0, eng: 0, indice: hh.indice };
  });
}
const variacao = (a, b) => (b ? a / b - 1 : null);
const linhasDe = (horas) => horas.map((h) => ({ t: h.t, neg: h.vol * h.neg, pos: h.vol * (h.pos ?? 0), neu: Math.max(0, h.vol * (1 - h.neg - (h.pos ?? 0))), indice: h.indice ?? 0 }));
const faixasDe = (hist) => hist.abalos.map((a) => ({ de: a.inicio, ate: a.fim || Date.now(), peso: a.magnitude, rotulo: `${a.id} · ${fmtIndice(a.magnitude)}` }));

// --- Renderização ----------------------------------------------------------------
function render(e) {
  if (!H || carregado !== chave(e)) return;
  const est = H.combinado.estacao;
  const lado = e.fonte === "lado";
  const rede = e.fonte === "bluesky" || e.fonte === "youtube" ? e.fonte : null;
  const periodo = intervalo(e);
  const [de, ate] = intervaloEfetivo(e);
  const span = ate - de;
  const limite = magnitudeDeZ(est.sensibilidade);
  const filtrando = Boolean(e.termo || e.sentimento);
  const primeiroDado = H.combinado.horas.find((h) => h.vol > 0)?.t ?? Infinity;
  const temAnterior = primeiroDado <= de - span;
  const postsVisiveis = (r) => posts.filter((p) => !emLote(p) && (r ? p.fonte === r : true));
  /** Horas de uma rede (ou do combinado/principal), respeitando termo/sentimento. */
  const horasDe = (hist, r) => (filtrando ? horasDosPosts(postsVisiveis(r).filter((p) => passaFiltros({ ...p }, { ...e, fonte: "combinado" })), hist.horas) : hist.horas);

  // Cabeçalho
  $("[data-titulo]").textContent = `Visão geral · ${est.nome}${rede ? ` · ${NOME_REDE[rede]}` : ""}`;
  $("[data-subtitulo]").textContent = `${ROTULO_FONTE[e.fonte]} · ${e.periodo === "custom" ? `${dataHora(periodo[0])} a ${dataHora(periodo[1])}` : `últimas ${ROTULO_PERIODO[e.periodo]}`}`;
  const ritmo = $("[data-ritmo]");
  ritmo.hidden = !(e.fonte === "youtube" || lado);
  ritmo.textContent = ritmoYoutube(statusAtual());

  $("[data-unico]").hidden = lado;
  $("[data-lado]").hidden = !lado;

  const emAlta = H.principal.placas.slice().sort((a, b) => b.crescimento - a.crescimento)[0];
  const kpiTopico = emAlta
    ? { rotulo: "Tópico em alta", valor: emAlta.nome, texto: true, detalhe: `${sinal(emAlta.crescimento)} vs. média de 7 dias` }
    : { rotulo: "Tópico em alta", valor: "—", texto: true, detalhe: "sem tópicos calculados" };

  if (lado) {
    // --- Lado a lado: pares na mesma escala e KPIs com as duas redes -------------------
    const porRede = Object.fromEntries(REDES.map((r) => {
      const horas = horasDe(H[r], r);
      return [r, { horas, atual: resumo(naJanela(horas, de, ate)), linhas: linhasDe(naJanela(horas, ...periodo)) }];
    }));
    const maxY = Math.max(1, ...REDES.flatMap((r) => porRede[r].linhas.map((l) => l.neg + l.neu + l.pos)));
    for (const r of REDES) {
      parVolume[r].definir(porRede[r].linhas, { dominioX: periodo, faixas: faixasDe(H[r]), selecao: e.selecao, dominioY: [0, maxY] });
      parIndice[r].definir(porRede[r].linhas, { dominioX: periodo, faixas: faixasDe(H[r]), selecao: e.selecao, limiar: { valor: limite, rotulo: "limite" } });
    }
    const valor = (r, k) => porRede[r].atual[k];
    const indiceAtual = (r) => (e.selecao ? valor(r, "indiceMax") : indice[r] ?? H[r].horas.at(-1)?.indice ?? 0);
    kpis.definir([
      { rotulo: "Menções", formato: int, redes: { bluesky: { valor: valor("bluesky", "vol") }, youtube: { valor: valor("youtube", "vol") } } },
      { rotulo: "% negativo", formato: (v) => (v === null || !Number.isFinite(v) ? "—" : pct(v, 1)),
        formatoDiferenca: (d) => `${d > 0 ? "+" : d < 0 ? "−" : ""}${(Math.abs(d) * 100).toFixed(1).replace(".", ",")} p.p.`,
        redes: { bluesky: { valor: valor("bluesky", "taxaNeg") }, youtube: { valor: valor("youtube", "taxaNeg") } } },
      { rotulo: e.selecao ? "Índice de crise máx." : "Índice de crise atual", formato: (v) => `${v < 0 ? "−" : ""}${fmtIndice(Math.abs(v))}`,
        redes: { bluesky: { valor: indiceAtual("bluesky") }, youtube: { valor: indiceAtual("youtube") } } },
      { rotulo: "Engajamento", formato: int, redes: { bluesky: { valor: valor("bluesky", "eng") }, youtube: { valor: valor("youtube", "eng") } } },
      kpiTopico,
    ]);
    $("[data-narracao]").innerHTML = narrarLado(porRede);
  } else {
    // --- Combinado ou uma rede -------------------------------------------------------
    const base = horasDe(H.principal, rede);
    const atual = resumo(naJanela(base, de, ate));
    const anterior = resumo(naJanela(base, de - span, de));
    const serieDe = (k) => naJanela(base, de, ate).map((h) => (k === "neg" ? h.neg : h[k] || 0));
    const indiceKpi = e.selecao ? atual.indiceMax : ((rede ? indice[rede] : indice.combinado) ?? H.principal.horas.at(-1)?.indice ?? 0);
    kpis.definir([
      { rotulo: "Menções", valor: atual.vol, formato: int, variacao: temAnterior ? variacao(atual.vol, anterior.vol) : null, serie: serieDe("vol") },
      { rotulo: "% negativo", valor: atual.taxaNeg, formato: (v) => (v === null ? "—" : pct(v, 1)),
        variacao: temAnterior && anterior.taxaNeg ? variacao(atual.taxaNeg, anterior.taxaNeg) : null, serie: serieDe("neg") },
      { rotulo: e.selecao ? "Índice de crise máx." : "Índice de crise atual", valor: indiceKpi, formato: fmtIndice,
        detalhe: `limite de alerta ${fmtIndice(limite)}`, serie: serieDe("indice") },
      { rotulo: "Engajamento", valor: atual.eng, formato: int, variacao: temAnterior ? variacao(atual.eng, anterior.eng) : null, serie: serieDe("eng") },
      kpiTopico,
    ]);
    const linhas = linhasDe(naJanela(base, ...periodo));
    serieVolume.definir(linhas, { dominioX: periodo, faixas: faixasDe(H.principal), selecao: e.selecao });
    serieIndice.definir(linhas, { dominioX: periodo, faixas: faixasDe(H.principal), selecao: e.selecao, limiar: { valor: limite, rotulo: `limite ${fmtIndice(limite)}` } });
    const filtro = filtrando ? `Filtro ${e.termo ? `<b>“${escapar(e.termo)}”</b>` : ""}${e.termo && e.sentimento ? " e " : ""}${e.sentimento ? `<b>${{ pos: "positivas", neu: "neutras", neg: "negativas" }[e.sentimento]}</b>` : ""}: ` : "";
    $("[data-narracao]").innerHTML = (rede ? `No ${NOME_REDE[rede]}: ` : "") + filtro +
      narrar(atual, anterior, temAnterior, naJanela(base, de, ate), limite, span, H.principal.negEsperado);
  }

  // Feed (sem os lotes do YouTube ainda recolhidos)
  feed.definir(posts.filter((p) => !emLote(p) && p.criado >= de && p.criado <= ate && passaFiltros(p, e)));
  if (posts.length >= 1000 && de < posts.at(-1).criado) {
    $("[data-feed]").querySelector(".tabela-vazia").textContent = "O feed carrega as 1.000 menções mais recentes; selecione um intervalo mais recente.";
  }

  // Tópicos (da rede escolhida; no Combinado e no Lado a lado, os combinados)
  topicos.definir(H.principal.placas);
  const tf = e.termo && H.principal.placas.find((x) => x.nome === e.termo);
  topicos.selecionar(tf ? tf.id : null);
  const janelaTop = H.principal.placas[0]?.janelaHoras;
  $("[data-narracao-topicos]").textContent = H.principal.placas.length
    ? `${rede ? `Tópicos do ${NOME_REDE[rede]}, c` : "C"}alculados sobre as últimas ${janelaTop || 24} h (TF-IDF + NMF). Clique num tópico para filtrar a tela.`
    : `${rede ? `O ${NOME_REDE[rede]} ainda não tem` : "Ainda não há"} menções suficientes para calcular tópicos (mínimo de 12 em 7 dias).`;
  $("[data-link-topicos]").href = `/topicos/?marca=${encodeURIComponent(e.marca)}${e.fonte !== "combinado" ? `&fonte=${e.fonte}` : ""}`;

  // Crise ativa da marca (combinado)
  const ativa = H.combinado.abalos.find((a) => a.status !== "encerrado");
  const faixa = $("[data-crise-ativa]");
  faixa.hidden = !ativa;
  if (ativa) {
    const dom = ativa.fonteDominante ? ` · rede dominante: ${NOME_REDE[ativa.fonteDominante]}` : "";
    faixa.innerHTML = `<span class="ponto" data-estado="vivo"></span><strong>Crise ${ativa.status === "ativo" ? "ativa" : "em monitoramento"}</strong>
      <span>${escapar(est.nome)} · índice <span class="num">${fmtIndice(ativa.magnitude)}</span> · desde <span class="num">${horaCurta(ativa.inicio)}</span> · origem: ${escapar(ativa.placaNome)}${dom}</span>
      <a href="/abalos/${encodeURIComponent(ativa.id)}/">Ver crise →</a>`;
  }
}

function narrar(atual, anterior, temAnterior, horas, limite, span, negEsperado) {
  if (!atual.vol) return `Nenhuma menção ${comArtigo(H.combinado.estacao, "a")} neste intervalo.`;
  const partes = [];
  const pico = horas.reduce((a, b) => (b.vol > a.vol ? b : a), horas[0]);
  partes.push(`<b>${int(atual.vol)}</b> ${atual.vol === 1 ? "menção" : "menções"}, <b>${pct(atual.taxaNeg)}</b> ${atual.vol === 1 && atual.taxaNeg === 1 ? "negativa" : "negativas"}` +
    (Math.abs(atual.taxaNeg - negEsperado) >= 0.05 ? ` (${atual.taxaNeg > negEsperado ? "acima" : "abaixo"} da média, ${pct(negEsperado)})` : " (em linha com a média)") + ".");
  if (temAnterior && anterior.vol) {
    const r = atual.vol / anterior.vol;
    if (r >= 1.5) partes.push(`O volume é <b>${r.toFixed(1).replace(".", ",")}x</b> o do período anterior.`);
    else if (r <= 0.67) partes.push(`O volume caiu <b>${Math.round((1 - r) * 100)}%</b> em relação ao período anterior.`);
  }
  if (pico && pico.vol >= 3) partes.push(`Pico às <b>${formatarInstante(pico.t, span)}</b>, com ${int(pico.vol)} menções.`);
  partes.push(atual.indiceMax >= limite
    ? `O índice de crise chegou a <b>${fmtIndice(atual.indiceMax)}</b>, acima do limite de alerta (${fmtIndice(limite)}).`
    : `O índice de crise ficou abaixo do limite de alerta (máximo ${fmtIndice(atual.indiceMax)}).`);
  return partes.join(" ");
}

/** Ex.: "O YouTube concentra 74% das críticas; no Bluesky o sentimento segue estável." */
function narrarLado(porRede) {
  const [b, y] = REDES.map((r) => porRede[r].atual);
  const totalNeg = b.neg + y.neg;
  if (!b.vol && !y.vol) return `Nenhuma menção ${comArtigo(H.combinado.estacao, "a")} em nenhuma das redes neste intervalo.`;
  const partes = [`Bluesky: <b>${int(b.vol)}</b> menções · YouTube: <b>${int(y.vol)}</b> menções.`];
  if (totalNeg >= 3) {
    const lider = y.neg >= b.neg ? "youtube" : "bluesky";
    const outra = lider === "youtube" ? "bluesky" : "youtube";
    const share = porRede[lider].atual.neg / totalNeg;
    const o = porRede[outra].atual, base = H[outra].negEsperado;
    const estado = !o.vol ? "não há menções" : o.taxaNeg === null || Math.abs(o.taxaNeg - base) < 0.05 ? "o sentimento segue estável"
      : o.taxaNeg > base ? `as críticas também subiram (${pct(o.taxaNeg)} negativas)` : `o sentimento está melhor que a média (${pct(o.taxaNeg)} negativas)`;
    partes.push(`O <b>${NOME_REDE[lider]}</b> concentra <b>${pct(share)}</b> das críticas; no ${NOME_REDE[outra]}, ${estado}.`);
  }
  const maxB = b.indiceMax, maxY = y.indiceMax;
  if (Math.max(maxB, maxY) > 0) partes.push(`Maior índice de crise: ${maxY >= maxB ? "YouTube" : "Bluesky"} (${fmtIndice(Math.max(maxB, maxY))}).`);
  return partes.join(" ");
}

// --- Store, status e teclado -----------------------------------------------------------
assinar((e, mudou) => {
  if (chave(e) !== carregado && (mudou.has("marca") || mudou.has("fonte") || !carregado)) { carregar(e); return; }
  render(e);
});
window.addEventListener("sismo:status", () => { const r = $("[data-ritmo]"); if (!r.hidden) r.textContent = ritmoYoutube(statusAtual()); });

document.addEventListener("keydown", (ev) => {
  if (ev.target.closest?.("input, textarea, select") || ev.ctrlKey || ev.metaKey || ev.altKey) return;
  if (ev.key === "j" || ev.key === "J") feed.mover(1);
  if (ev.key === "k" || ev.key === "K") feed.mover(-1);
  if (ev.key === "Enter" && !ev.target.closest("a, button, th")) {
    const sel = document.querySelector('[data-feed] tr[aria-selected="true"]');
    const p = sel && posts.find((x) => String(x.id) === sel.dataset.chave);
    if (p?.url) window.open(p.url, "_blank", "noopener");
  }
});

// Atualiza o histórico a cada 5 min (novas janelas, tópicos e crises).
setInterval(recarregarHistorico, 5 * 60e3);

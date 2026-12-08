/**
 * Replay da crise: reproduz como a crise aconteceu. Os posts aparecem na ordem
 * real, o volume e o índice de crise se desenham ao longo do tempo e os tópicos
 * ganham peso conforme surgem. Velocidade 1x = 1 minuto da crise por segundo.
 *
 * O índice do replay é recalculado no navegador a cada instante com a mesma
 * regra do detector (últimos 15 min contra a linha de base da crise: volume com
 * piso de Poisson e taxa de negativos por teste binomial).
 *
 * No modo Lado a lado, volume por rede (BSKY linha contínua, YT tracejada) e
 * feed em duas colunas, deixando claro onde a crise começou.
 */
import { escapar, hora, horaCurta, int, pct } from "../../dados/formato.js";
import { magnitudeDeZ } from "../../dados/sim.js";
import { casaTermo, fmtIndice } from "../tela.js";
import { serieTemporal } from "./serie.js";

const MIN = 60e3;
const PASSO = 5 * MIN;          // baldes do gráfico
const JANELA = 15 * MIN;        // janela do índice (igual ao detector)
const VELOCIDADES = [1, 4, 16]; // minutos de crise por segundo

/** Busca as menções do período da crise na API pública (/api/posts/), seguindo a paginação. */
export async function postsDaCrise(slug, de, ate, maxPaginas = 12) {
  let url = `/api/posts/?estacao=${encodeURIComponent(slug)}&de=${new Date(de).toISOString()}&ate=${new Date(ate).toISOString()}`;
  const todos = [];
  for (let i = 0; url && i < maxPaginas; i++) {
    const r = await fetch(url, { headers: { Accept: "application/json" } });
    if (!r.ok) break;
    const pg = await r.json();
    todos.push(...pg.results);
    url = pg.next;
  }
  return todos
    .filter((p) => p.sentimento)
    .map((p) => ({ id: p.id, criado: Date.parse(p.publicado_em), fonte: p.fonte, texto: p.texto, url: p.url, sentimento: p.sentimento }))
    .sort((a, b) => a.criado - b.criado);
}

/** Índice no instante t (mesma regra do detector, sobre os posts carregados). */
function indiceEm(posts, t, base, negMedia) {
  const jan = posts.filter((p) => p.criado > t - JANELA && p.criado <= t);
  const n = jan.length;
  const zVol = n >= 5 ? (n - base) / Math.max(Math.sqrt(base), 1) : 0;
  const p = Math.min(0.95, Math.max(0.05, negMedia || 0.3));
  const neg = jan.filter((x) => x.sentimento.rotulo === "neg").length;
  const zNeg = n >= 8 ? (neg / n - p) / Math.sqrt((p * (1 - p)) / n) : 0;
  return magnitudeDeZ(Math.max(zVol, zNeg));
}

export function montarReplay(container, ab, posts, { limite = 3.3 } = {}) {
  const ini = Math.min(ab.inicio - 30 * MIN, posts[0]?.criado ?? Infinity);
  const fim = Math.min(Date.now(), Math.max((ab.fim || Date.now()) + 10 * MIN, posts.at(-1)?.criado ?? 0));
  const base = ab.curva?.base ?? 1;

  // Baldes de 5 min pré-calculados (o desenho só recorta até o cursor).
  const baldes = [];
  for (let t = Math.floor(ini / PASSO) * PASSO; t <= fim; t += PASSO) {
    const doBalde = posts.filter((p) => p.criado >= t && p.criado < t + PASSO);
    const c = (f) => doBalde.filter(f).length;
    baldes.push({
      t, neg: c((p) => p.sentimento.rotulo === "neg"), neu: c((p) => p.sentimento.rotulo === "neu"), pos: c((p) => p.sentimento.rotulo === "pos"),
      bsky: c((p) => p.fonte === "bluesky"), yt: c((p) => p.fonte === "youtube"),
      indice: indiceEm(posts, t + PASSO, base, ab.negMedia),
    });
  }
  const primeiraNeg = { bluesky: posts.find((p) => p.fonte === "bluesky" && p.sentimento.rotulo === "neg"),
    youtube: posts.find((p) => p.fonte === "youtube" && p.sentimento.rotulo === "neg") };

  container.innerHTML = `
    <div class="replay-controles">
      <button type="button" class="botao botao-primario" data-play aria-keyshortcuts="Space">▶ Reproduzir</button>
      <div class="segmentado" role="radiogroup" aria-label="Velocidade" data-vel>
        ${VELOCIDADES.map((v, i) => `<button type="button" role="radio" aria-checked="${i === 0}" data-v="${v}" title="${v} min da crise por segundo">${v}x</button>`).join("")}
      </div>
      <input type="range" min="${ini}" max="${fim}" step="any" value="${ini}" aria-label="Posição no replay" data-cursor>
      <span class="replay-relogio" data-relogio aria-live="off"></span>
    </div>
    <p class="narracao" style="padding:8px 0 0" data-origem-rede></p>
    <div class="replay-grade">
      <div>
        <div class="rotulo-secao" style="margin-top:6px" data-titulo-volume>Menções a cada 5 min</div>
        <div data-r-volume></div>
        <div class="rotulo-secao" style="margin-top:8px">Índice de crise (janela de 15 min)</div>
        <div data-r-indice></div>
        <div class="raias" aria-label="Posts por rede ao longo do tempo">
          <div class="raia"><span class="rede" data-rede="bluesky">BSKY</span><svg data-raia="bluesky" preserveAspectRatio="none"></svg></div>
          <div class="raia"><span class="rede" data-rede="youtube">YT</span><svg data-raia="youtube" preserveAspectRatio="none"></svg></div>
        </div>
      </div>
      <div>
        <div class="rotulo-secao" style="margin-top:6px">Menções chegando</div>
        <div data-r-feed></div>
        <div class="rotulo-secao" style="margin-top:12px">Tópicos ganhando peso</div>
        <div data-r-topicos></div>
      </div>
    </div>`;
  const $ = (s) => container.querySelector(s);
  const cursor = $("[data-cursor]");
  let lado = false, vel = 1, tocando = false, ultimoQuadro = 0, ultimoDesenho = 0, idsMostrados = new Set();

  const criarVolume = () => serieTemporal($("[data-r-volume]"), lado
    ? { altura: 170, tipo: "linhas", grupo: "replay", brush: false, descricao: "Menções por rede durante a crise",
        camadas: [{ chave: "bsky", rotulo: "BSKY", marcador: "● ", cor: "var(--grafico-1)" }, { chave: "yt", rotulo: "YT", marcador: "■ ", cor: "var(--grafico-1)", tracejada: true }] }
    : { altura: 170, tipo: "empilhado", grupo: "replay", brush: false, descricao: "Menções por sentimento durante a crise",
        camadas: [{ chave: "neg", rotulo: "negativas", cor: "var(--neg)" }, { chave: "neu", rotulo: "neutras", cor: "var(--neu)" }, { chave: "pos", rotulo: "positivas", cor: "var(--pos)" }] });
  let volume = criarVolume();
  const indice = serieTemporal($("[data-r-indice]"), {
    altura: 100, tipo: "linhas", grupo: "replay", brush: false, dominioY: [0, 10], formatoY: (v) => v.toFixed(0), formatoLeitura: fmtIndice,
    descricao: "Índice de crise durante a crise", camadas: [{ chave: "indice", rotulo: "índice", cor: "var(--grafico-1)" }],
  });
  const maxVol = Math.max(1, ...baldes.map((b) => Math.max(b.neg + b.neu + b.pos, b.bsky, b.yt)));

  function desenhar(c, novos = true) {
    const ate = baldes.filter((b) => b.t + PASSO <= c + PASSO / 2);
    volume.definir(ate, { dominioX: [ini, fim], dominioY: [0, maxVol], faixas: [{ de: ab.inicio, ate: ab.fim || fim, rotulo: "crise" }] });
    indice.definir(ate, { dominioX: [ini, fim], limiar: { valor: limite, rotulo: `limite ${fmtIndice(limite)}` } });
    const visiveis = posts.filter((p) => p.criado <= c);
    const jan = visiveis.filter((p) => p.criado > c - JANELA);
    const negJan = jan.filter((p) => p.sentimento.rotulo === "neg").length;
    const idx = indiceEm(posts, c, base, ab.negMedia);
    const rel = Math.round((c - ab.inicio) / MIN);
    $("[data-relogio]").textContent = `${horaCurta(c)} · ${rel >= 0 ? "+" : "−"}${Math.abs(rel)} min · índice ${fmtIndice(idx)}`;
    $("[data-relogio]").title = `${int(visiveis.length)} menções até agora; ${jan.length ? pct(negJan / jan.length) : "—"} negativas nos últimos 15 min`;

    // Raias: um traço por post (● Bluesky, ■ YouTube); negativos em vermelho.
    for (const rede of ["bluesky", "youtube"]) {
      const svg = $(`[data-raia="${rede}"]`);
      const w = svg.clientWidth || 600;
      svg.setAttribute("viewBox", `0 0 ${w} 18`);
      svg.innerHTML = visiveis.filter((p) => p.fonte === rede).map((p) => {
        const x = ((p.criado - ini) / (fim - ini)) * w;
        const cor = p.sentimento.rotulo === "neg" ? "var(--neg)" : "var(--texto-2)";
        return rede === "bluesky" ? `<circle cx="${x.toFixed(1)}" cy="9" r="2.6" fill="${cor}"/>` : `<rect x="${(x - 2.4).toFixed(1)}" y="6.6" width="4.8" height="4.8" fill="${cor}"/>`;
      }).join("") + `<line x1="${((c - ini) / (fim - ini)) * w}" x2="${((c - ini) / (fim - ini)) * w}" y1="0" y2="18" stroke="var(--destaque)" stroke-width="1.5"/>`;
    }

    // Feed: últimas menções até o cursor (duas colunas no Lado a lado).
    const item = (p) => `<li class="${novos && !idsMostrados.has(p.id) ? "novo" : ""}"><span class="num">${hora(p.criado).slice(0, 5)}</span>
      <span class="metrica-sentimento" data-s="${p.sentimento.rotulo}">${p.sentimento.rotulo}</span><span title="${escapar(p.texto)}">${escapar(p.texto)}</span></li>`;
    const lista = (ps) => `<ul class="replay-feed">${ps.map(item).join("") || '<li><span></span><span></span><span class="terciario">nenhuma menção ainda</span></li>'}</ul>`;
    $("[data-r-feed]").innerHTML = lado
      ? `<div class="replay-colunas">${["bluesky", "youtube"].map((r) => `<div><span class="rede" data-rede="${r}">${r === "youtube" ? "YT" : "BSKY"}</span>${lista(visiveis.filter((p) => p.fonte === r).slice(-6).reverse())}</div>`).join("")}</div>`
      : lista(visiveis.slice(-8).reverse().map((p) => ({ ...p, texto: `${p.fonte === "youtube" ? "■ " : "● "}${p.texto}` })));
    visiveis.forEach((p) => idsMostrados.add(p.id));

    // Tópicos: menções que contêm os termos de cada tópico envolvido.
    const pesos = (ab.topicos || []).map((t) => ({ nome: t.nome, n: visiveis.filter((p) => t.termos.some((termo) => casaTermo(p, termo))).length }));
    const maxT = Math.max(1, ...pesos.map((t) => t.n));
    $("[data-r-topicos]").innerHTML = pesos.length ? pesos.map((t) => `<div class="barra-topico"><span>${escapar(t.nome)}</span><span class="num" style="text-align:right">${int(t.n)}</span>
      <span class="barra-100"><i style="width:${(t.n / maxT) * 100}%;background:var(--grafico-1)"></i></span></div>`).join("") : '<p class="secundario">Sem tópicos associados.</p>';
  }

  function textoOrigem() {
    const [b, y] = [primeiraNeg.bluesky, primeiraNeg.youtube];
    if (!b && !y) return "Nenhuma menção negativa no período carregado.";
    if (!b || !y) { const p = b || y; return `As menções negativas vieram só do <b>${p.fonte === "youtube" ? "YouTube" : "Bluesky"}</b> (primeira às <b>${horaCurta(p.criado)}</b>).`; }
    const [antes, depois] = b.criado <= y.criado ? [b, y] : [y, b];
    const nome = (p) => (p.fonte === "youtube" ? "YouTube" : "Bluesky");
    return `A crise começou no <b>${nome(antes)}</b> (primeira menção negativa às <b>${horaCurta(antes.criado)}</b>); o ${nome(depois)} reagiu ${Math.max(1, Math.round((depois.criado - antes.criado) / MIN))} min depois.`;
  }

  function quadro(ts) {
    if (!tocando) return;
    const dt = ultimoQuadro ? ts - ultimoQuadro : 0;
    ultimoQuadro = ts;
    const novo = Math.min(fim, Number(cursor.value) + (dt / 1000) * vel * MIN);
    cursor.value = novo;
    if (ts - ultimoDesenho > 150 || novo >= fim) { desenhar(novo); ultimoDesenho = ts; }
    if (novo >= fim) { pausar(); return; }
    requestAnimationFrame(quadro);
  }
  function tocar() {
    if (Number(cursor.value) >= fim) { cursor.value = ini; idsMostrados = new Set(); }
    tocando = true; ultimoQuadro = 0;
    $("[data-play]").textContent = "❚❚ Pausar";
    requestAnimationFrame(quadro);
  }
  function pausar() { tocando = false; $("[data-play]").textContent = Number(cursor.value) >= fim ? "↺ Repetir" : "▶ Reproduzir"; }

  $("[data-play]").addEventListener("click", () => (tocando ? pausar() : tocar()));
  $("[data-vel]").addEventListener("click", (ev) => {
    const b = ev.target.closest("button"); if (!b) return;
    vel = Number(b.dataset.v);
    $("[data-vel]").querySelectorAll("button").forEach((x) => x.setAttribute("aria-checked", String(x === b)));
  });
  cursor.addEventListener("input", () => { pausar(); desenhar(Number(cursor.value), false); });
  document.addEventListener("keydown", (ev) => {
    if (ev.key !== " " || ev.target.closest?.("input:not([type=range]), textarea, select, button, a")) return;
    ev.preventDefault();
    tocando ? pausar() : tocar();
  });

  const api = {
    definirLado(v) {
      if (v === lado) return;
      lado = v;
      volume.destruir();
      volume = criarVolume();
      $("[data-origem-rede]").innerHTML = textoOrigem();
      desenhar(Number(cursor.value), false);
    },
  };
  $("[data-origem-rede]").innerHTML = textoOrigem();
  desenhar(ini, false);
  return api;
}

/**
 * Sismograma ao vivo em Canvas.
 *
 * O papel corre da direita para a esquerda sob uma agulha fixa. Cada post é
 * um traço vertical: para cima = positivo (cobalto), para baixo = negativo
 * (vermelho-sinal); a amplitude é intensidade do sentimento × peso do
 * engajamento. A agulha desenha uma linha contínua que reage aos posts como
 * uma oscilação amortecida. A grade verde é desenhada no próprio papel e
 * corre junto com ele.
 */
import { escapar, fonteCurta, hora } from "../../../js/dados/formato.js";
import { cor } from "./cabecalho.js";
import { dica, movimentoReduzido } from "./efeitos.js";

const RUIDO = 1.1; // px de microtremor de fundo

export function criarSismograma(container, { janelaSeg = 180, altura = 280 } = {}) {
  const canvas = document.createElement("canvas");
  canvas.className = "block w-full";
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Sismograma ao vivo: cada traço é um post; para cima positivo, para baixo negativo.");
  container.appendChild(canvas);
  const ctx = canvas.getContext("2d");

  const posts = [];
  const trilha = []; // {t, y} amostras da agulha (relativas à linha de base)
  let W = 0, H = 0, dpr = 1, janela = janelaSeg;
  let emAbalo = false;
  let cores = {};
  let rodando = true;
  let ultimoQuadro = 0;
  const MARGEM_AGULHA = 56;
  const ALT_REGUA = 26;

  function lerCores() {
    cores = {
      papel: cor("papel"), tinta: cor("tinta"), grafite: cor("grafite"),
      grade: cor("grade"), gradeForte: cor("grade-forte"), linha: cor("linha"),
      sinal: cor("sinal"), cobalto: cor("cobalto"), sinalFraco: cor("sinal", 0.12),
    };
  }

  function redimensionar() {
    const r = container.getBoundingClientRect();
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = Math.max(280, r.width);
    H = r.width < 640 ? Math.round(altura * 0.68) : altura;
    janela = r.width < 640 ? janelaSeg / 2 : janelaSeg;
    canvas.width = W * dpr; canvas.height = H * dpr;
    canvas.style.height = `${H}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  const xDe = (t, agora) => W - MARGEM_AGULHA - ((agora - t) / 1000) * ((W - MARGEM_AGULHA) / janela);
  const area = () => H - ALT_REGUA;
  const base = () => area() / 2;
  const ampMax = () => area() / 2 - 14;

  /** Deslocamento da agulha em t: soma de oscilações amortecidas dos posts. */
  function respostaAgulha(t) {
    let y = (Math.random() - 0.5) * RUIDO * 2 * (emAbalo ? 2.4 : 1);
    for (let i = posts.length - 1; i >= 0; i--) {
      const p = posts[i];
      const dt = (t - p.criado) / 1000;
      if (dt < 0) continue;
      if (dt > 2.5) break;
      const s = p.sentimento.score >= 0 ? -1 : 1;
      y += s * p.amplitude * ampMax() * 0.55 * Math.exp(-dt / 0.32) * Math.cos(2 * Math.PI * 4.2 * dt);
    }
    return y;
  }

  function desenhar(agora) {
    const A = area(), B = base();
    ctx.clearRect(0, 0, W, H);

    // Papel + grade verde que corre com o tempo.
    ctx.fillStyle = cores.papel; ctx.fillRect(0, 0, W, H);
    const pps = (W - MARGEM_AGULHA) / janela;
    ctx.lineWidth = 1;
    for (let s = Math.floor((agora - janela * 1000) / 1000); s <= agora / 1000 + 1; s++) {
      const x = Math.round(xDe(s * 1000, agora)) + 0.5;
      if (x < 0 || x > W - MARGEM_AGULHA) continue;
      const forte = s % 10 === 0;
      if (!forte && pps < 4) continue;
      ctx.strokeStyle = forte ? cores.gradeForte : cores.grade;
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, A); ctx.stroke();
    }
    for (let y = B % 10; y < A; y += 10) {
      const forte = Math.abs(Math.round(y - B)) % 50 === 0;
      ctx.strokeStyle = forte ? cores.gradeForte : cores.grade;
      ctx.beginPath(); ctx.moveTo(0, Math.round(y) + 0.5); ctx.lineTo(W - MARGEM_AGULHA, Math.round(y) + 0.5); ctx.stroke();
    }

    // Faixa de abalo ativo.
    if (emAbalo) {
      ctx.fillStyle = cores.sinalFraco;
      ctx.fillRect(xDe(emAbalo, agora), 0, W - MARGEM_AGULHA - xDe(emAbalo, agora), A);
    }

    // Linha de base.
    ctx.strokeStyle = cores.tinta; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, Math.round(B) + 0.5); ctx.lineTo(W - MARGEM_AGULHA, Math.round(B) + 0.5); ctx.stroke();

    // Traços dos posts.
    for (const p of posts) {
      const x = xDe(p.criado, agora);
      if (x < -2) continue;
      const pol = p.sentimento.rotulo;
      const h = Math.max(3, p.amplitude * ampMax()) * (pol === "neu" ? 0.35 : 1);
      const dir = pol === "neg" ? 1 : -1;
      ctx.strokeStyle = pol === "pos" ? cores.cobalto : pol === "neg" ? cores.sinal : cores.grafite;
      ctx.lineWidth = pol === "neu" ? 1 : 1.6;
      ctx.beginPath(); ctx.moveTo(x, B); ctx.lineTo(x, B + dir * h); ctx.stroke();
      ctx.fillStyle = ctx.strokeStyle;
      ctx.fillRect(x - 1.5, B + dir * h - 1.5, 3, 3);
    }

    // Traço contínuo da agulha. A tinta já registrada não muda de cor:
    // cada amostra guarda se foi escrita durante um abalo.
    let primeiro = true, vermelho = null;
    for (const s of trilha) {
      const x = xDe(s.t, agora);
      if (x < -2) continue;
      if (s.abalo !== vermelho) {
        if (!primeiro) { ctx.lineTo(x, B + s.y); ctx.stroke(); }
        vermelho = s.abalo;
        ctx.strokeStyle = vermelho ? cores.sinal : cores.tinta;
        ctx.lineWidth = vermelho ? 1.5 : 1.1;
        ctx.beginPath(); ctx.moveTo(x, B + s.y); primeiro = false;
      } else ctx.lineTo(x, B + s.y);
    }
    if (!primeiro) ctx.stroke();

    // Mecanismo da agulha à direita.
    const xa = W - MARGEM_AGULHA;
    const ya = B + (trilha.length ? trilha[trilha.length - 1].y : 0);
    ctx.fillStyle = cores.papel; ctx.fillRect(xa + 1, 0, MARGEM_AGULHA, A);
    ctx.strokeStyle = cores.tinta; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(xa + 0.5, 0); ctx.lineTo(xa + 0.5, A); ctx.stroke();
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(xa, ya); ctx.lineTo(W - 8, B); ctx.stroke();
    ctx.beginPath(); ctx.arc(W - 8, B, 4, 0, Math.PI * 2); ctx.fillStyle = cores.tinta; ctx.fill();
    ctx.beginPath(); ctx.arc(xa, ya, 2.6, 0, Math.PI * 2); ctx.fillStyle = emAbalo ? cores.sinal : cores.tinta; ctx.fill();
    ctx.font = "500 9.5px 'IBM Plex Mono', monospace";
    ctx.fillStyle = cores.grafite; ctx.textAlign = "right";
    ctx.fillText("+", W - 4, 12); ctx.fillText("−", W - 4, A - 4);

    // Régua de tempo (mono) embaixo.
    const y0 = A;
    ctx.fillStyle = cores.papel; ctx.fillRect(0, y0, W, ALT_REGUA);
    ctx.strokeStyle = cores.tinta; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, y0 + 0.5); ctx.lineTo(W, y0 + 0.5); ctx.stroke();
    ctx.textAlign = "center";
    const passoRotulo = janela > 120 ? 30 : 15;
    for (let s = Math.floor((agora - janela * 1000) / 5000) * 5; s <= agora / 1000; s += 5) {
      const x = Math.round(xDe(s * 1000, agora)) + 0.5;
      if (x < 0 || x > xa) continue;
      const maior = s % passoRotulo === 0;
      ctx.strokeStyle = maior ? cores.tinta : cores.grafite;
      ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, y0 + (maior ? 8 : 4)); ctx.stroke();
      if (maior && x > 30 && x < xa - 30) { ctx.fillStyle = cores.grafite; ctx.fillText(hora(s * 1000), x, y0 + 20); }
    }
    ctx.textAlign = "left"; ctx.fillStyle = cores.tinta;
    ctx.fillText("AGORA", xa + 6, y0 + 20);
  }

  function quadro(ts) {
    if (!rodando) return;
    const reduzido = movimentoReduzido();
    if (!reduzido || ts - ultimoQuadro > 1000) {
      const agora = Date.now();
      trilha.push({ t: agora, y: respostaAgulha(agora), abalo: Boolean(emAbalo) });
      const limite = agora - (janela + 5) * 1000;
      while (trilha.length && trilha[0].t < limite) trilha.shift();
      while (posts.length && posts[0].criado < limite) posts.shift();
      desenhar(agora);
      ultimoQuadro = ts;
    }
    requestAnimationFrame(quadro);
  }

  // Dica ao passar o mouse sobre um traço.
  canvas.addEventListener("mousemove", (ev) => {
    const r = canvas.getBoundingClientRect();
    const mx = ev.clientX - r.left;
    const agora = Date.now();
    let melhor = null, dmin = 6;
    for (const p of posts) {
      const d = Math.abs(xDe(p.criado, agora) - mx);
      if (d < dmin || (d === dmin && melhor && p.amplitude > melhor.amplitude)) { dmin = d; melhor = p; }
    }
    if (!melhor) return dica.esconder();
    const s = melhor.sentimento;
    const corSent = s.rotulo === "pos" ? "text-cobalto" : s.rotulo === "neg" ? "text-sinal" : "text-grafite";
    dica.mostrar(`
      <div class="rotulo flex gap-2"><span>${fonteCurta(melhor.fonte)}</span><span>${hora(melhor.criado)}</span><span>autor ${melhor.autor.slice(0, 4)}</span></div>
      <p class="mt-1">${escapar(melhor.texto)}</p>
      <div class="mt-1.5 font-mono text-[11px] ${corSent}">sentimento ${s.rotulo} · ${s.score >= 0 ? "+" : ""}${s.score.toFixed(2)} · ${melhor.likes} curt.</div>`,
      ev.pageX, ev.pageY);
  });
  canvas.addEventListener("mouseleave", () => dica.esconder());

  const ro = new ResizeObserver(() => redimensionar());
  ro.observe(container);
  window.addEventListener("sismo:turno", () => setTimeout(lerCores, 20));
  // Durante a transição de 400ms as cores mudam; relê algumas vezes.
  window.addEventListener("sismo:turno", () => { for (const ms of [120, 240, 420]) setTimeout(lerCores, ms); });

  lerCores();
  redimensionar();
  requestAnimationFrame(quadro);

  return {
    adicionar(p) { posts.push(p); },
    carregar(lista) {
      // Substitui (não soma): após uma reconexão o servidor reenvia os recentes.
      posts.length = 0;
      posts.push(...lista.slice().sort((a, b) => a.criado - b.criado));
      const agora = Date.now();
      trilha.length = 0;
      for (let t = agora - (janela + 2) * 1000; t < agora; t += 50) trilha.push({ t, y: respostaAgulha(t), abalo: false });
    },
    abalo(ativo) { emAbalo = ativo ? (emAbalo || Date.now()) : false; },
    limpar() { posts.length = 0; trilha.length = 0; emAbalo = false; },
    parar() { rodando = false; ro.disconnect(); },
  };
}

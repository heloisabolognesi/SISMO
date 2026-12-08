/** Efeitos globais: tremor da tela, carimbo de abalo, dica flutuante. */
import { escapar, mag } from "../../../js/dados/formato.js";

export const movimentoReduzido = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Micro tremor de 2px / 300ms na tela inteira. */
export function tremer() {
  if (movimentoReduzido()) return;
  const palco = document.getElementById("palco");
  palco.classList.remove("animate-tremor");
  void palco.offsetWidth;
  palco.classList.add("animate-tremor");
}

/** Carimbo "ABALO REGISTRADO" com leve rotação; some após alguns segundos. */
export function carimbar(abalo) {
  const alvo = document.getElementById("carimbo-abalo");
  alvo.innerHTML = `
    <div class="carimbo animate-carimbo text-center leading-none">
      <div class="text-[clamp(2.4rem,7vw,6rem)]">Abalo registrado</div>
      <div class="mt-2 font-mono text-[clamp(.8rem,1.4vw,1.1rem)] font-semibold normal-case tracking-normal">
        M ${mag(abalo.magnitude)} · estação ${escapar(abalo.estacaoNome)} · ${escapar(abalo.placaNome)}
      </div>
    </div>`;
  alvo.hidden = false;
  clearTimeout(carimbar._t);
  carimbar._t = setTimeout(() => { alvo.hidden = true; alvo.innerHTML = ""; }, 4200);
}

/** Dica flutuante reutilizável. */
export const dica = {
  el: () => document.getElementById("dica"),
  mostrar(html, x, y) {
    const el = this.el();
    el.innerHTML = html;
    el.hidden = false;
    const w = el.offsetWidth, h = el.offsetHeight;
    const px = Math.min(window.scrollX + document.documentElement.clientWidth - w - 12, x + 14);
    const py = y - h - 14 < window.scrollY ? y + 18 : y - h - 14;
    el.style.left = `${Math.max(8, px)}px`;
    el.style.top = `${py}px`;
  },
  esconder() { this.el().hidden = true; },
};

/**
 * Carregamento: a agulha desenhando uma linha reta tremida (nunca spinner).
 * Retorna uma função que remove o indicador.
 */
export function carregando(container, rotulo = "calibrando agulha") {
  const w = 220, h = 24;
  let d = `M0 ${h / 2}`;
  for (let x = 2; x <= w; x += 2) d += ` L${x} ${(h / 2 + (Math.random() - 0.5) * 2.4).toFixed(1)}`;
  const el = document.createElement("div");
  el.className = "flex flex-col items-start gap-1 py-6";
  el.setAttribute("role", "status");
  el.innerHTML = `
    <svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" class="text-tinta overflow-visible">
      <path d="${d}" fill="none" stroke="currentColor" stroke-width="1.2" pathLength="1"
        style="stroke-dasharray:1;stroke-dashoffset:1;animation:sismo-traco 1.4s linear infinite"/>
    </svg>
    <span class="rotulo">${rotulo}…</span>`;
  if (!document.getElementById("sismo-traco-kf")) {
    const st = document.createElement("style");
    st.id = "sismo-traco-kf";
    st.textContent = "@keyframes sismo-traco{0%{stroke-dashoffset:1}80%{stroke-dashoffset:0}100%{stroke-dashoffset:0;opacity:0}}";
    document.head.appendChild(st);
  }
  container.appendChild(el);
  return () => el.remove();
}

/** Aguarda um pouco antes de montar (simula latência e mostra a agulha). */
export const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));

/**
 * Aviso (toast) no canto da tela, como uma tira de teletipo: rótulo mono com
 * horário, texto e um link opcional. Some sozinho após alguns segundos.
 */
export function avisar({ rotulo = "Alerta", texto, link, linkTexto = "abrir boletim", grave = false, duracao = 9000 }) {
  let pilha = document.getElementById("avisos");
  if (!pilha) {
    pilha = document.createElement("div");
    pilha.id = "avisos";
    pilha.className = "fixed right-3 bottom-3 z-[75] flex flex-col gap-2 w-[min(380px,calc(100vw-24px))] nao-imprimir";
    pilha.setAttribute("aria-live", "polite");
    document.body.appendChild(pilha);
  }
  const el = document.createElement("div");
  el.className = `border ${grave ? "border-sinal" : "border-tinta"} bg-papel px-3 py-2.5 text-[14px] leading-snug`;
  el.style.cssText = "opacity:0;transform:translateX(16px);transition:opacity .3s ease,transform .3s ease";
  const agora = new Date();
  const hh = [agora.getHours(), agora.getMinutes(), agora.getSeconds()].map((n) => String(n).padStart(2, "0")).join(":");
  el.innerHTML = `
    <div class="flex justify-between gap-3 rotulo ${grave ? "text-sinal" : ""}"><span>${escapar(rotulo)}</span><span class="num">${hh}</span></div>
    <p class="mt-1">${escapar(texto)}</p>
    ${link ? `<a class="mt-1.5 inline-block font-mono text-[11px] uppercase underline underline-offset-2" href="${link}">${escapar(linkTexto)} →</a>` : ""}`;
  pilha.prepend(el);
  requestAnimationFrame(() => { el.style.opacity = "1"; el.style.transform = "none"; });
  setTimeout(() => { el.style.opacity = "0"; setTimeout(() => el.remove(), 350); }, duracao);
  while (pilha.children.length > 4) pilha.lastElementChild.remove();
}

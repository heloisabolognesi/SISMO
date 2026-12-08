/** Cabeçalho: relógio, alavanca de turno, LEDs das fontes e contador de abalos. */
import { hora, horaCurta } from "../../../js/dados/formato.js";
import { odometro } from "./odometro.js";

const $ = (s) => document.querySelector(s);

export function iniciarCabecalho() {
  const relogio = $("[data-relogio]");
  const tick = () => { if (relogio) relogio.textContent = hora(Date.now()); };
  tick();
  setInterval(tick, 1000);

  // Última coleta do YouTube: ciclo de 20 minutos.
  const yt = $("[data-status-youtube]");
  if (yt) yt.textContent = horaCurta(Math.floor(Date.now() / 1200e3) * 1200e3);

  const alavanca = $("[data-turno-alavanca]");
  if (alavanca) {
    const html = document.documentElement;
    alavanca.setAttribute("aria-checked", String(html.dataset.turno === "noite"));
    alavanca.addEventListener("click", () => {
      html.classList.add("trocando-turno");
      const noite = html.dataset.turno !== "noite";
      html.dataset.turno = noite ? "noite" : "papel";
      alavanca.setAttribute("aria-checked", String(noite));
      try { localStorage.setItem("sismo.turno", html.dataset.turno); } catch (e) { /* sem storage */ }
      setTimeout(() => html.classList.remove("trocando-turno"), 450);
      window.dispatchEvent(new CustomEvent("sismo:turno", { detail: { noite } }));
    });
  }
}

let contador;
export function definirAbalosAtivos(n) {
  const el = $("[data-contador-abalos]");
  if (!el) return;
  contador ||= odometro(el);
  contador.definir(n);
}

export function definirConexao(estado, rotulo) {
  const led = $("[data-led-conexao]");
  const txt = $("[data-status-conexao]");
  if (led) led.className = `led ${estado === "aberta" ? "led-ok" : estado === "caindo" ? "led-vivo" : ""}`;
  if (txt) txt.textContent = rotulo;
}

/** Lê a cor atual de um token CSS (para Canvas e D3). */
export function cor(nome, alfa = 1) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(`--${nome}`).trim().split(/\s+/).join(",");
  return alfa === 1 ? `rgb(${v})` : `rgba(${v},${alfa})`;
}

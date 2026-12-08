/** Avisos (toasts) no canto inferior direito: discretos, empilhados, com link opcional. */
import { escapar, hora } from "../../dados/formato.js";

export function avisar({ titulo, texto = "", link = null, linkTexto = "Abrir", grave = false, duracao = 9000 }) {
  let pilha = document.getElementById("avisos");
  if (!pilha) {
    pilha = document.createElement("div");
    pilha.id = "avisos";
    pilha.className = "avisos nao-imprimir";
    pilha.setAttribute("role", "status");
    pilha.setAttribute("aria-live", "polite");
    document.body.appendChild(pilha);
  }
  const el = document.createElement("div");
  el.className = `aviso${grave ? " aviso-grave" : ""}`;
  el.innerHTML = `
    <div class="aviso-cabeca"><strong>${escapar(titulo)}</strong><span class="num terciario">${hora(Date.now())}</span></div>
    ${texto ? `<p>${escapar(texto)}</p>` : ""}
    ${link ? `<a href="${link}">${escapar(linkTexto)} →</a>` : ""}`;
  pilha.prepend(el);
  requestAnimationFrame(() => el.classList.add("visivel"));
  setTimeout(() => { el.classList.remove("visivel"); setTimeout(() => el.remove(), 200); }, duracao);
  while (pilha.children.length > 4) pilha.lastElementChild.remove();
}

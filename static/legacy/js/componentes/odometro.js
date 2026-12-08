/**
 * Contador mecânico: cada dígito é uma fita 0–9 que rola até o valor.
 * odometro(el).definir(4.7, { casas: 1 })
 */
export function odometro(el) {
  el.classList.add("odometro");
  el.setAttribute("role", "img");
  let atual = "";

  function montar(texto) {
    el.innerHTML = "";
    for (const c of texto) {
      if (/\d/.test(c)) {
        const dig = document.createElement("span");
        dig.className = "dig";
        const fita = document.createElement("span");
        fita.className = "fita";
        for (let i = 0; i <= 9; i++) {
          const s = document.createElement("span");
          s.textContent = i;
          fita.appendChild(s);
        }
        dig.appendChild(fita);
        el.appendChild(dig);
      } else {
        const s = document.createElement("span");
        s.className = "fixo";
        s.textContent = c;
        el.appendChild(s);
      }
    }
  }

  return {
    definir(valor, { casas = 0, separador = "," } = {}) {
      const texto = Number(valor).toFixed(casas).replace(".", separador);
      el.setAttribute("aria-label", texto);
      const estrutura = texto.replace(/\d/g, "0");
      if (estrutura !== atual.replace(/\d/g, "0")) {
        montar(texto);
        // força layout antes de aplicar a posição, para a fita rolar
        void el.offsetWidth;
      }
      atual = texto;
      const fitas = el.querySelectorAll(".fita");
      let i = 0;
      for (const c of texto) {
        if (/\d/.test(c)) fitas[i++].style.transform = `translateY(${-Number(c)}em)`;
      }
    },
  };
}

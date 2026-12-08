/**
 * Executado em todas as páginas: cabeçalho (relógio, turno), estado real das
 * fontes, contador de abalos e alertas em tempo real (toast + carimbo + tremor).
 */
import { definirAbalosAtivos, definirConexao, iniciarCabecalho } from "../componentes/cabecalho.js";
import { avisar, carimbar, tremer } from "../componentes/efeitos.js";
import { dados, MODO } from "../../../js/dados/fonte.js";
import { horaCurta, mag } from "../../../js/dados/formato.js";

iniciarCabecalho();

const $ = (s) => document.querySelector(s);

async function atualizarStatus() {
  try {
    const s = await dados.status();
    const ledB = $("[data-led-bluesky]");
    const txtB = $("[data-status-bluesky]");
    ledB.className = `led ${s.bluesky.aoVivo ? "led-vivo" : ""}`;
    txtB.textContent = s.bluesky.aoVivo ? "ao vivo" : s.bluesky.ultimoEvento ? `parado desde ${horaCurta(s.bluesky.ultimoEvento)}` : "coletor parado";
    $("[data-status-youtube]").textContent = s.youtube.ultimaColeta ? horaCurta(s.youtube.ultimaColeta) : "--:--";
    $("[data-led-youtube]").className = `led ${s.youtube.bloqueada ? "led-vivo" : s.youtube.ultimaColeta ? "led-ok" : ""}`;
    if (s.youtube.cotaLimite) $("[data-led-youtube]").parentElement.title = `Cota do YouTube hoje: ${s.youtube.cotaUsada} de ${s.youtube.cotaLimite} unidades`;
  } catch {
    $("[data-status-bluesky]").textContent = "sem resposta";
  }
}

atualizarStatus();
setInterval(atualizarStatus, 60000);

if (MODO === "simulador") {
  definirConexao("aberta", "simulador");
  dados.abalos().then((lista) => definirAbalosAtivos(lista.filter((a) => a.status !== "encerrado").length));
} else {
  const canal = dados.alertas();
  canal.on("conexao", (c) => {
    if (c.estado === "aberta") definirConexao("aberta", c.modo === "polling" ? "ao vivo · polling" : "ao vivo");
    else if (c.estado === "caindo") definirConexao("caindo", `reconectando (${c.tentativa})`);
    else definirConexao("fechada", "desconectado");
  });
  canal.on("abalos.ativos", (d) => definirAbalosAtivos(d.total));
  canal.on("abalo.novo", (ab) => {
    if (ab.notificar === false) return; // deduplicado (mesmo acontecimento já notificado)
    tremer();
    carimbar(ab);
    avisar({ rotulo: `Abalo · estação ${ab.estacaoNome}`, grave: true,
      texto: `Magnitude ${mag(ab.magnitude).replace(".", ",")} · ${ab.placaNome}`, link: `/abalos/${encodeURIComponent(ab.id)}/` });
    window.dispatchEvent(new CustomEvent("sismo:abalo", { detail: ab }));
  });
  canal.on("abalo.atualizado", (ab) => {
    if (ab.evento === "replica") {
      tremer();
      avisar({ rotulo: `Réplica · estação ${ab.estacaoNome}`, grave: true, texto: `Novo pico no abalo ${ab.id}`, link: `/abalos/${encodeURIComponent(ab.id)}/` });
    } else if (ab.evento === "encerrado") {
      avisar({ rotulo: `Abalo encerrado · ${ab.estacaoNome}`, texto: `${ab.id} voltou ao normal`, link: `/abalos/${encodeURIComponent(ab.id)}/` });
    }
    window.dispatchEvent(new CustomEvent("sismo:abalo", { detail: ab }));
  });
}

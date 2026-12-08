/** Placas tectônicas: grafo de forças, painel da placa e hashtags em ascensão. */
import { movimentoReduzido } from "../componentes/efeitos.js";
import { corSentimento, escalaSentimento, sparkline } from "../componentes/graficos.js";
import { teclas } from "../componentes/instrumentos.js";
import { dados } from "../../../js/dados/fonte.js";
import { dec, escapar, fonteCurta, hora, int, sinalPct } from "../../../js/dados/formato.js";
import { semente } from "../../../js/dados/sim.js";

const d3 = window.d3;
const $ = (s) => document.querySelector(s);
const params = new URLSearchParams(location.search);
let escolha = params.get("estacao") || "todas";
let simulacao = null;

const ESTACOES = await dados.estacoes();
const itens = [{ valor: "todas", codigo: "00", nome: "Todas" }, ...ESTACOES.map((e) => ({ valor: e.slug, codigo: e.codigo, nome: e.nome }))];
teclas($("[data-teclas]"), itens, escolha, (v) => {
  escolha = v;
  history.replaceState(null, "", v === "todas" ? location.pathname : `?estacao=${v}`);
  montar();
});

const selecionadas = () => (escolha === "todas" ? ESTACOES : ESTACOES.filter((e) => e.slug === escolha));

async function coletarPlacas() {
  const ests = selecionadas();
  const hs = await Promise.all(ests.map((e) => dados.historico(e.slug)));
  return ests.flatMap((e, i) => hs[i].placas.map((p) => ({ ...p, estacao: e })));
}

/** Polígono irregular (placa) determinístico pelo id. */
function poligono(id, r) {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) | 0;
  const rnd = semente(h);
  const n = 9 + Math.floor(rnd() * 4);
  const giro = rnd() * Math.PI;
  return d3.range(n).map((i) => {
    const a = giro + (i / n) * Math.PI * 2 + (rnd() - 0.5) * 0.35;
    const rr = r * (0.8 + rnd() * 0.32);
    return [Math.cos(a) * rr, Math.sin(a) * rr];
  });
}

async function montar() {
  simulacao?.stop();
  const alvo = $("[data-mapa]");
  alvo.innerHTML = "";
  const placas = await coletarPlacas();
  if (!placas.length) {
    alvo.innerHTML = `<div class="absolute inset-0 flex items-center justify-center p-8 text-center"><p class="max-w-md text-[15px] leading-relaxed text-grafite">
      Nenhuma placa calculada ainda para esta seleção. Os tópicos (TF-IDF + NMF) são recalculados a cada hora quando a estação
      tem ao menos 12 menções nos últimos 7 dias.</p></div>`;
    $("[data-legenda-mapa]").textContent = "0 placas";
    $("[data-painel]").innerHTML = "";
    hashtags();
    return;
  }
  const W = alvo.clientWidth, H = alvo.clientHeight;
  // Raio proporcional a √volume, calibrado para as placas cobrirem ~30% da área.
  const k = Math.sqrt((0.3 * W * H) / (Math.PI * d3.sum(placas, (p) => p.volume)));
  const raio = (v) => Math.max(16, Math.min(H * 0.2, k * Math.sqrt(v)));
  const cor = corSentimento();

  const nos = placas.map((p) => ({ ...p, r: raio(p.volume), forma: poligono(p.id, raio(p.volume)) }));
  const ligacoes = [];
  for (let i = 0; i < nos.length; i++) {
    for (let j = i + 1; j < nos.length; j++) {
      const comuns = nos[i].termos.filter((t) => nos[j].termos.includes(t));
      if (comuns.length) ligacoes.push({ source: nos[i].id, target: nos[j].id, comuns });
    }
  }
  $("[data-legenda-mapa]").textContent = `${nos.length} placas · ${ligacoes.length} linhas de falha · tamanho = menções 24 h`;

  const svg = d3.select(alvo).append("svg").attr("width", W).attr("height", H).attr("class", "block").attr("role", "img")
    .attr("aria-label", `Mapa de ${nos.length} placas tectônicas (tópicos)`);

  const gFalhas = svg.append("g");
  const falhas = gFalhas.selectAll("g").data(ligacoes).join("g");
  falhas.append("line").style("stroke", "rgb(var(--tinta))").attr("stroke-dasharray", "5 3").attr("stroke-width", 1);
  // Os termos da falha só aparecem nas ligações da placa selecionada.
  falhas.append("text").attr("class", "font-mono").attr("font-size", 10.5).attr("font-weight", 600).attr("text-anchor", "middle")
    .style("fill", "rgb(var(--sinal))").attr("paint-order", "stroke").style("stroke", "rgb(var(--papel))").attr("stroke-width", 4)
    .attr("visibility", "hidden").text((d) => d.comuns.join(" · "));

  const g = svg.append("g").selectAll("g").data(nos).join("g")
    .attr("tabindex", 0).attr("role", "button").attr("aria-label", (d) => `Placa ${d.nome}, ${d.volume} menções`)
    .style("cursor", "pointer");
  g.append("path").attr("d", (d) => d3.line().curve(d3.curveLinearClosed)(d.forma))
    .attr("fill", (d) => cor(d.sentimento)).attr("fill-opacity", 0.2)
    .attr("stroke", (d) => cor(d.sentimento)).attr("stroke-width", 1.6);
  // Hachura interna nas placas negativas: textura de "zona de risco".
  g.filter((d) => d.sentimento < -0.3).append("path")
    .attr("d", (d) => d3.line().curve(d3.curveLinearClosed)(d.forma.map(([x, y]) => [x * 0.86, y * 0.86])))
    .attr("fill", "none").attr("stroke", (d) => cor(d.sentimento)).attr("stroke-width", 0.6).attr("stroke-dasharray", "1 3");
  // Nome dentro da placa quando cabe; abaixo dela quando a placa é pequena.
  const cabe = (d) => d.r * 1.9 > d.nome.length * Math.max(11, Math.min(22, d.r / 3.4)) * 0.42;
  nos.forEach((d) => { d.rotuloFora = !cabe(d); });
  g.append("text").attr("text-anchor", "middle")
    .attr("dy", (d) => (!cabe(d) ? d.r + 13 : d.r > 34 ? -1.5 : 4))
    .attr("class", "font-display").style("font-stretch", "68%").style("font-variation-settings", '"wdth" 68')
    .attr("font-weight", 700).attr("font-size", (d) => (cabe(d) ? Math.max(11, Math.min(22, d.r / 3.4)) : 12))
    .style("fill", "rgb(var(--tinta))").attr("paint-order", "stroke").style("stroke", "rgb(var(--papel))").attr("stroke-width", 3)
    .text((d) => d.nome);
  g.filter((d) => d.r > 34 && cabe(d)).append("text").attr("text-anchor", "middle").attr("dy", "1.35em")
    .attr("class", "font-mono").attr("font-size", 10).style("fill", "rgb(var(--grafite))")
    .text((d) => `${int(d.volume)} · ${sinalPct(d.crescimento)}`);
  if (escolha === "todas") {
    g.filter((d) => d.r > 28).append("text").attr("text-anchor", "middle").attr("dy", (d) => -d.r * 0.55)
      .attr("class", "font-mono").attr("font-size", 9).style("fill", "rgb(var(--grafite))").text((d) => d.estacao.nome.toUpperCase());
  }

  const selecionar = (d) => {
    g.select("path").attr("stroke-width", (n) => (n.id === d.id ? 3 : 1.6));
    const minha = (l) => l.source.id === d.id || l.target.id === d.id;
    falhas.select("text").attr("visibility", (l) => (minha(l) ? "visible" : "hidden"));
    falhas.select("line").attr("stroke-width", (l) => (minha(l) ? 1.6 : 0.8)).attr("opacity", (l) => (minha(l) ? 1 : 0.45));
    falhas.filter(minha).raise();
    painel(d);
  };
  g.on("click", (_, d) => selecionar(d)).on("keydown", (ev, d) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); selecionar(d); } });

  simulacao = d3.forceSimulation(nos)
    .force("carga", d3.forceManyBody().strength((d) => -14 * d.r))
    .force("ligacao", d3.forceLink(ligacoes).id((d) => d.id).distance((l) => l.source.r + l.target.r + 48).strength(0.25))
    .force("colisao", d3.forceCollide((d) => d.r * 1.12 + 16).iterations(2))
    .force("x", d3.forceX(W / 2).strength(0.03))
    .force("y", d3.forceY(H / 2).strength(0.05))
    .velocityDecay(0.55)
    .on("tick", () => {
      // Mantém polígono (até 1,12·r) e rótulo externo dentro do papel.
      for (const n of nos) {
        const rx = n.r * 1.14 + 16 + (n.rotuloFora ? 46 : 0);
        const ry = n.r * 1.14 + 16;
        n.x = Math.max(rx, Math.min(W - rx, n.x));
        n.y = Math.max(ry, Math.min(H - ry - (n.rotuloFora ? 16 : 0), n.y));
      }
      g.attr("transform", (d) => `translate(${d.x},${d.y})`);
      falhas.select("line").attr("x1", (d) => d.source.x).attr("y1", (d) => d.source.y).attr("x2", (d) => d.target.x).attr("y2", (d) => d.target.y);
      falhas.select("text").attr("x", (d) => (d.source.x + d.target.x) / 2).attr("y", (d) => (d.source.y + d.target.y) / 2);
    });
  // Deriva continental: as placas nunca param totalmente.
  if (!movimentoReduzido()) simulacao.alphaTarget(0.012);

  g.call(d3.drag()
    .on("start", (ev, d) => { simulacao.alphaTarget(0.25).restart(); d.fx = d.x; d.fy = d.y; })
    .on("drag", (ev, d) => { d.fx = ev.x; d.fy = ev.y; })
    .on("end", (ev, d) => { simulacao.alphaTarget(movimentoReduzido() ? 0 : 0.012); d.fx = null; d.fy = null; }));

  selecionar(nos.slice().sort((a, b) => b.crescimento - a.crescimento)[0]);
  hashtags();
}

function painel(p) {
  const el = $("[data-painel]");
  const pesos = p.termos.map((t, i) => ({ t, w: 1 - i * 0.22 }));
  const marcador = (s) => s.rotulo === "pos" ? '<span class="text-cobalto">▲</span>' : s.rotulo === "neg" ? '<span class="text-sinal">▼</span>' : '<span class="text-grafite">■</span>';
  el.innerHTML = `
    <p class="rotulo flex gap-2"><span class="plaqueta">Placa</span><span>Estação ${escapar(p.estacao.codigo)} · ${escapar(p.estacao.nome)}</span></p>
    <h2 class="font-display cond font-bold text-[42px] leading-[0.95] mt-3">${escapar(p.nome)}</h2>
    <dl class="mt-4 grid grid-cols-2 gap-y-2 border-y border-tinta py-3 font-mono text-[12.5px]">
      <dt class="text-grafite">menções 24 h</dt><dd class="num text-right">${int(p.volume)}</dd>
      <dt class="text-grafite">média 7 dias</dt><dd class="num text-right">${int(p.media7)}</dd>
      <dt class="text-grafite">crescimento</dt><dd class="num text-right ${p.crescimento > 0.3 ? "text-sinal" : ""}">${sinalPct(p.crescimento)}</dd>
      <dt class="text-grafite">sentimento médio</dt><dd class="num text-right">${p.sentimento >= 0 ? "+" : "−"}${dec(Math.abs(p.sentimento))}</dd>
    </dl>
    <div class="mt-2 flex justify-between font-mono text-[10px] text-grafite"><span>−1</span><span>0</span><span>+1</span></div>
    ${escalaSentimento(p.sentimento, { largura: 999 }).replace("width:999px", "width:100%")}

    <h3 class="rotulo mt-6">Termos-chave (peso NMF)</h3>
    <ol class="mt-2">${pesos.map(({ t, w }) => `
      <li class="grid grid-cols-[1fr_6rem] items-center gap-3 py-1 border-b border-linha">
        <span class="font-mono text-[13px]">${escapar(t)}</span>
        <span class="h-[5px] bg-linha"><span class="block h-full bg-tinta" style="width:${w * 100}%"></span></span>
      </li>`).join("")}</ol>

    <h3 class="rotulo mt-6">Evolução · 30 dias</h3>
    <div class="mt-2" data-spark></div>

    <h3 class="rotulo mt-6">Posts exemplares</h3>
    <ol class="mt-1">${p.exemplos.map((x) => `
      <li class="py-2.5 border-b border-linha">
        <div class="rotulo flex gap-2">${marcador(x.sentimento)}<span>${fonteCurta(x.fonte)}</span><span class="num">${hora(x.criado)}</span><span>autor ${x.autor.slice(0, 4)}</span></div>
        <p class="mt-1 text-[14px] leading-snug">${escapar(x.texto)}</p>
      </li>`).join("")}</ol>`;
  sparkline(el.querySelector("[data-spark]"), p.serie);
}

async function hashtags() {
  const ests = selecionadas();
  const hs = await Promise.all(ests.map((e) => dados.historico(e.slug)));
  const linhas = ests.flatMap((e, i) => hs[i].hashtags.map((h) => ({ ...h, estacao: e })))
    .sort((a, b) => b.crescimento - a.crescimento).slice(0, 12);
  const max = d3.max(linhas, (h) => Math.abs(h.crescimento)) || 1;
  $("[data-hashtags] tbody").innerHTML = linhas.map((h, i) => `
    <tr class="border-b border-linha">
      <td class="py-2.5 pr-3 num text-grafite">${String(i + 1).padStart(2, "0")}</td>
      <td class="py-2.5 pr-3 font-display cond font-semibold text-[18px]">${escapar(h.tag)}</td>
      <td class="py-2.5 pr-3 font-mono text-[12px] text-grafite">${escapar(h.estacao.nome)}</td>
      <td class="py-2.5 pr-3 num text-right">${int(h.atual)}</td>
      <td class="py-2.5 pr-3 num text-right text-grafite">${int(h.media)}</td>
      <td class="py-2.5 pr-3"><div class="flex items-center gap-2"><span class="h-[6px] ${h.crescimento > 0 ? "bg-tinta" : "bg-grafite/40"}" style="width:${Math.max(2, (Math.abs(h.crescimento) / max) * 100)}%"></span><span class="num text-[12.5px]">${sinalPct(h.crescimento)}</span></div></td>
      <td class="py-2.5 text-right">${h.crescimento > 0.5 ? '<span class="plaqueta bg-sinal">emergente</span>' : ""}</td>
    </tr>`).join("");
}

montar();
let espera;
window.addEventListener("resize", () => { clearTimeout(espera); espera = setTimeout(montar, 250); });
window.addEventListener("sismo:turno", () => setTimeout(montar, 450));

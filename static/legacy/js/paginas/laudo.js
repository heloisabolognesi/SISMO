/** Laudo de período: página de jornal imprimível com gráficos e conclusões automáticas. */
import { carregando, esperar } from "../componentes/efeitos.js";
import { helicorder, teclas } from "../componentes/instrumentos.js";
import { dados } from "../../../js/dados/fonte.js";
import { dataCurta, dataExtenso, dataHora, dec, diaMes, escapar, int, mag, marca, pct, sinalPct } from "../../../js/dados/formato.js";
import { DIA } from "../../../js/dados/sim.js";
import { conclusoesPeriodo } from "../../../js/dados/textos.js";

const d3 = window.d3;
const $ = (s, el = document) => el.querySelector(s);
const art = $("[data-laudo]");
let slug = art.dataset.estacao;
let dias = Number(new URLSearchParams(location.search).get("dias")) || 30;
const ESTACOES = await dados.estacoes();
if (!ESTACOES.some((e) => e.slug === slug)) slug = ESTACOES[0]?.slug;

teclas($("[data-teclas-estacao]"), ESTACOES.map((e) => ({ valor: e.slug, codigo: e.codigo, nome: e.nome })), slug, (v) => {
  slug = v; history.replaceState(null, "", `/laudo/${v}/?dias=${dias}`); montar();
});
teclas($("[data-teclas-periodo]"), [7, 14, 30].map((n) => ({ valor: n, codigo: "período", nome: `${n} dias` })), dias, (v) => {
  dias = v; history.replaceState(null, "", `/laudo/${slug}/?dias=${v}`); montar();
});

async function montar() {
  art.innerHTML = "";
  const parar = carregando(art, "compondo o laudo");
  await esperar(350);
  parar();

  const h = await dados.historico(slug);
  const est = h.estacao;
  const horas = h.horas.slice(-dias * 24);
  const inicio = horas[0].t;
  const diasSerie = d3.range(dias).map((d) => {
    const f = horas.slice(d * 24, d * 24 + 24);
    const vol = d3.sum(f, (x) => x.vol);
    const neg = d3.sum(f, (x) => x.vol * x.neg);
    const pos = f[0].pos !== undefined ? d3.sum(f, (x) => x.vol * x.pos) : (vol - neg) * 0.52;
    return { t: f[0].t, vol, neg, pos };
  });
  const abalos = h.abalos.filter((a) => a.inicio >= inicio);
  const placas = h.placas.map((p) => ({ ...p, volPeriodo: d3.sum(p.serie.slice(-dias)) })).sort((a, b) => b.volPeriodo - a.volPeriodo);
  const vol = d3.sum(diasSerie, (d) => d.vol);
  const negP = d3.sum(diasSerie, (d) => d.neg) / vol;
  const posP = d3.sum(diasSerie, (d) => d.pos) / (vol || 1);
  const conclusoes = conclusoesPeriodo({ estacao: est, dias: diasSerie, abalos, placas, composicao: null, negEsperado: h.negEsperado });
  const maior = abalos.slice().sort((a, b) => b.magnitude - a.magnitude)[0];

  const titulo = abalos.length
    ? `${est.nome} fecha ${dias} dias com ${pct(negP)} de menções negativas e <span class="caneta">${abalos.length} ${abalos.length === 1 ? "abalo" : "abalos"}</span>`
    : `${est.nome} atravessa ${dias} dias <span class="caneta">sem abalos</span> registrados`;

  art.innerHTML = `
    <header class="border-b-[3px] border-double border-tinta pb-3">
      <div class="flex flex-wrap items-end justify-between gap-3">
        <div class="flex items-end gap-3">
          <span class="font-display font-black cond-x text-[64px] leading-[0.78]">SISMO</span>
          <span class="font-display cond font-bold uppercase text-[26px] leading-none pb-1">Laudo técnico</span>
        </div>
        <div class="text-right font-mono text-rotulo uppercase">
          <div>Estação ${escapar(est.codigo)} · ${escapar(est.nome)} · ${escapar(est.setor)}</div>
          <div class="text-grafite">Período ${dataCurta(inicio)} a ${dataCurta(Date.now())} · ${dias} dias · emitido ${dataHora(Date.now())}</div>
        </div>
      </div>
    </header>

    <section class="grid grid-cols-12 gap-x-8 pt-6">
      <div class="col-span-12 lg:col-span-9">
        <h1 class="font-display cond font-bold text-manchete max-w-[24ch]">${titulo}</h1>
        <p class="mt-4 text-[17px] leading-relaxed max-w-[70ch]">
          <span class="font-semibold">${dataExtenso(Date.now()).replace(/^./, (c) => c.toUpperCase())}.</span>
          ${int(vol)} menções ${marca(est, "a")} foram registradas no período em Bluesky e YouTube,
          ${pct(posP)} positivas e ${pct(negP)} negativas, contra uma base histórica de ${pct(h.negEsperado)} de negativos.
          ${maior ? `O evento mais intenso foi um abalo de magnitude ${mag(maior.magnitude).replace(".", ",")} em ${diaMes(maior.inicio)}, com epicentro em '${escapar(maior.placaNome)}'.` : ""}
        </p>
      </div>
      <aside class="col-span-12 lg:col-span-3 lg:border-l border-tinta lg:pl-6 mt-6 lg:mt-0">
        <dl class="font-mono text-[12px]">
          ${[["menções", int(vol)], ["média/dia", int(vol / dias)], ["% negativos", pct(negP, 1)], ["abalos", abalos.length], ["maior M", maior ? mag(maior.magnitude).replace(".", ",") : "—"], ["placas ativas", placas.length]]
            .map(([k, v]) => `<div class="flex justify-between border-b border-linha py-1.5"><dt class="text-grafite">${k}</dt><dd class="num font-medium">${v}</dd></div>`).join("")}
        </dl>
      </aside>
    </section>

    <section class="pt-8 sem-quebra">
      <div class="flex flex-wrap items-baseline justify-between gap-2 border-b border-tinta pb-1">
        <h2 class="font-display cond font-bold uppercase text-[20px] leading-none">Sismograma diário</h2>
        <span class="rotulo">positivos para cima · negativos para baixo · ▲ abalo</span>
      </div>
      <div class="milimetrado border-b border-tinta" data-diario></div>
    </section>

    <section class="grid grid-cols-12 gap-x-8 gap-y-8 pt-8">
      <div class="col-span-12 md:col-span-7 sem-quebra">
        <h2 class="font-display cond font-bold uppercase text-[20px] leading-none border-b border-tinta pb-1">Placas do período</h2>
        <table class="w-full mt-1 text-[13px]">
          <thead><tr class="rotulo text-left"><th class="py-1.5 font-normal">placa</th><th class="py-1.5 font-normal text-right">menções</th><th class="py-1.5 font-normal text-right">sentimento</th><th class="py-1.5 font-normal text-right">vs. 7 d</th><th class="py-1.5 font-normal w-[30%] pl-3">evolução</th></tr></thead>
          <tbody>${placas.map((p, i) => `
            <tr class="border-t border-linha">
              <td class="py-2"><span class="font-display cond font-semibold text-[16px]">${escapar(p.nome)}</span><span class="block font-mono text-[10.5px] text-grafite">${escapar(p.rotulo)}</span></td>
              <td class="py-2 num text-right">${int(p.volPeriodo)}</td>
              <td class="py-2 num text-right ${p.sentimento < -0.2 ? "text-sinal" : p.sentimento > 0.2 ? "text-cobalto" : ""}">${p.sentimento >= 0 ? "+" : "−"}${dec(Math.abs(p.sentimento))}</td>
              <td class="py-2 num text-right">${sinalPct(p.crescimento)}</td>
              <td class="py-2 pl-3" data-mini="${i}"></td>
            </tr>`).join("")}</tbody>
        </table>
      </div>
      <div class="col-span-12 md:col-span-5 sem-quebra">
        <h2 class="font-display cond font-bold uppercase text-[20px] leading-none border-b border-tinta pb-1">Composição do período</h2>
        <div class="flex w-full h-[14px] border border-tinta mt-3">
          <div class="bg-cobalto" style="width:${posP * 100}%"></div><div class="bg-grafite/40" style="width:${(1 - posP - negP) * 100}%"></div><div class="bg-sinal" style="width:${negP * 100}%"></div>
        </div>
        <div class="grid grid-cols-3 mt-1.5 font-mono text-[12px] num"><span>pos ${pct(posP, 1)}</span><span class="text-center">neu ${pct(1 - posP - negP, 1)}</span><span class="text-right">neg ${pct(negP, 1)}</span></div>
        <h2 class="font-display cond font-bold uppercase text-[20px] leading-none border-b border-tinta pb-1 mt-8">Helicorder · últimos 7 dias</h2>
        <div class="milimetrado border-b border-tinta mt-2" data-heli></div>
      </div>
    </section>

    <section class="pt-8 sem-quebra">
      <h2 class="font-display cond font-bold uppercase text-[20px] leading-none border-b border-tinta pb-1">Abalos no período</h2>
      ${abalos.length ? `<table class="w-full text-[13px]">
        <thead><tr class="rotulo text-left"><th class="py-1.5 font-normal">código</th><th class="py-1.5 font-normal">início</th><th class="py-1.5 font-normal text-right">M</th><th class="py-1.5 font-normal pl-4">epicentro</th><th class="py-1.5 font-normal">gatilho</th><th class="py-1.5 font-normal text-right">réplicas</th><th class="py-1.5 font-normal text-right">status</th></tr></thead>
        <tbody>${abalos.map((a) => `<tr class="border-t border-linha">
          <td class="py-2 font-mono text-[11.5px]"><a class="underline underline-offset-2" href="/abalos/${encodeURIComponent(a.id)}/">${escapar(a.id)}</a></td>
          <td class="py-2 font-mono text-[12px]">${dataHora(a.inicio)}</td>
          <td class="py-2 text-right font-display cond-x font-black text-[22px] ${a.magnitude >= 6 ? "text-sinal" : ""}">${mag(a.magnitude).replace(".", ",")}</td>
          <td class="py-2 pl-4">${escapar(a.placaNome)}</td><td class="py-2 font-mono text-[12px]">${a.metrica}</td>
          <td class="py-2 text-right num">${a.replicas.length}</td><td class="py-2 text-right rotulo">${a.status}</td></tr>`).join("")}</tbody></table>`
        : '<p class="py-3 text-grafite">Nenhum abalo registrado no período.</p>'}
    </section>

    <section class="pt-8 sem-quebra">
      <h2 class="font-display cond font-bold uppercase text-[20px] leading-none border-b-2 border-tinta pb-1">Conclusões</h2>
      <ol class="mt-3 md:columns-2 gap-10 text-[15.5px] leading-[1.6]">
        ${conclusoes.map((c, i) => `<li class="mb-3 break-inside-avoid"><span class="num text-sinal font-semibold mr-1">${i + 1}.</span>${escapar(c)}</li>`).join("")}
      </ol>
      <footer class="mt-8 pt-3 border-t border-tinta flex flex-wrap justify-between gap-2 font-mono text-[10.5px] text-grafite">
        <span>Laudo gerado automaticamente pelo SISMO a partir de dados públicos. Autores anonimizados (SHA-256), conforme LGPD.</span>
        <span>Magnitude M = min(10; 2,6·ln(1+z)) · tópicos por TF-IDF + NMF · sentimento pysentimiento (pt)</span>
      </footer>
    </section>`;

  diario($("[data-diario]", art), diasSerie, abalos);
  helicorder($("[data-heli]", art), h.horas, { dias: 7, negEsperado: h.negEsperado, largura: 420, alturaLinha: 13 });
  art.querySelectorAll("[data-mini]").forEach((td) => mini(td, placas[Number(td.dataset.mini)].serie.slice(-dias)));
}

/** Barras divergentes diárias: positivos acima, negativos abaixo. */
function diario(el, serie, abalos) {
  const W = el.clientWidth || 1100, H = 230, m = { t: 18, b: 22, l: 4, r: 4 };
  const svg = d3.select(el).append("svg").attr("viewBox", `0 0 ${W} ${H}`).attr("width", "100%").attr("height", H).attr("class", "block text-tinta");
  const x = d3.scaleBand().domain(serie.map((d) => d.t)).range([m.l, W - m.r]).paddingInner(0.35);
  const maxv = d3.max(serie, (d) => Math.max(d.pos, d.neg));
  const meio = (H - m.b + m.t) / 2;
  const y = d3.scaleLinear().domain([0, maxv]).range([0, meio - m.t]);
  svg.append("g").selectAll("rect").data(serie).join("rect").attr("x", (d) => x(d.t)).attr("width", x.bandwidth())
    .attr("y", (d) => meio - y(d.pos)).attr("height", (d) => y(d.pos)).style("fill", "rgb(var(--cobalto))");
  svg.append("g").selectAll("rect").data(serie).join("rect").attr("x", (d) => x(d.t)).attr("width", x.bandwidth())
    .attr("y", meio).attr("height", (d) => y(d.neg)).style("fill", "rgb(var(--sinal))");
  svg.append("line").attr("x1", 0).attr("x2", W).attr("y1", meio + 0.5).attr("y2", meio + 0.5).style("stroke", "rgb(var(--tinta))");
  const passo = serie.length > 14 ? 5 : serie.length > 7 ? 2 : 1;
  svg.append("g").selectAll("text").data(serie.filter((_, i) => i % passo === 0)).join("text")
    .attr("x", (d) => x(d.t) + x.bandwidth() / 2).attr("y", H - 6).attr("text-anchor", "middle")
    .attr("font-size", 10).attr("class", "font-mono").style("fill", "rgb(var(--grafite))").text((d) => dataCurta(d.t));
  for (const a of abalos) {
    const dia = serie.find((d) => a.inicio >= d.t && a.inicio < d.t + DIA);
    if (!dia) continue;
    const px = x(dia.t) + x.bandwidth() / 2;
    svg.append("path").attr("d", `M${px - 5} ${m.t - 12} L${px + 5} ${m.t - 12} L${px} ${m.t - 3} Z`).style("fill", "rgb(var(--sinal))");
    const fimDaBorda = px > W - 50;
    svg.append("text").attr("x", fimDaBorda ? px - 7 : px + 7).attr("text-anchor", fimDaBorda ? "end" : "start").attr("y", m.t - 4).attr("font-size", 9.5).attr("class", "font-mono").style("fill", "rgb(var(--sinal))").text(`M${mag(a.magnitude).replace(".", ",")}`);
  }
}

function mini(el, serie) {
  const W = 140, H = 26;
  const x = d3.scaleLinear().domain([0, serie.length - 1]).range([1, W - 4]);
  const y = d3.scaleLinear().domain([0, d3.max(serie)]).range([H - 2, 2]);
  const svg = d3.select(el).append("svg").attr("viewBox", `0 0 ${W} ${H}`).attr("width", "100%").attr("height", H);
  svg.append("path").attr("d", d3.line().x((_, i) => x(i)).y(y).curve(d3.curveStepAfter)(serie)).attr("fill", "none").style("stroke", "rgb(var(--tinta))").attr("stroke-width", 1);
  svg.append("circle").attr("cx", x(serie.length - 1)).attr("cy", y(serie[serie.length - 1])).attr("r", 2.2).style("fill", "rgb(var(--sinal))");
}

montar();

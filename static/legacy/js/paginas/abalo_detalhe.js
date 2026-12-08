/** Boletim de um abalo: magnitude, curva com réplicas, epicentro, tópicos e laudo. */
import { carregando, esperar } from "../componentes/efeitos.js";
import { dados } from "../../../js/dados/fonte.js";
import { classeMagnitude, dataExtenso, dataHora, duracao, escapar, fonteCurta, hora, horaCurta, int, mag, pct } from "../../../js/dados/formato.js";
import { laudoAbalo } from "../../../js/dados/textos.js";

const d3 = window.d3;
const $ = (s, el = document) => el.querySelector(s);
const id = $("[data-abalo-id]").dataset.abaloId;
const alvo = $("[data-boletim]");

const parar = carregando(alvo, "lendo o registro do abalo");
await esperar(450);
parar();

const ab = await dados.abalo(id);
if (!ab) {
  alvo.innerHTML = `
    <div class="py-20 max-w-xl">
      <p class="rotulo">Registro não localizado</p>
      <h1 class="font-display cond font-bold text-manchete mt-2">Nenhum abalo com o código ${escapar(id)}</h1>
      <p class="mt-4 text-grafite">Abalos detectados ao vivo no modo simulado não ficam no arquivo. Consulte o <a class="underline" href="/abalos/">registro de abalos</a>.</p>
    </div>`;
} else {
  montar(ab);
}

function montar(ab) {
  const topicos = ab.topicos;
  const epic = ab.epicentro;
  // Dados reais: o mesmo laudo gravado pelo servidor (e enviado por e-mail).
  const laudo = ab.laudo ? ab.laudo.split(/\n{2,}/) : laudoAbalo(ab, topicos);
  const forte = ab.magnitude >= 6;

  alvo.innerHTML = `
    <section class="grid grid-cols-12 gap-x-8 gap-y-8 pt-8 pb-8 border-b border-tinta">
      <div class="col-span-12 md:col-span-5 lg:col-span-4 lg:border-r border-linha lg:pr-8">
        <p class="rotulo">Magnitude</p>
        <div class="font-display cond-x font-black text-magnitude num ${forte ? "text-sinal" : ""}">${mag(ab.magnitude).replace(".", ",")}</div>
        <p class="font-display cond font-semibold uppercase text-[22px] mt-3">${classeMagnitude(ab.magnitude)} · ${ab.status}</p>
        <dl class="mt-5 grid grid-cols-[8.5rem_1fr] text-[13px] border-t border-tinta">
          ${[
            ["Estação", escapar(ab.estacaoNome)],
            ["Início", dataHora(ab.inicio)],
            ["Fim", ab.fim ? dataHora(ab.fim) : "em curso"],
            ["Duração", ab.fim ? duracao(ab.fim - ab.inicio) : "—"],
            ["z-score de pico", String(ab.zpico).replace(".", ",")],
            ["Gatilho", ab.metrica],
            ["Negativos", `${pct(ab.negPico)} <span class="text-grafite">(base ${pct(ab.negMedia)})</span>`],
            ["Réplicas", String(ab.replicas.length)],
          ].map(([k, v]) => `<dt class="rotulo py-1.5 border-b border-linha">${k}</dt><dd class="py-1.5 border-b border-linha font-mono text-[12.5px]">${v}</dd>`).join("")}
        </dl>
      </div>
      <div class="col-span-12 md:col-span-7 lg:col-span-8">
        <p class="rotulo">${dataExtenso(ab.inicio)}</p>
        <h1 class="font-display cond font-bold text-manchete mt-2 max-w-[22ch]">Abalo atinge ${escapar(ab.estacaoNome)}: <span class="caneta">${escapar(ab.placaNome)}</span> no epicentro</h1>
        <div class="mt-6 flex flex-wrap items-baseline justify-between gap-2">
          <h2 class="font-display cond font-bold uppercase text-[20px] leading-none">Curva do abalo</h2>
          <span class="rotulo flex flex-wrap gap-x-4">
            <span><span class="inline-block w-3 h-[2px] bg-tinta align-middle mr-1"></span>menções / ${ab.curva.passoMin} min</span>
            <span><span class="inline-block w-3 h-[2px] bg-sinal align-middle mr-1"></span>% negativos</span>
            <span><span class="inline-block w-3 border-t border-dashed border-sinal align-middle mr-1"></span>limiar</span>
          </span>
        </div>
        <div class="registro mt-2 border border-tinta milimetrado">
          <span class="cruz c1"></span><span class="cruz c2"></span><span class="cruz c3"></span><span class="cruz c4"></span>
          <div data-curva></div>
        </div>
      </div>
    </section>

    <section class="grid grid-cols-12 gap-x-8 gap-y-10 pt-8">
      <div class="col-span-12 lg:col-span-8">
        <div class="flex items-baseline justify-between border-b-2 border-tinta pb-2">
          <h2 class="font-display cond font-bold uppercase text-[28px] leading-none">Epicentro</h2>
          <span class="rotulo">posts de origem · ordenados por impacto = engajamento × intensidade</span>
        </div>
        <ol>${epic.map((p, i) => `
          <li class="grid grid-cols-[2.2rem_1fr_7rem] gap-x-3 py-3 border-b border-linha">
            <span class="font-display cond-x font-black text-[30px] leading-none num ${i < 3 ? "text-sinal" : "text-grafite"}">${i + 1}</span>
            <div>
              <div class="rotulo flex flex-wrap gap-x-2"><span class="text-tinta">${fonteCurta(p.fonte)}</span><span class="num">${horaCurta(p.criado)}</span><span>autor ${p.autor.slice(0, 4)}</span>${p.video ? `<span class="normal-case">em “${escapar(p.video)}”</span>` : ""}</div>
              <p class="mt-1 text-[15px] leading-snug">${escapar(p.texto)}</p>
              <p class="mt-1 font-mono text-[11.5px] text-grafite">${int(p.likes)} curt. · ${int(p.reposts)} rep. · ${int(p.replies)} resp. · sentimento ${p.sentimento.score.toFixed(2).replace(".", ",")}</p>
            </div>
            <div class="text-right">
              <span class="rotulo">impacto</span>
              <div class="num text-[18px]">${p.impacto.toFixed(2).replace(".", ",")}</div>
              <div class="mt-1 h-[4px] bg-linha"><div class="h-full bg-sinal" style="width:${(p.impacto / epic[0].impacto) * 100}%"></div></div>
            </div>
          </li>`).join("")}</ol>
      </div>

      <aside class="col-span-12 lg:col-span-4 lg:border-l border-linha lg:pl-8">
        <div class="flex items-baseline justify-between border-b-2 border-tinta pb-2">
          <h2 class="font-display cond font-bold uppercase text-[28px] leading-none">Tópicos envolvidos</h2>
        </div>
        <ol>${topicos.map((t) => `
          <li class="py-2.5 border-b border-linha">
            <div class="flex justify-between items-baseline"><span class="font-display cond font-semibold text-[18px]">${escapar(t.nome)}</span><span class="num text-[13px]">${pct(t.share)}</span></div>
            <div class="font-mono text-[11px] text-grafite">${t.termos.map(escapar).join(" · ")}</div>
            <div class="mt-1.5 h-[5px] bg-linha"><div class="h-full ${t.nome === ab.placaNome ? "bg-sinal" : "bg-tinta"}" style="width:${t.share * 100}%"></div></div>
          </li>`).join("")}</ol>

        <h2 class="rotulo mt-8">Réplicas</h2>
        <ol class="mt-1 font-mono text-[12.5px]">${ab.replicas.length ? ab.replicas.map((r, i) => `
          <li class="flex justify-between py-1.5 border-b border-linha"><span>R${i + 1} · ${dataHora(r.t)}</span><span class="num">M ${mag(r.magnitude).replace(".", ",")}</span></li>`).join("") : '<li class="py-1.5 text-grafite">nenhuma réplica registrada</li>'}</ol>
      </aside>
    </section>

    <section class="pt-10 sem-quebra">
      <div class="registro border-2 border-tinta bg-papel2 px-6 md:px-12 py-8 max-w-4xl relative">
        <span class="cruz c1"></span><span class="cruz c2"></span><span class="cruz c3"></span><span class="cruz c4"></span>
        <div class="flex flex-wrap items-baseline justify-between gap-2 border-b border-tinta pb-2">
          <h2 class="font-display cond font-bold uppercase text-[28px] leading-none">Laudo técnico</h2>
          <span class="rotulo">gerado automaticamente a partir dos números · sem IA externa</span>
        </div>
        <div class="mt-5 space-y-4 text-[16.5px] leading-[1.6] max-w-[68ch]">${laudo.map((p) => `<p>${escapar(p)}</p>`).join("")}</div>
        <div class="mt-8 flex flex-wrap items-end justify-between gap-4">
          <div class="font-mono text-[11px] text-grafite">Emitido por SISMO-01 · ${dataHora(Date.now())}<br>Ref. ${escapar(ab.id)}</div>
          <div class="carimbo text-[22px] rotate-[-6deg] opacity-90">${ab.status === "encerrado" ? "Arquivado" : "Em observação"}</div>
        </div>
      </div>
    </section>`;

  curva(ab);
}

function curva(ab) {
  const { pontos, base, limite } = ab.curva;
  const el = $("[data-curva]");
  const W = el.clientWidth || 800, H = 300, m = { t: 22, r: 46, b: 28, l: 44 };
  const svg = d3.select(el).append("svg").attr("viewBox", `0 0 ${W} ${H}`).attr("width", "100%").attr("height", H).attr("class", "block text-tinta");
  // O eixo vai até o fim da última janela e sempre inclui o choque, o fim e as réplicas.
  const passoMs = (ab.curva.passoMin || 5) * 60000;
  const fimEixo = Math.max(pontos[pontos.length - 1].t + passoMs, ab.inicio + passoMs, ab.fim || 0, ...ab.replicas.map((r) => r.t + passoMs));
  const x = d3.scaleTime().domain([pontos[0].t, fimEixo]).range([m.l, W - m.r]);
  const y = d3.scaleLinear().domain([0, d3.max(pontos, (p) => p.vol) * 1.12]).range([H - m.b, m.t]).nice();
  const y2 = d3.scaleLinear().domain([0, 1]).range([H - m.b, m.t]);

  svg.append("g").attr("transform", `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(W < 500 ? 4 : 8).tickFormat((d) => horaCurta(d)).tickSizeOuter(0))
    .call((g) => g.selectAll("text").attr("class", "font-mono").attr("font-size", 10));
  svg.append("g").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5).tickSizeOuter(0))
    .call((g) => g.selectAll("text").attr("class", "font-mono").attr("font-size", 10));
  svg.append("g").attr("transform", `translate(${W - m.r},0)`).call(d3.axisRight(y2).ticks(4).tickFormat((d) => `${d * 100}%`).tickSizeOuter(0))
    .call((g) => { g.selectAll("text").attr("class", "font-mono").attr("font-size", 10).style("fill", "rgb(var(--sinal))"); g.selectAll("line,path").style("stroke", "rgb(var(--sinal))"); });

  // Base e limiar
  svg.append("line").attr("x1", m.l).attr("x2", W - m.r).attr("y1", y(base)).attr("y2", y(base)).style("stroke", "rgb(var(--grafite))");
  svg.append("text").attr("x", m.l + 4).attr("y", y(base) - 4).attr("font-size", 9.5).attr("class", "font-mono").style("fill", "rgb(var(--grafite))").text("linha de base 7 d");
  svg.append("line").attr("x1", m.l).attr("x2", W - m.r).attr("y1", y(limite)).attr("y2", y(limite)).style("stroke", "rgb(var(--sinal))").attr("stroke-dasharray", "4 3");
  svg.append("text").attr("x", m.l + 4).attr("y", y(limite) - 4).attr("font-size", 9.5).attr("class", "font-mono").style("fill", "rgb(var(--sinal))").text("limiar de alerta");

  // Volume (traço de agulha com área)
  // Ponto de fechamento: a última janela vira um degrau de largura inteira.
  const degraus = [...pontos, { ...pontos[pontos.length - 1], t: pontos[pontos.length - 1].t + passoMs }];
  svg.append("path").datum(degraus).attr("d", d3.area().x((p) => x(p.t)).y0(H - m.b).y1((p) => y(p.vol)).curve(d3.curveStepAfter)).style("fill", "rgb(var(--tinta) / 0.08)");
  svg.append("path").datum(degraus).attr("d", d3.line().x((p) => x(p.t)).y((p) => y(p.vol)).curve(d3.curveStepAfter)).attr("fill", "none").style("stroke", "rgb(var(--tinta))").attr("stroke-width", 1.4);
  // Taxa de negativos
  svg.append("path").datum(pontos).attr("d", d3.line().defined((p) => p.neg !== null && p.neg !== undefined).x((p) => x(p.t) + (x(p.t + passoMs) - x(p.t)) / 2).y((p) => y2(Math.max(0, Math.min(1, p.neg)))).curve(d3.curveLinear)).attr("fill", "none").style("stroke", "rgb(var(--sinal))").attr("stroke-width", 1.6);

  svg.append("g").selectAll("circle").data(pontos.filter((p) => p.neg !== null && p.neg !== undefined)).join("circle")
    .attr("cx", (p) => x(p.t) + (x(p.t + passoMs) - x(p.t)) / 2).attr("cy", (p) => y2(Math.max(0, Math.min(1, p.neg)))).attr("r", 2.4)
    .style("fill", "rgb(var(--sinal))");

  // Marcos: início, fim e réplicas
  const marco = (t, rotulo, cor) => {
    svg.append("line").attr("x1", x(t)).attr("x2", x(t)).attr("y1", m.t - 6).attr("y2", H - m.b).style("stroke", cor).attr("stroke-width", 1);
    svg.append("text").attr("x", x(t) + 4).attr("y", m.t - 9).attr("font-size", 10).attr("font-weight", 600).attr("class", "font-mono").style("fill", cor).text(rotulo);
  };
  marco(ab.inicio, `CHOQUE ${horaCurta(ab.inicio)}`, "rgb(var(--sinal))");
  if (ab.fim) marco(ab.fim, "FIM", "rgb(var(--tinta))");
  ab.replicas.forEach((r, i) => {
    const px = x(r.t);
    svg.append("path").attr("d", `M${px - 5} ${m.t + 4} L${px + 5} ${m.t + 4} L${px} ${m.t + 13} Z`).style("fill", "rgb(var(--sinal))");
    svg.append("text").attr("x", px).attr("y", m.t + 25).attr("text-anchor", "middle").attr("font-size", 10).attr("class", "font-mono").style("fill", "rgb(var(--sinal))").text(`R${i + 1}`);
  });
}

/**
 * Detalhe da crise (/abalos/<codigo>/): KPIs, evolução (volume e % negativos
 * com o mesmo eixo e mira sincronizada; arrastar filtra a origem da crise),
 * origem (epicentro), relatório, participação por rede, tópicos e picos
 * secundários. Dados: /api/abalos/<codigo>/ (mesmo endpoint do front anterior).
 */
import { dados } from "../../dados/fonte.js";
import { dataHora, duracao, escapar, int, pct } from "../../dados/formato.js";
import { kpiStrip } from "../componentes/kpis.js";
import { serieTemporal } from "../componentes/serie.js";
import { celulas, dataTable } from "../componentes/tabela.js";
import { $, engajamento, fmtIndice, plural } from "../tela.js";
import { iniciarShell } from "../shell.js";
import { barraFiltros } from "../componentes/filtros.js";
import { montarReplay, postsDaCrise } from "../componentes/replay.js";
import { assinar } from "../estado.js";
import { magnitudeDeZ } from "../../dados/sim.js";
import { traduzirRelatorio } from "../vocabulario.js";

iniciarShell();
barraFiltros($("[data-filtros]"), { mostrarMarca: false, mostrarPeriodo: false });
const codigo = $("[data-crise]").dataset.crise;
const ROTULO_STATUS = { ativo: "ativa", monitorando: "monitorando", encerrado: "encerrada" };
const ab = await dados.abalo(codigo);
$("[data-carregando]").hidden = true;

if (!ab) {
  $("[data-corpo]").hidden = false;
  $("[data-corpo]").innerHTML = `<section class="painel"><div class="painel-corpo">
    <p style="font-size:14px">Nenhuma crise com o código <span class="mono">${escapar(codigo)}</span>.</p>
    <p class="secundario" style="margin-top:6px">Ela pode ter sido removida. Veja a <a href="/abalos/">lista de crises</a>.</p></div></section>`;
} else {
  montar(ab);
}

function montar(ab) {
  $("[data-corpo]").hidden = false;
  document.title = `Crise ${ab.id} · ${ab.estacaoNome} · SISMO`;
  $("[data-titulo]").textContent = `Crise · ${ab.estacaoNome}`;
  $("[data-selo]").innerHTML = `<span class="selo" data-s="${ab.status}">${ROTULO_STATUS[ab.status] || ab.status}</span>`;
  const NOMES = { bluesky: "Bluesky", youtube: "YouTube" };
  const deteccao = ab.fonte && ab.fonte !== "combinado"
    ? ` · <span class="rede" data-rede="${ab.fonte}">detectada no ${NOMES[ab.fonte]}</span>`
    : ab.fonteDominante ? ` · rede dominante: ${NOMES[ab.fonteDominante]}` : "";
  $("[data-subtitulo]").innerHTML = `<span class="mono">${escapar(ab.id)}</span> · origem: ${escapar(ab.placaNome)}${deteccao}`;

  const fim = ab.fim || Date.now();
  kpiStrip($("[data-kpis]")).definir([
    { rotulo: "Índice máximo", valor: ab.magnitude, formato: fmtIndice, detalhe: `pico de ${String(ab.zpico).replace(".", ",")} desvios-padrão` },
    { rotulo: "Início", valor: dataHora(ab.inicio), texto: true, detalhe: ab.fim ? `fim ${dataHora(ab.fim)}` : "em curso" },
    { rotulo: "Duração", valor: duracao(fim - ab.inicio), texto: true, detalhe: ab.fim ? "encerrada" : "até agora" },
    { rotulo: "Gatilho", valor: ab.metrica === "volume" ? "Volume" : "Taxa de negativos", texto: true,
      detalhe: ab.metrica === "volume" ? `${int(ab.volPico)} menções ${ab.unidadeVol || ""} (média ${String(ab.volMedia).replace(".", ",")})` : `${pct(ab.negPico)} (média ${pct(ab.negMedia)})` },
    { rotulo: "Picos secundários", valor: ab.replicas.length, formato: int, detalhe: ab.replicas.length ? `maior: ${fmtIndice(Math.max(...ab.replicas.map((r) => r.magnitude)))}` : "nenhum até agora" },
  ]);

  // Evolução: mesmo eixo, mira sincronizada; o brush filtra a origem da crise.
  const pontos = ab.curva.pontos;
  const passo = (ab.curva.passoMin || 15) * 60e3;
  const dominio = [pontos[0]?.t ?? ab.inicio, Math.max((pontos.at(-1)?.t ?? fim) + passo, fim)];
  const faixas = [{ de: ab.inicio, ate: fim, rotulo: "" }, ...ab.replicas.map((r, i) => ({ de: r.t - passo / 2, ate: r.t + passo / 2, rotulo: `pico ${i + 2}` }))];
  let selecao = null;
  const aoSelecionar = (sel) => { selecao = sel; vol.selecionar(sel); neg.selecionar(sel); filtrarOrigem(); };
  const vol = serieTemporal($("[data-curva-vol]"), {
    altura: 200, tipo: "linhas", grupo: "crise", aoSelecionar, pontos: true, descricao: `Menções por ${ab.curva.passoMin} minutos durante a crise`,
    camadas: [{ chave: "vol", rotulo: `menções / ${ab.curva.passoMin} min`, cor: "var(--grafico-1)" }],
  });
  const neg = serieTemporal($("[data-curva-neg]"), {
    altura: 120, tipo: "linhas", grupo: "crise", aoSelecionar, dominioY: [0, 1], pontos: true, formatoY: (v) => pct(v), descricao: "Proporção de menções negativas",
    camadas: [{ chave: "neg", rotulo: "% negativas", cor: "var(--neg)" }],
  });
  vol.definir(pontos, { dominioX: dominio, faixas, limiar: { valor: ab.curva.limite, rotulo: "limite" } });
  neg.definir(pontos, { dominioX: dominio, faixas, limiar: { valor: ab.negMedia, rotulo: `média ${pct(ab.negMedia)}` } });
  $("[data-curva-ajuda]").textContent = `janelas de ${ab.curva.passoMin} min · arraste para filtrar a origem`;
  const pico = pontos.reduce((a, b) => (b.vol > a.vol ? b : a), pontos[0] || { vol: 0, t: ab.inicio });
  $("[data-narracao]").innerHTML = `O volume chegou a <b>${int(pico.vol)}</b> menções em ${ab.curva.passoMin} min às <b>${dataHora(pico.t)}</b>, ` +
    `contra uma linha de base de ${String(ab.curva.base.toFixed(1)).replace(".", ",")}. ` +
    (ab.replicas.length ? `Houve ${plural(ab.replicas.length, "pico secundário", "picos secundários")} depois do primeiro.` : "Sem picos secundários até agora.");

  // Origem da crise
  const origem = dataTable($("[data-origem]"), {
    rotulo: "Origem da crise", chaveLinha: (p) => p.id, ordenacao: { chave: "impacto", dir: -1 },
    aoClicar: (p) => p.url && window.open(p.url, "_blank", "noopener"), vazio: "Nenhum post de origem neste intervalo.",
    colunas: [
      { chave: "criado", rotulo: "Horário", largura: "92px", html: (p) => `<span class="num">${dataHora(p.criado)}</span>` },
      { chave: "fonte", rotulo: "Fonte", largura: "60px", html: (p) => celulas.rede(p.fonte) },
      { chave: "texto", rotulo: "Trecho", classe: "trecho", ordenavel: false, html: (p) => `<span title="${escapar(p.texto)}">${escapar(p.texto)}</span>` },
      { chave: "sent", rotulo: "Sentimento", rotuloCurto: "Sent.", largura: "100px", valor: (p) => p.sentimento.score, html: (p) => celulas.sentimento(p.sentimento) },
      { chave: "eng", rotulo: "Engaj.", dir: true, soLargo: true, largura: "68px", valor: engajamento, html: (p) => int(engajamento(p)) },
      { chave: "impacto", rotulo: "Impacto", dir: true, largura: "72px", html: (p) => p.impacto.toFixed(2).replace(".", ",") },
    ],
  });
  const filtrarOrigem = () => origem.definir(ab.epicentro.filter((p) => !selecao || (p.criado >= selecao[0] && p.criado <= selecao[1])));
  filtrarOrigem();

  $("[data-relatorio]").innerHTML = traduzirRelatorio(ab.laudo || "").split(/\n{2,}/).filter(Boolean).map((p) => `<p>${escapar(p)}</p>`).join("") || '<p class="secundario">Relatório ainda não gerado.</p>';

  // Participação por rede: campo `participacao` (passo 5); até lá, proporção entre os posts de origem.
  const part = ab.participacao || (() => { // crises anteriores ao passo 5: estimativa pelos posts de origem
    const n = ab.epicentro.length;
    if (!n) return null;
    const b = ab.epicentro.filter((p) => p.fonte === "bluesky").length / n;
    return { bluesky: b, youtube: 1 - b, _aprox: true };
  })();
  $("[data-redes]").innerHTML = !part ? '<p class="secundario">Sem posts de origem.</p>' : `
    <div class="barra-100" role="img" aria-label="Bluesky ${pct(part.bluesky)}, YouTube ${pct(part.youtube)}">
      <i style="width:${part.bluesky * 100}%;background:var(--grafico-1)"></i><i style="width:${part.youtube * 100}%;background:var(--grafico-3)"></i></div>
    <div class="legenda-linha"><span>● BSKY ${pct(part.bluesky)}</span><span>■ YT ${pct(part.youtube)}</span></div>
    ${part._aprox ? '<p class="terciario" style="font-size:11.5px;margin-top:6px">Calculado sobre os posts de origem.</p>' : ""}`;

  $("[data-topicos]").innerHTML = ab.topicos.length ? `<ul class="lista-simples">${ab.topicos.map((t) => `
    <li><span>${escapar(t.nome)}<span class="rotulo-topico" style="display:block;font-size:11px;color:var(--texto-2)">${escapar(t.termos.join(" · "))}</span></span>
      <span style="display:grid;gap:4px;justify-items:end;min-width:110px"><span class="num">${pct(t.share)}</span>
      <span class="barra-100" style="width:100px;height:4px"><i style="width:${t.share * 100}%;background:var(--grafico-1)"></i></span></span></li>`).join("")}</ul>`
    : '<p class="secundario">Nenhum tópico associado.</p>';

  $("[data-picos]").innerHTML = ab.replicas.length ? `<ul class="lista-simples">${ab.replicas.map((r, i) => `
    <li><span>Pico ${i + 2} · <span class="num">${dataHora(r.t)}</span></span><span class="num">índice ${fmtIndice(r.magnitude)}</span></li>`).join("")}</ul>`
    : '<p class="secundario">Nenhum pico secundário registrado.</p>';

  document.addEventListener("keydown", (ev) => { if (ev.key === "Escape" && selecao) aoSelecionar(null); });

  // Replay: menções do período da crise (API pública /api/posts/).
  (async () => {
    const [posts, estacoes] = await Promise.all([
      postsDaCrise(ab.estacao, ab.inicio - 30 * 60e3, Math.min(Date.now(), (ab.fim || Date.now()) + 10 * 60e3)),
      dados.estacoes(),
    ]);
    const est = estacoes.find((m) => m.slug === ab.estacao);
    const alvo = $("[data-replay]");
    if (!posts.length) { alvo.innerHTML = '<p class="secundario">Sem menções carregadas para reproduzir.</p>'; return; }
    const replay = montarReplay(alvo, ab, posts, { limite: magnitudeDeZ(est?.sensibilidade ?? 2.5) });
    assinar((e) => replay.definirLado(e.fonte === "lado"));
  })();
}

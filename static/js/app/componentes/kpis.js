/**
 * Faixa de KPIs: rótulo, número, variação vs. período anterior e sparkline,
 * separados por divisórias verticais. No modo Lado a lado, cada KPI mostra
 * Bluesky e YouTube e a diferença entre eles.
 *
 * item = { rotulo, valor, formato?(v), variacao?, serie?, texto?: true,
 *          redes?: { bluesky: {valor, serie}, youtube: {valor, serie} } }
 */
import { escapar } from "../../dados/formato.js";
import { sparkline } from "./sparkline.js";

const fmtPadrao = (v) => (v === null || v === undefined || Number.isNaN(v) ? "—" : String(v));

function variacaoTexto(v) {
  if (v === null || v === undefined || !Number.isFinite(v)) return '<span class="kpi-variacao" title="A coleta ainda não cobre o período anterior de mesma duração">sem base de comparação</span>';
  const p = Math.round(v * 100);
  const seta = p > 0 ? "▲" : p < 0 ? "▼" : "■";
  return `<span class="kpi-variacao" title="Variação em relação ao período anterior de mesma duração">${seta} ${p > 0 ? "+" : ""}${p}% vs. anterior</span>`;
}

export function kpiStrip(container) {
  container.classList.add("kpis");
  container.setAttribute("role", "list");
  return {
    definir(itens) {
      container.innerHTML = itens.map((it) => {
        const fmt = it.formato || fmtPadrao;
        if (it.redes) {
          const b = it.redes.bluesky, y = it.redes.youtube;
          const dif = Number.isFinite(b.valor) && Number.isFinite(y.valor) ? b.valor - y.valor : null;
          return `<div class="kpi" role="listitem">
            <span class="kpi-rotulo">${escapar(it.rotulo)}</span>
            <div class="kpi-par">
              <span class="rede" data-rede="bluesky">BSKY</span><span class="kpi-valor num">${escapar(fmt(b.valor))}</span>
              <span class="rede" data-rede="youtube">YT</span><span class="kpi-valor num">${escapar(fmt(y.valor))}</span>
            </div>
            <span class="kpi-variacao">diferença ${dif === null ? "—" : escapar(it.formatoDiferenca ? it.formatoDiferenca(dif) : `${dif > 0 ? "+" : dif < 0 ? "−" : ""}${fmt(Math.abs(dif))}`)}</span>
          </div>`;
        }
        return `<div class="kpi" role="listitem">
          <span class="kpi-rotulo">${escapar(it.rotulo)}</span>
          <div class="kpi-linha">
            <span class="kpi-valor ${it.texto ? "kpi-valor-texto" : "num"}">${escapar(fmt(it.valor))}</span>
            ${it.serie ? sparkline(it.serie, { largura: 64, altura: 22 }) : ""}
          </div>
          ${it.texto || it.detalhe ? `<span class="kpi-variacao">${escapar(it.detalhe || "")}</span>` : "variacao" in it ? variacaoTexto(it.variacao) : ""}
        </div>`;
      }).join("");
    },
  };
}

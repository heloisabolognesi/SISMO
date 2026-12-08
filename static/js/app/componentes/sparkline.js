/**
 * Sparkline em SVG puro (string): leve o bastante para dezenas por tabela.
 * Linha em texto secundário; o último ponto ganha marcador. Sem cor de destaque.
 */
export function sparkline(valores, { largura = 72, altura = 20, tracejada = false, area = true, rotulo = "" } = {}) {
  const v = (valores || []).map((x) => (Number.isFinite(x) ? x : 0));
  if (v.length < 2) return `<svg width="${largura}" height="${altura}" aria-hidden="true"></svg>`;
  const max = Math.max(...v), min = Math.min(0, ...v);
  const span = max - min || 1;
  const px = (i) => 1 + (i / (v.length - 1)) * (largura - 4);
  const py = (x) => altura - 2 - ((x - min) / span) * (altura - 4);
  const pts = v.map((x, i) => `${px(i).toFixed(1)},${py(x).toFixed(1)}`);
  const linha = `M${pts.join("L")}`;
  const fundo = area ? `<path d="${linha}L${px(v.length - 1).toFixed(1)},${altura - 1}L${px(0).toFixed(1)},${altura - 1}Z" fill="var(--grafico-grade)"/>` : "";
  const aria = rotulo ? `role="img" aria-label="${rotulo}"` : 'aria-hidden="true"';
  return `<svg class="spark" width="${largura}" height="${altura}" viewBox="0 0 ${largura} ${altura}" ${aria}>${fundo}` +
    `<path d="${linha}" fill="none" stroke="var(--texto-2)" stroke-width="1.2" ${tracejada ? 'stroke-dasharray="3 2"' : ""} stroke-linejoin="round"/>` +
    `<circle cx="${px(v.length - 1).toFixed(1)}" cy="${py(v[v.length - 1]).toFixed(1)}" r="1.8" fill="var(--texto)"/></svg>`;
}

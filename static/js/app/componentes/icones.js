/** Conjunto único de ícones: traço de 1,5 px, 16 × 16, sem preenchimento. */
const P = {
  visao: "M2 13.5h12M3.5 11V7M6.5 11V4M9.5 11V8M12.5 11V5.5",
  marcas: "M2.5 2.5h5.2l5.8 5.8-5.2 5.2-5.8-5.8zM5.2 5.2h.01",
  topicos: "M6 2.5 4.8 13.5M11.2 2.5 10 13.5M2.5 6h11M2 10h11",
  crises: "M8 2.2 14.2 13H1.8zM8 6.5v3M8 11.3v.01",
  comparativo: "M2.5 13.5V6M6.2 13.5V2.5M9.8 13.5V8M13.5 13.5V4.5",
  relatorios: "M4 1.8h5.5L12.5 5v9.2H4zM9.3 1.8V5h3.2M6 8.2h4.5M6 10.8h4.5",
  recolher: "M10 3.5 5.5 8l4.5 4.5",
  expandir: "M6 3.5 10.5 8 6 12.5",
  sol: "M8 5.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6zM8 1.5v1.3M8 13.2v1.3M1.5 8h1.3M13.2 8h1.3M3.4 3.4l.9.9M11.7 11.7l.9.9M3.4 12.6l.9-.9M11.7 4.3l.9-.9",
  lua: "M13 9.6A5.5 5.5 0 0 1 6.4 3a5.5 5.5 0 1 0 6.6 6.6z",
  busca: "M7 2.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9zM10.3 10.3l3.2 3.2",
  fechar: "M4 4l8 8M12 4l-8 8",
  filtro: "M2 3.5h12L9.5 8.8v4.2l-3-1.5V8.8z",
  calendario: "M2.5 3.5h11v10h-11zM2.5 6.5h11M5.5 2v3M10.5 2v3",
  tela: "M2 4h3M2 4v3M14 4h-3M14 4v3M2 12h3M2 12V9M14 12h-3M14 12V9",
  download: "M8 2.5v8M4.8 7.5 8 10.7l3.2-3.2M2.5 13.5h11",
  sismo: "M1.5 8.5h2.3l1.4-4 2.2 8 1.8-6 1.2 2.5h4.1",
};

export function icone(nome, { tamanho = 16, rotulo = null } = {}) {
  const aria = rotulo ? `role="img" aria-label="${rotulo}"` : 'aria-hidden="true"';
  return `<svg width="${tamanho}" height="${tamanho}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" ${aria}><path d="${P[nome] || ""}"/></svg>`;
}

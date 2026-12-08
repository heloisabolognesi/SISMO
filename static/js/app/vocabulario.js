/**
 * Vocabulário da interface. Os modelos e a API mantêm os nomes técnicos
 * (estação, abalo, epicentro, réplica, laudo); a interface exibe termos diretos.
 * O relatório vem pronto do back-end (alerts/laudo.py) e é traduzido aqui.
 */
const TROCAS = [
  [/\bAbalo de magnitude\b/g, "Crise com índice"],
  [/\babalo de magnitude\b/g, "crise com índice"],
  [/\bna estação\b/g, "na marca"],
  [/\bda estação\b/g, "da marca"],
  [/\bestação\b/g, "marca"],
  [/\bréplicas registradas\b/g, "picos secundários registrados"],
  [/\b(\d+) réplicas\b/g, "$1 picos secundários"],
  [/\b1 réplica\b/g, "1 pico secundário"],
  [/\bréplicas\b/g, "picos secundários"],
  [/\bréplica\b/g, "pico secundário"],
  [/\bO epicentro reúne\b/g, "A origem da crise reúne"],
  [/\bepicentro\b/g, "origem da crise"],
  [/\bAbalos?\b/g, (m) => (m.endsWith("s") ? "Crises" : "Crise")],
  [/\babalos?\b/g, (m) => (m.endsWith("s") ? "crises" : "crise")],
  [/\(microtremor\)/g, "(muito baixo)"],
  [/\(leve\)/g, "(baixo)"],
  [/\(moderado\)/g, "(moderado)"],
  [/\(forte\)/g, "(alto)"],
  [/\(severo\)/g, "(crítico)"],
  [/\bStatus: ativo\b/g, "Status: ativa"],
  [/\bStatus: encerrado\b/g, "Status: encerrada"],
];

// Concordância depois da troca (crise é feminino; pico secundário é masculino).
const CONCORDANCIA = [
  [/(Crise com índice [^.]*?) registrado\b/g, "$1 registrada"],
  [/\bCrise detectado\b/g, "Crise detectada"],
  [/picos? secundários?, a maior de magnitude/g, (m) => m.replace("a maior de magnitude", "o maior com índice")],
  [/\bde magnitude\b/g, "com índice"],
];

export function traduzirRelatorio(texto) {
  return [...TROCAS, ...CONCORDANCIA].reduce((s, [de, para]) => s.replace(de, para), texto || "");
}

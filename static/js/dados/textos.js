/**
 * Textos automáticos (manchete, laudo, conclusões) gerados por templates a
 * partir dos números. Sem IA externa: as mesmas regras serão portadas para o
 * back-end (analysis/laudo.py) na etapa 6.
 */
import { classeMagnitude, dec, diaMes, duracao, horaCurta, int, mag, marca, pct, periodoDoDia, sinalPct } from "./formato.js";

const capitalizar = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Manchete da Sala. Retorna HTML com a palavra-chave marcada à caneta.
 * @param {{estacao, placaDominante, composicao, abalo, negEsperado}} d
 */
export function manchete({ estacao, placaDominante, composicao, abalo, negEsperado }) {
  const quando = periodoDoDia();
  const t = placaDominante?.nome || "assuntos variados";
  const em = (s) => `<span class="caneta">${s}</span>`;

  if (abalo && abalo.status !== "encerrado") {
    return `Abalo de magnitude ${mag(abalo.magnitude).replace(".", ",")} atinge ${estacao.nome}: ${em(abalo.placaNome)} no epicentro`;
  }
  if (!composicao) return `${capitalizar(marca(estacao))} em registro contínuo ${quando}`;
  if (composicao.neg > negEsperado + 0.06) {
    return `Reclamações sobre ${em(t)} dominam a conversa ${marca(estacao, "sobre")} ${quando}`;
  }
  if (placaDominante && placaDominante.sentimento > 0.25) {
    return `Elogios a ${em(t)} puxam a conversa ${marca(estacao, "sobre")} ${quando}`;
  }
  if (placaDominante && placaDominante.crescimento > 0.5) {
    return `${capitalizar(t)} ${em("ganha força")} nas menções ${marca(estacao, "a")} ${quando}`;
  }
  return `${capitalizar(marca(estacao))} em ritmo normal; ${em(t)} lidera as menções ${quando}`;
}

/** Laudo técnico de um abalo (texto corrido, 2–3 parágrafos). */
export function laudoAbalo(ab, topicos = []) {
  const m = mag(ab.magnitude).replace(".", ",");
  const quando = `${diaMes(ab.inicio)}, às ${horaCurta(ab.inicio).replace(":", "h")}`;
  const p1 = `Abalo de magnitude ${m} (${classeMagnitude(ab.magnitude)}) registrado em ${quando} na estação ${ab.estacaoNome}. ` +
    (ab.metrica === "taxa de negativos"
      ? `A taxa de menções negativas atingiu ${pct(ab.negPico)} (média: ${pct(ab.negMedia)}), puxada `
      : `O volume de menções chegou a ${int(ab.volPico || 0)} ${ab.unidadeVol || "por hora"} (média: ${dec(ab.volMedia || 0)}), puxado `) +
    `pelo tópico '${ab.placaTermos.join(" · ")}'. O pico correspondeu a ${dec(ab.zpico)} desvios-padrão acima da linha de base de 7 dias.`;

  const dur = ab.fim ? duracao(ab.fim - ab.inicio) : null;
  const reps = ab.replicas?.length || 0;
  const p2 = (dur ? `O evento durou ${dur}` : "O evento segue em observação") +
    (reps ? ` e foi seguido de ${reps} ${reps === 1 ? "réplica" : "réplicas"}, a maior de magnitude ${mag(Math.max(...ab.replicas.map((r) => r.magnitude))).replace(".", ",")}.` : ", sem réplicas registradas até o momento.");

  const outros = topicos.filter((t) => t.nome !== ab.placaNome).slice(0, 2);
  const p3 = outros.length
    ? `Além do tópico principal, ${outros.map((t) => `'${t.nome}' (${pct(t.share)})`).join(" e ")} contribuíram para a vibração. ` +
      `Status atual: ${ab.status}.`
    : `Status atual: ${ab.status}.`;
  return [p1, p2, p3];
}

/** Conclusões do laudo de período de uma estação. */
export function conclusoesPeriodo({ estacao, dias, abalos, placas, composicao, negEsperado }) {
  const n = dias.length;
  const vol = dias.reduce((s, d) => s + d.vol, 0);
  const metade = Math.floor(n / 2);
  const v1 = dias.slice(0, metade).reduce((s, d) => s + d.vol, 0) / Math.max(1, metade);
  const v2 = dias.slice(metade).reduce((s, d) => s + d.vol, 0) / Math.max(1, n - metade);
  const variacao = v2 / v1 - 1;
  const negPeriodo = dias.reduce((s, d) => s + d.neg, 0) / vol;
  const maior = abalos.slice().sort((a, b) => b.magnitude - a.magnitude)[0];
  const sobe = placas.slice().sort((a, b) => b.crescimento - a.crescimento)[0];
  const pior = placas.slice().sort((a, b) => a.sentimento - b.sentimento)[0];

  const linhas = [
    `No período de ${n} dias, a estação ${estacao.nome} registrou ${int(vol)} menções, ` +
      `com ${variacao >= 0 ? "alta" : "queda"} de ${sinalPct(variacao).replace(/^[+−]/, "")} no volume médio diário da segunda metade em relação à primeira.`,
    `A taxa de menções negativas foi de ${pct(negPeriodo)}, ${negPeriodo > negEsperado + 0.03 ? "acima" : negPeriodo < negEsperado - 0.03 ? "abaixo" : "em linha com"} a linha de base da estação (${pct(negEsperado)}).`,
    abalos.length
      ? `Foram registrados ${abalos.length} ${abalos.length === 1 ? "abalo" : "abalos"}; o maior, de magnitude ${mag(maior.magnitude).replace(".", ",")} em ${diaMes(maior.inicio)}, teve epicentro em '${maior.placaNome}'.`
      : "Nenhum abalo foi registrado no período.",
    `A placa que mais cresceu foi '${sobe.nome}' (${sinalPct(sobe.crescimento)} sobre a média de 7 dias); a de pior sentimento médio foi '${pior.nome}' (${dec(pior.sentimento)}).`,
  ];
  return linhas;
}

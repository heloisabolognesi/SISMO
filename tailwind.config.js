/**
 * Design tokens do SISMO — "instrumento de laboratório".
 *
 * Referência: papel de registrador (chart recorder) com grade verde impressa,
 * caneta vermelha e azul, placas de identificação de equipamento e manchete
 * de tabloide em grotesca condensada.
 *
 * As cores são variáveis CSS (canais RGB) em static/legacy/src/sismo.css; o
 * Turno da Noite redefine as variáveis em `html[data-turno="noite"]`.
 */
const token = (name) => `rgb(var(--${name}) / <alpha-value>)`;

module.exports = {
  // Só o front legado usa Tailwind; o novo front tem CSS próprio (static/css/app/).
  content: ["./templates/legacy/**/*.html", "./static/legacy/js/**/*.js"],
  theme: {
    borderRadius: { none: "0", DEFAULT: "1px", sm: "2px" },
    boxShadow: { none: "none" },
    extend: {
      colors: {
        papel: token("papel"),
        papel2: token("papel2"),
        tinta: token("tinta"),
        grafite: token("grafite"),
        linha: token("linha"),
        grade: token("grade"),
        "grade-forte": token("grade-forte"),
        sinal: token("sinal"),
        cobalto: token("cobalto"),
      },
      fontFamily: {
        display: ['"Archivo"', "Arial Narrow", "sans-serif"],
        sans: ['"Archivo"', "system-ui", "sans-serif"],
        mono: ['"IBM Plex Mono"', "ui-monospace", "monospace"],
      },
      fontSize: {
        rotulo: ["10.5px", { lineHeight: "1.25", letterSpacing: "0.06em" }],
        magnitude: ["clamp(7.5rem, 15vw, 13rem)", { lineHeight: "0.8", letterSpacing: "-0.03em" }],
        manchete: ["clamp(2.1rem, 4.4vw, 4.4rem)", { lineHeight: "0.94", letterSpacing: "-0.01em" }],
      },
      keyframes: {
        tremor: {
          "0%,100%": { transform: "translate(0,0)" },
          "20%": { transform: "translate(-2px,1px)" },
          "40%": { transform: "translate(2px,-1px)" },
          "60%": { transform: "translate(-1px,2px)" },
          "80%": { transform: "translate(1px,-2px)" },
        },
        carimbo: {
          "0%": { opacity: "0", transform: "rotate(-11deg) scale(1.7)" },
          "55%": { opacity: "1", transform: "rotate(-7deg) scale(0.95)" },
          "100%": { opacity: "1", transform: "rotate(-7deg) scale(1)" },
        },
        piscar: { "0%,49%": { opacity: "1" }, "50%,100%": { opacity: "0.25" } },
      },
      animation: {
        tremor: "tremor 300ms linear 1",
        carimbo: "carimbo 440ms cubic-bezier(.2,.9,.3,1.25) forwards",
        piscar: "piscar 1.2s steps(1) infinite",
      },
    },
  },
  plugins: [],
};

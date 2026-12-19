/* Tezcatl · Alfred en viñetas de cómic.
   Ilustración ORIGINAL hecha para Tezcatl (no es arte de DC ni de ningún cómic): un mayordomo de cabello
   gris peinado hacia atrás, bigote fino, frac y corbatín, con fondo de semitono. Cada gesto cambia las
   cejas, la mano y el signo del globo. */
(function () {
  var SIGNO = {
    saluda: '<path d="M150 40 q8 -14 16 0 q8 14 16 0" fill="none" stroke="#1b1b1b" stroke-width="4" stroke-linecap="round"/>',
    recuerda: '<circle cx="166" cy="40" r="15" fill="#fff" stroke="#1b1b1b" stroke-width="4"/><path d="M166 31 v10 l7 5" stroke="#1b1b1b" stroke-width="4" fill="none" stroke-linecap="round"/>',
    pregunta: '<text x="155" y="56" font-family="Bangers, Impact, sans-serif" font-size="42" fill="#1b1b1b">?</text>',
    celebra: '<path d="M166 22 l5 12 13 1 -10 8 3 13 -11 -7 -11 7 3 -13 -10 -8 13 -1z" fill="#ffd54a" stroke="#1b1b1b" stroke-width="3"/>',
    advierte: '<text x="158" y="58" font-family="Bangers, Impact, sans-serif" font-size="46" fill="#d7263d" stroke="#1b1b1b" stroke-width="1.5">!</text>'
  };
  var CEJAS = {
    saluda: 'M70 92 q12 -8 24 -2 M112 90 q12 -6 24 2',
    recuerda: 'M70 90 q12 -4 24 0 M112 90 q12 -4 24 0',
    pregunta: 'M70 86 q12 -10 24 -4 M112 92 q12 -2 24 2',
    celebra: 'M70 88 q12 -10 24 -4 M112 84 q12 -6 24 4',
    advierte: 'M70 84 q12 6 24 8 M112 92 q12 -2 24 -8'
  };
  var BOCA = {
    saluda: 'M92 134 q11 8 22 0',
    recuerda: 'M93 134 q10 4 20 0',
    pregunta: 'M95 135 q8 -2 16 0',
    celebra: 'M90 132 q13 12 26 0',
    advierte: 'M94 136 q9 -4 18 0'
  };
  // Mano: saluda/celebra levantada; pregunta en la barbilla; recuerda con el dedo índice; advierte con la palma.
  var MANO = {
    saluda: '<path d="M178 200 q14 -40 4 -70" stroke="#1b1b1b" stroke-width="22" stroke-linecap="round" fill="none"/><path d="M178 200 q14 -40 4 -70" stroke="#26262e" stroke-width="16" stroke-linecap="round" fill="none"/><ellipse cx="182" cy="124" rx="13" ry="16" fill="#f3d2b5" stroke="#1b1b1b" stroke-width="3"/>',
    celebra: '<path d="M178 200 q18 -44 10 -80" stroke="#1b1b1b" stroke-width="22" stroke-linecap="round" fill="none"/><path d="M178 200 q18 -44 10 -80" stroke="#26262e" stroke-width="16" stroke-linecap="round" fill="none"/><circle cx="188" cy="114" r="13" fill="#f3d2b5" stroke="#1b1b1b" stroke-width="3"/>',
    pregunta: '<path d="M170 220 q-10 -40 -46 -66" stroke="#1b1b1b" stroke-width="22" stroke-linecap="round" fill="none"/><path d="M170 220 q-10 -40 -46 -66" stroke="#26262e" stroke-width="16" stroke-linecap="round" fill="none"/><ellipse cx="118" cy="150" rx="13" ry="11" fill="#f3d2b5" stroke="#1b1b1b" stroke-width="3"/>',
    recuerda: '<path d="M176 210 q16 -30 12 -62" stroke="#1b1b1b" stroke-width="22" stroke-linecap="round" fill="none"/><path d="M176 210 q16 -30 12 -62" stroke="#26262e" stroke-width="16" stroke-linecap="round" fill="none"/><circle cx="188" cy="142" r="11" fill="#f3d2b5" stroke="#1b1b1b" stroke-width="3"/><rect x="184" y="112" width="8" height="24" rx="4" fill="#f3d2b5" stroke="#1b1b1b" stroke-width="3"/>',
    advierte: '<path d="M176 210 q20 -26 18 -56" stroke="#1b1b1b" stroke-width="22" stroke-linecap="round" fill="none"/><path d="M176 210 q20 -26 18 -56" stroke="#26262e" stroke-width="16" stroke-linecap="round" fill="none"/><rect x="180" y="128" width="28" height="30" rx="9" fill="#f3d2b5" stroke="#1b1b1b" stroke-width="3"/>'
  };

  function retrato(gesto) {
    gesto = SIGNO[gesto] ? gesto : 'saluda';
    return (
      '<svg class="alfred-retrato" viewBox="0 0 220 240" role="img" aria-label="Alfred">' +
      '<defs><pattern id="semitono" width="10" height="10" patternUnits="userSpaceOnUse"><circle cx="5" cy="5" r="2.2" fill="#e0a43a"/></pattern></defs>' +
      '<rect x="0" y="0" width="220" height="240" fill="#f6c453"/><rect x="0" y="0" width="220" height="240" fill="url(#semitono)" opacity=".55"/>' +
      '<path d="M0 240 L60 0 M220 60 L40 240 M220 170 L130 240" stroke="#fff3c9" stroke-width="10" opacity=".35"/>' +
      // hombros y frac
      '<path d="M22 240 q8 -64 84 -72 q76 8 86 72z" fill="#26262e" stroke="#1b1b1b" stroke-width="4"/>' +
      '<path d="M86 170 l18 70 l18 -70z" fill="#fbfbf7" stroke="#1b1b1b" stroke-width="3"/>' +
      '<path d="M90 172 l14 22 l14 -22" fill="none" stroke="#1b1b1b" stroke-width="3"/>' +
      '<path d="M92 178 l-14 -8 v16z M116 178 l14 -8 v16z" fill="#1b1b1b"/><circle cx="104" cy="178" r="4" fill="#1b1b1b"/>' +
      '<circle cx="104" cy="208" r="3" fill="#1b1b1b"/><circle cx="104" cy="224" r="3" fill="#1b1b1b"/>' +
      // cuello y cabeza
      '<rect x="90" y="146" width="28" height="24" fill="#e8bf9c" stroke="#1b1b1b" stroke-width="3"/>' +
      '<path d="M60 96 q-2 -58 46 -60 q48 2 46 60 q0 46 -46 58 q-46 -12 -46 -58z" fill="#f3d2b5" stroke="#1b1b1b" stroke-width="4"/>' +
      '<ellipse cx="58" cy="104" rx="8" ry="13" fill="#f3d2b5" stroke="#1b1b1b" stroke-width="3"/><ellipse cx="152" cy="104" rx="8" ry="13" fill="#f3d2b5" stroke="#1b1b1b" stroke-width="3"/>' +
      // cabello gris peinado hacia atrás, con entradas
      '<path d="M58 92 q-6 -52 48 -58 q52 4 48 58 q-6 -28 -22 -34 q-10 10 -26 6 q-18 -8 -30 2 q-14 6 -18 26z" fill="#b9bcc4" stroke="#1b1b1b" stroke-width="4"/>' +
      '<path d="M80 52 q22 -10 50 0 M76 62 q26 -10 56 2" fill="none" stroke="#8d9099" stroke-width="3"/>' +
      // cejas, ojos, nariz, bigote, boca
      '<path d="' + CEJAS[gesto] + '" stroke="#5f626b" stroke-width="5" fill="none" stroke-linecap="round"/>' +
      '<ellipse cx="82" cy="102" rx="5" ry="6" fill="#1b1b1b"/><ellipse cx="124" cy="102" rx="5" ry="6" fill="#1b1b1b"/>' +
      '<path d="M74 112 q8 4 16 0 M116 112 q8 4 16 0" stroke="#c99a7a" stroke-width="2" fill="none"/>' +
      '<path d="M103 104 q-8 18 -4 20 q6 3 12 0" fill="none" stroke="#1b1b1b" stroke-width="3" stroke-linecap="round"/>' +
      '<path d="M84 128 q10 -8 19 -2 q9 -6 19 2 q-9 2 -19 -1 q-10 3 -19 1z" fill="#9a9da6" stroke="#1b1b1b" stroke-width="2.5"/>' +
      '<path d="' + BOCA[gesto] + '" stroke="#1b1b1b" stroke-width="3" fill="none" stroke-linecap="round"/>' +
      MANO[gesto] +
      SIGNO[gesto] +
      '<rect x="2" y="2" width="216" height="236" fill="none" stroke="#1b1b1b" stroke-width="5"/>' +
      '</svg>'
    );
  }
  window.TezcatlAlfred = { retrato: retrato, gestos: Object.keys(SIGNO) };
})();

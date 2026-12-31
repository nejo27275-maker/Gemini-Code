/* desenhos-nucleo.js (v0.112.0) — os desenhos (ícones de linha) das funções, num lugar só. Cada um é o traço de um quadro
 * de 24 x 24, com as pontas redondas: nada baixado, e a cor é a do texto em volta. Feitos aqui, para este site.
 * Puro: `traco(nome)` só devolve o traço. Quem tem DOM pede o elemento pronto com `svg(nome, document)` (montado com
 * createElementNS, nunca com innerHTML). Roda no navegador (window.DesenhosNucleo) e no Node (require). */
(function (raiz, fabrica) {
  const api = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else raiz.DesenhosNucleo = api;
})(globalThis, function () {
  'use strict';

  // um círculo e um retângulo de cantos redondos, escritos como traço (para cada desenho ser um traço só)
  const c = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
  const q = (x, y, l, a, r) => `M${x + r} ${y}h${l - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${a - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${-(l - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${-r}v${-(a - 2 * r)}a${r} ${r} 0 0 1 ${r} ${-r}z`;

  const NUVEM = 'M7.2 14.5h9.6a3.8 3.8 0 0 0 .6-7.55 5.4 5.4 0 0 0-10.4-.3A3.95 3.95 0 0 0 7.2 14.5z'; // a nuvem com lugar embaixo (a chuva, a neve, a trovoada)

  const DESENHOS = Object.freeze(Object.assign(Object.create(null), {
    // conversar
    conversa: 'M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7a2.5 2.5 0 0 1-2.5 2.5H11l-4.5 4V16A2.5 2.5 0 0 1 4 13.5zM8.5 8.5h7M8.5 11.7h4.5',
    esfera: `${c(12, 12, 3.2)}M6.3 6.3a8 8 0 0 0 0 11.4M17.7 6.3a8 8 0 0 1 0 11.4M3.5 3.5a12 12 0 0 0 0 17M20.5 3.5a12 12 0 0 1 0 17`,
    lupa: `${c(10.5, 10.5, 6.5)}M15.3 15.3 20.5 20.5M4.2 10.5h12.6M10.5 4c-2.5 3.6-2.5 9.4 0 13M10.5 4c2.5 3.6 2.5 9.4 0 13`,
    aovivo: `${q(8.5, 2.8, 6, 11, 3)}M5 11a6.5 6.5 0 0 0 13 0M11.5 17.5V21M8 21h7M20 5.2a7 7 0 0 1 0 5.6`,
    medicina: 'M12 20.3C6.4 16.4 3.4 13 3.4 9.2A4.7 4.7 0 0 1 12 6.6a4.7 4.7 0 0 1 8.6 2.6c0 3.8-3 7.2-8.6 11.1zM6.3 11.6h3l1.5-3 2.4 5 1.4-2h3',
    escudo: 'M12 3.2l7 2.6v5.4c0 4.6-3 7.9-7 9.6-4-1.7-7-5-7-9.6V5.8zM9 12l2.2 2.2L15.2 10',
    ciencia: 'M9.5 3.5h5M10.5 3.5v5.8L5.4 18a1.8 1.8 0 0 0 1.6 2.7h10a1.8 1.8 0 0 0 1.6-2.7l-5.1-8.7V3.5M8 14.6h8',
    guardadas: 'M4.6 9A8 8 0 1 1 4 12M4 5v4h4M12 7.8V12l3 2',
    bichinho: 'M12 4.5c-4.1 0-7 3.1-7 7.2 0 3.9 2.9 7.3 7 7.3s7-3.4 7-7.3c0-4.1-2.9-7.2-7-7.2zM11 4.6 10 2.5M13 4.6l1.4-1.8M9.2 10v1M14.8 10v1M10.7 13.4h2.6L12 15z',
    aliados: `${c(9, 8.5, 3.5)}M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M15.5 5.4a3.5 3.5 0 0 1 0 6.2M17.5 14.6c2.1.8 3.5 2.9 3.5 5.4`,
    // criar
    imagem: `${q(3.5, 4.5, 17, 15, 3)}${c(9, 10, 1.6)}M4.5 17l4.6-4.2 3.4 3 3-2.8 4 3.6`,
    foto: `M5.2 6.5h2.3L9 4.5h6l1.5 2h2.3A2.2 2.2 0 0 1 21 8.7v8.6a2.2 2.2 0 0 1-2.2 2.2H5.2A2.2 2.2 0 0 1 3 17.3V8.7a2.2 2.2 0 0 1 2.2-2.2z${c(12, 13, 3.6)}`,
    editarfoto: 'M20.5 11V7.5a3 3 0 0 0-3-3h-11a3 3 0 0 0-3 3v9a3 3 0 0 0 3 3H11M4.5 16.6l4-3.6 2.6 2.3M13.8 20.6l.5-2.7 4.7-4.7 2.2 2.2-4.7 4.7z',
    ajustes: `M4 7h8M17 7h3M4 12h3M12 12h8M4 17h9M18 17h2${c(14.5, 7, 2)}${c(9.5, 12, 2)}${c(15.5, 17, 2)}`,
    holograma: 'M12 3.5 21 19H3zM12 3.5V13M3 19l9-6 9 6',
    quadro: 'M6 3v18M18 3v18M3 6h18M3 18h18',
    formas: `${q(3.5, 10.5, 9.5, 9.5, 2)}${c(15.5, 8.5, 5)}`,
    texto: 'M5 7V4.5h14V7M12 4.5v15M9 19.5h6',
    caneta: `M12 19l7-7 3 3-7 7-3-3zM18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5zM2 2l7.6 7.6${c(11, 11, 2)}`,
    lapis: 'M4 20l1-4.2L16.2 4.6a1.9 1.9 0 0 1 2.7 0l.5.5a1.9 1.9 0 0 1 0 2.7L8.2 19zM14.3 6.5l3.2 3.2',
    pincel: 'M20.5 3.5c-3.6.8-8.4 5-10.6 8.6l2 2c3.6-2.2 7.8-7 8.6-10.6zM9.4 13a3.4 3.4 0 0 0-3.3 3.3c0 1.7-1 2.6-2.6 3 1.6 1.3 7.6 1.7 8-3.6',
    marcador: 'M9.5 14.5 16.8 4.7a1.6 1.6 0 0 1 2.3-.3l1.4 1.1a1.6 1.6 0 0 1 .2 2.3L13 17.3zM9.5 14.5 7.7 17l2.9 2.3L13 17.3M3.5 21h7',
    borracha: 'M8.5 19.5 3.8 14.8a1.8 1.8 0 0 1 0-2.6l8.4-8.4a1.8 1.8 0 0 1 2.6 0l5 5a1.8 1.8 0 0 1 0 2.6l-8.1 8.1zM8 8l8 8M8.5 19.5H20',
    porimagem: `${q(3.5, 3.5, 17, 17, 3)}M12 8v8M8 12h8`,
    musica: `M9 18V5l11-2v13${c(6, 18, 3)}${c(17, 16, 3)}`,
    onda: 'M3 12h2l1.8-5 2.7 10L12 5l2.6 13 2.4-8 1.4 2H21',
    teclas: `${q(3.5, 5, 17, 14, 2.2)}M9.2 5v8.5M14.8 5v8.5M9.2 19v-5.5M14.8 19v-5.5M7.8 13.5h2.8M13.4 13.5h2.8`,
    efeitos: 'M4 10v4M7.5 7v10M11 4v16M14.5 8v8M18 10.5v3M20.6 4.4v3.2M19 6h3.2',
    pedirmusica: `M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7a2.5 2.5 0 0 1-2.5 2.5H11l-4.5 4V16A2.5 2.5 0 0 1 4 13.5zM13 12V7.2l2.6-.6${c(11.4, 12, 1.6)}`,
    instrumental: `M7.5 18.5V7l9-2v11.5${c(5.3, 18.5, 2.2)}${c(14.3, 16.5, 2.2)}M20 3.5v3M18.5 5h3M20.3 10.2v2`,
    cubo: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9',
    video: `${q(3, 5.5, 13, 13, 2.5)}M16 10.5l5-2.8v8.6l-5-2.8`,
    filme: `${q(3.5, 4.5, 17, 15, 2.5)}M8 4.5v15M16 4.5v15M3.5 9.5H8M3.5 14.5H8M16 9.5h4.5M16 14.5h4.5`,
    tesoura: `${c(6, 6.5, 2.6)}${c(6, 17.5, 2.6)}M8.1 8 20 17.5M8.1 16 20 6.5`,
    microfone: `${q(9, 3, 6, 11, 3)}M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7`,
    mascara: 'M4 5.5c5 1.6 11 1.6 16 0v6.8c0 4.6-3.5 8-8 8s-8-3.4-8-8zM8 10.5c.9-.7 1.9-.7 2.8 0M13.2 10.5c.9-.7 1.9-.7 2.8 0M8.8 14.6c2 1.7 4.4 1.7 6.4 0',
    site: `${q(3, 4, 18, 16, 2.4)}M3 9h18M10 13l-2.5 2.2L10 17.4M14 13l2.5 2.2-2.5 2.2`,
    pastabaixar: 'M3.5 7a2 2 0 0 1 2-2h4l2 2.3h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2zM12 10.5v5M9.8 13.4l2.2 2.2 2.2-2.2',
    slides: 'M3 4.5h18M4.5 4.5v10.7a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5V4.5M12 16.7V19M8.5 21.3 12 19l3.5 2.3M8.5 12.7v-2M12 12.7V8.5M15.5 12.7v-3',
    documento: 'M6 3.5h7.5L19 9v10a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19V5a1.5 1.5 0 0 1 1-1.5zM13.2 3.7V9H19M8.5 13h7M8.5 16.5h5',
    // estudar
    capelo: 'M2 9.5 12 5l10 4.5-10 4.5zM6 11.5v4.5c3 2.4 9 2.4 12 0v-4.5M22 9.5v5',
    cartoes: `${q(3.5, 8, 13, 12, 2.2)}M7.5 8V6.2A2.2 2.2 0 0 1 9.7 4h8.6a2.2 2.2 0 0 1 2.2 2.2v7.6a2.2 2.2 0 0 1-2.2 2.2h-1.8M7 12.5h6M7 15.7h3.5`,
    pergunta: `${c(12, 12, 8.8)}M9.4 9.6a2.6 2.6 0 1 1 3.7 2.4c-.8.4-1.1.9-1.1 1.8M12 16.8v.1`,
    relogio: `${c(12, 13.5, 7.5)}M12 13.5l3-3M10 2.5h4M12 2.5V6M18.5 6.5 20 5`,
    grafico: 'M4 4v14.5A1.5 1.5 0 0 0 5.5 20H20M8 16v-4M12 16V8M16 16v-6',
    foguete: `M12 3c3.6 2.4 5.2 6 4.6 11H7.4C6.8 9 8.4 5.4 12 3zM7.5 10.5 4.5 14l.4 3.5 3-1.5M16.5 10.5l3 3.5-.4 3.5-3-1.5M10 17.5l.6 3L12 19l1.4 1.5.6-3${c(12, 9.3, 1.6)}`,
    jogo: 'M7.5 7h9a5 5 0 0 1 4.9 4.1l.8 4.2a2.6 2.6 0 0 1-4.6 2.1L15.8 15H8.2l-1.8 2.4a2.6 2.6 0 0 1-4.6-2.1l.8-4.2A5 5 0 0 1 7.5 7zM8 9.7v3M6.5 11.2h3M15.4 10.2v.1M17.4 12v.1',
    codigo: 'M8.5 7 3.5 12l5 5M15.5 7l5 5-5 5M13.3 4.8l-2.6 14.4',
    xadrez: 'M9 4h6M12 2v4M8.5 9.5a3.5 3.5 0 1 1 7 0c0 1.5-1 2.5-1.8 3.5L15 18H9l1.3-5c-.8-1-1.8-2-1.8-3.5zM6.5 21h11M7.5 18h9',
    quebracabeca: 'M10 4.6a2 2 0 1 1 4 0V6h3.5A1.5 1.5 0 0 1 19 7.5V11h-1.4a2 2 0 1 0 0 4H19v3.5a1.5 1.5 0 0 1-1.5 1.5H14v-1.4a2 2 0 1 0-4 0V20H6.5A1.5 1.5 0 0 1 5 18.5V15h1.4a2 2 0 1 0 0-4H5V7.5A1.5 1.5 0 0 1 6.5 6H10z',
    livro: 'M12 6.5C10 5 7 4.5 3.5 4.7v13.6c3.5-.2 6.5.3 8.5 1.9 2-1.6 5-2.1 8.5-1.9V4.7C17 4.5 14 5 12 6.5zM12 6.5v13.7',
    // treino e fé
    halter: 'M6.5 6.5v11M3.5 9v6M17.5 6.5v11M20.5 9v6M6.5 12h11',
    bola: `${c(12, 12, 8.8)}M12 8l3.7 2.7-1.4 4.3H9.7l-1.4-4.3zM12 8V3.3M15.7 10.7l4.5-1.5M14.3 15l2.8 3.7M9.7 15l-2.8 3.7M8.3 10.7 3.8 9.2`,
    prancheta: `${q(3.5, 5, 17, 14, 2)}M12 5v14${c(12, 12, 2.4)}M3.5 9.5h2.7v5H3.5M20.5 9.5h-2.7v5h2.7`,
    biblia: 'M6 3.5h11A1.5 1.5 0 0 1 18.5 5v15H7a2 2 0 0 1-2-2V5a1.5 1.5 0 0 1 1-1.5zM5 18a2 2 0 0 1 2-2h11.5M12 7v6M9.5 9.5h5',
    // organizar
    agenda: `${q(3.5, 5, 17, 15.5, 2.5)}M3.5 10h17M8 3v4M16 3v4M9 15l2 2 4-4`,
    contatos: `${q(5, 3.5, 14.5, 17, 2.2)}M3 8h3.5M3 12h3.5M3 16h3.5${c(12.7, 9.8, 2.1)}M9 16.3c.4-1.9 1.9-3 3.7-3s3.3 1.1 3.7 3`,
    mensagem: `${q(6, 2.5, 12, 19, 2.6)}M10.5 18.7h3M9 8.5h6M9 11.5h3.5`,
    fluxo: `${q(3, 3.5, 7, 5, 1.5)}${q(14, 15.5, 7, 5, 1.5)}M6.5 8.5v4a3 3 0 0 0 3 3H14`,
    camera: `M3.5 8.5 16.5 5l1.3 4.8-13 3.5zM17.8 9.8l3-.8-.9-3.3-3 .8M8.5 12.3v3.2a2 2 0 0 1-2 2H3.5M3.5 14.5v6`,
    alerta: 'M12 4 2.8 19.5h18.4zM12 10v4.3M12 17v.1',
    cadeado: `${q(5, 10.5, 14, 10, 2.2)}M8 10.5V7.5a4 4 0 0 1 8 0v3M12 14.5v2.2`,
    cofre: `${q(3.5, 4, 17, 15, 2.2)}${c(12, 11.5, 3.2)}M12 8.3V7M12 16v-1.3M15.2 11.5h1.3M7.5 11.5h1.3M6.5 19v2M17.5 19v2`,
    chave: `${c(8, 15, 4)}M11 12l9-9M17 6l3 3M15 8l2 2`,
    engrenagem: `${c(12, 12, 3)}M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1`,
    tomada: 'M9 3v4M15 3v4M7 7h10v4a5 5 0 0 1-10 0zM12 16v5',
    lampada: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.8 10.6c.6.5.8 1.2.8 1.9h6c0-.7.2-1.4.8-1.9A6 6 0 0 0 12 3z',
    aparelho: `M20 15.5V7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8.5M2.5 18.5h12.5${q(16.5, 11, 5, 9.5, 1.4)}`,
    terminal: `${q(3, 4.5, 18, 15, 2.4)}M7 9.5l3 2.5-3 2.5M12.5 15h4.5`,
    tv: `${q(2.5, 5, 19, 12, 2)}M8 20.5h8M12 17v3.5M10.2 8.7v4.6l3.8-2.3z`,
    telefone: 'M6.2 3.5h3l1.5 4.3-2 1.5a12 12 0 0 0 6 6l1.5-2 4.3 1.5v3a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4.2 5.7a2 2 0 0 1 2-2.2z',
    carrinho: `M2.5 4h2.3l2.3 11h10.3l2.1-7.8H5.6${c(8.6, 19, 1.5)}${c(16.2, 19, 1.5)}`,
    trofeu: 'M7.5 4h9v5.5a4.5 4.5 0 0 1-9 0zM7.5 5.5H4v1.7A3.3 3.3 0 0 0 7.5 10.5M16.5 5.5H20v1.7a3.3 3.3 0 0 1-3.5 3.3M12 14v3.5M8.5 20.5h7M9.7 20.5c0-1.8 1-3 2.3-3s2.3 1.2 2.3 3',
    som: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.2 9.3a3.8 3.8 0 0 1 0 5.4M17.8 6.7a7.5 7.5 0 0 1 0 10.6',
    lupachave: `${c(10.5, 10.5, 6.5)}M15.3 15.3 20.5 20.5M10.5 8.3v4.4M8.3 10.5h4.4`,
    raiox: 'M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16M3 12h18M8.5 8.5h7M8.5 15.5h4.5',
    redes: `${c(17.5, 5.5, 2.7)}${c(6.5, 12, 2.7)}${c(17.5, 18.5, 2.7)}M8.9 10.7l6.3-3.8M8.9 13.3l6.3 3.8`,
    ferramenta: 'M14.5 6.5a4 4 0 0 1 5-3.9l-2.6 2.6 1.9 1.9 2.6-2.6a4 4 0 0 1-5.3 5L7.5 18.1a2.1 2.1 0 0 1-3-3L13 6.6',
    grade: `${q(4, 4, 6, 6, 1.5)}${q(14, 4, 6, 6, 1.5)}${q(4, 14, 6, 6, 1.5)}${q(14, 14, 6, 6, 1.5)}`,
    comida: 'M12 7.6c-1.2-1-2.6-1.4-4.1-1C5.5 7.3 4.4 9.7 4.7 12.5c.4 3.8 2.7 7.7 5.1 7.7.9 0 1.4-.5 2.2-.5s1.3.5 2.2.5c2.4 0 4.7-3.9 5.1-7.7.3-2.8-.8-5.2-3.2-5.9-1.5-.4-2.9 0-4.1 1zM12 7.6c0-2.1 1-3.7 2.9-4.4',
    lua: 'M19.6 14.3A8 8 0 1 1 9.7 4.4a6.4 6.4 0 0 0 9.9 9.9z',
    estrela: 'M12 3.5l2.5 5.3 5.7.7-4.2 4 1.1 5.7-5.1-2.8-5.1 2.8L8 13.5l-4.2-4 5.7-.7z',
    // v0.113.0: os do dia e o do servidor do site
    tempo: 'M8.2 19.5h8.6a3.7 3.7 0 0 0 .5-7.36 5.2 5.2 0 0 0-10-.24 3.85 3.85 0 0 0 .9 7.6zM8.3 8.6a3.4 3.4 0 0 1 4.6-1.9M10.4 2.9v1.5M5.1 5.1l1.1 1.1M15.7 5.1l-1.1 1.1M3 10.2h1.5',
    // v0.114.0: o tempo de cada dia (ver doTempo), o dia que vem e o que abre em outro lugar
    sol: `${c(12, 12, 4)}M12 2.8v2.2M12 19v2.2M2.8 12H5M19 12h2.2M5.5 5.5 7 7M17 17l1.5 1.5M18.5 5.5 17 7M7 17l-1.5 1.5`,
    nuvem: 'M7.2 18.5h9.6a4 4 0 0 0 .6-7.95 5.6 5.6 0 0 0-10.8-.3A4.15 4.15 0 0 0 7.2 18.5z',
    neblina: 'M9 6h8M4 9.6h11M18.5 9.6H20M4 13.2h1.5M9 13.2h11M4 16.8h9M16.5 16.8H20M8 20.2h7',
    chuva: `${NUVEM}M8.6 17.6l-1 2.6M12.6 17.6l-1 2.6M16.6 17.6l-1 2.6`,
    neve: `${NUVEM}M8 18v.01M12 18v.01M16 18v.01M10 21v.01M14 21v.01`,
    trovoada: `${NUVEM}M13 12.2l-2.6 4.2h3.2L11.4 21`,
    amanha: 'M3 19h18M7 15.5a5 5 0 0 1 10 0M12 7.5V3.6M10 5.4l2-2 2 2M4.4 10.2l1.4 1.3M19.6 10.2l-1.4 1.3',
    fora: 'M13.8 4.5h5.7v5.7M19.5 4.5l-8 8M10 5.5H6.8a2.3 2.3 0 0 0-2.3 2.3v9.4a2.3 2.3 0 0 0 2.3 2.3h9.4a2.3 2.3 0 0 0 2.3-2.3V14',
    sino: 'M12 3.8a5.4 5.4 0 0 0-5.4 5.4c0 4.8-2.1 6.6-2.1 6.6h15s-2.1-1.8-2.1-6.6A5.4 5.4 0 0 0 12 3.8zM10 19a2.1 2.1 0 0 0 4 0',
    carta: `${q(3.5, 5, 17, 14, 2.5)}M4.3 7.2l7.7 5.9 7.7-5.9`,
    lista: 'M4 6.4l1.4 1.4L8 5.2M4 12.4l1.4 1.4L8 11.2M4 18.4l1.4 1.4L8 17.2M11.5 6.7H20M11.5 12.7H20M11.5 18.7H20',
    servidor: `${q(3.8, 4, 16.4, 6.8, 2)}${q(3.8, 13.2, 16.4, 6.8, 2)}M7.3 7.4h.4M7.3 16.6h.4M11.5 7.4h5M11.5 16.6h5`,
    receber: 'M12 3.5v9.8M8.3 9.8l3.7 3.7 3.7-3.7M4 13.5v4.2a2.3 2.3 0 0 0 2.3 2.3h11.4a2.3 2.3 0 0 0 2.3-2.3v-4.2',
    conferido: `${c(12, 12, 8.8)}M8.2 12.3l2.7 2.7 5-5.6`,
  }));

  /** O desenho de cada plugin (o id do CATALOGO de src/plugins.js; tests/plugins confere que nenhum ficou sem). */
  const PLUGINS = Object.freeze({
    __proto__: null, saude: 'medicina', camera: 'camera', video: 'video', compras: 'carrinho', redes: 'redes', computador: 'aparelho', desafio: 'trofeu', futebol: 'bola', academia: 'halter',
    telefone: 'telefone', jogo: 'jogo', reversa: 'raiox', protecao: 'escudo', design: 'pincel', antivirus: 'escudo', xadrez: 'xadrez', biblia: 'biblia', biblia_plano: 'livro', automacao: 'fluxo',
    google: 'agenda', musica: 'musica', estudo: 'capelo', audio: 'som', security_scan: 'lupachave', model3d: 'cubo', godot: 'jogo', usb: 'tomada',
  });
  const doPlugin = (id) => (typeof id === 'string' && Object.prototype.hasOwnProperty.call(PLUGINS, id) ? PLUGINS[id] : 'grade');

  /**
   * v0.115.0: cada ferramenta do agente pelo que ela faz, com o desenho dela, para a página não mostrar "criar_imagem" nem
   * "run_shell" (o nome de verdade fica na dica). tests/funcoes.test.js confere que toda ferramenta declarada está aqui.
   */
  const FERRAMENTAS = Object.freeze(Object.assign(Object.create(null), {
    read_file: ['documento', 'Ler arquivo'], write_file: ['lapis', 'Escrever arquivo'], edit_file: ['lapis', 'Editar arquivo'], edit_files: ['lapis', 'Editar arquivos'],
    list_dir: ['pastabaixar', 'Ver a pasta'], glob_files: ['lupachave', 'Procurar arquivos'], search_files: ['lupachave', 'Procurar nos arquivos'],
    ler_documento: ['documento', 'Ler o documento'], pesquisar: ['lupa', 'Pesquisar na internet'], web_fetch: ['site', 'Abrir uma página'], browser: ['site', 'Navegador'], print_site: ['camera', 'Print da página'],
    run_shell: ['terminal', 'Rodar um comando'], shell_status: ['terminal', 'Ver o comando'], run_checks: ['conferido', 'Testar o projeto'], run_workflow: ['fluxo', 'Rodar um fluxo'],
    todo_write: ['lista', 'Lista de tarefas'], delegate_task: ['aliados', 'Pedir a um ajudante'], read_skill: ['livro', 'Consultar um guia'], mais_ferramentas: ['grade', 'Mais ferramentas'],
    pedir_segredo: ['chave', 'Pedir uma chave'], adb: ['tv', 'Celular ou TV'], imagem: ['imagem', 'Imagem'], criar_imagem: ['imagem', 'Criar imagem'],
    memory_save: ['guardadas', 'Guardar na memória'], memory_forget: ['guardadas', 'Esquecer da memória'], knowledge_search: ['livro', 'Consultar os documentos'],
    apresentacao: ['slides', 'Apresentação'], documento: ['documento', 'Documento'], golpe: ['escudo', 'Conferir se é golpe'],
    saude_registrar: ['medicina', 'Anotar a saúde'], saude_consultar: ['medicina', 'Ver a saúde'], camera: ['camera', 'Câmera'], camera_ip: ['camera', 'Câmeras da casa'], video: ['video', 'Vídeo e foto'],
    audio: ['som', 'Áudio'], compras: ['carrinho', 'Compras'], redes: ['redes', 'Redes sociais'], computador: ['aparelho', 'Computador'], desafio: ['trofeu', 'Desafios'], futebol: ['bola', 'Futebol'],
    academia: ['halter', 'Academia'], telefone: ['telefone', 'Telefone'], jogo: ['jogo', 'Videogame'], reversa: ['raiox', 'Analisar arquivo'], protecao: ['escudo', 'Proteção'], design: ['pincel', 'Design'],
    antivirus: ['escudo', 'Antivírus'], xadrez: ['xadrez', 'Xadrez'], biblia: ['biblia', 'Bíblia'], biblia_plano: ['livro', 'Plano de leitura'], automacao: ['fluxo', 'Automação'], google: ['agenda', 'Google'],
    musica: ['musica', 'Música'], estudo: ['capelo', 'Estudo'], godot: ['jogo', 'Godot'], security_scan: ['lupachave', 'Procurar segredos'], model3d: ['cubo', 'Modelo 3D'], usb: ['tomada', 'Pendrive'],
  }));
  /** { desenho, nome } de uma ferramenta. A de um servidor MCP ("mcp__github__create_issue") vira "create issue (github)". */
  function daFerramenta(nome) {
    const n = typeof nome === 'string' ? nome.slice(0, 80) : '';
    if (FERRAMENTAS[n]) return { desenho: FERRAMENTAS[n][0], nome: FERRAMENTAS[n][1] };
    const partes = n.split('__');
    const mcp = partes[0] === 'mcp' && partes.length > 2;
    return { desenho: mcp ? 'tomada' : 'ferramenta', nome: (mcp ? `${partes.slice(2).join(' ')} (${partes[1]})` : n).split('_').join(' ').trim() || 'Ferramenta' };
  }

  // as palavras do tempo (src/condicaoDoTempo.js) e o desenho de cada uma; sem a palavra, o sol com nuvem
  const TEMPO = Object.freeze(Object.assign(Object.create(null), {
    'céu limpo': 'sol', 'quase limpo': 'sol', 'parcialmente nublado': 'tempo', nublado: 'nuvem', neblina: 'neblina', garoa: 'chuva', chuva: 'chuva',
    neve: 'neve', 'pancadas de chuva': 'chuva', trovoadas: 'trovoada', 'trovoadas com granizo': 'trovoada',
  }));
  const doTempo = (condicao) => (typeof condicao === 'string' && TEMPO[condicao]) || 'tempo';

  const tem = (nome) => typeof nome === 'string' && Object.prototype.hasOwnProperty.call(DESENHOS, nome);
  /** O traço de um desenho; um nome que não existe dá o da grade (nunca um quadradinho vazio). */
  const traco = (nome) => (tem(nome) ? DESENHOS[nome] : DESENHOS.grade);

  /** O <svg> de um desenho, pronto para entrar num ladrilho. Quem lê a tela não precisa dele: o nome está ao lado. */
  function svg(nome, doc) {
    const NS = 'http://www.w3.org/2000/svg';
    const s = doc.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('aria-hidden', 'true');
    const p = doc.createElementNS(NS, 'path');
    p.setAttribute('d', traco(nome));
    s.append(p);
    return s;
  }

  /** O ladrilho pronto: o quadradinho azul com o desenho dentro. */
  function ladrilho(nome, doc) {
    const s = doc.createElement('span');
    s.className = 'ladrilho';
    s.setAttribute('aria-hidden', 'true');
    s.append(svg(nome, doc));
    return s;
  }

  return Object.freeze({ DESENHOS, PLUGINS, FERRAMENTAS, TEMPO, doPlugin, daFerramenta, doTempo, tem, traco, svg, ladrilho });
});

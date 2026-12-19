'use strict';

// Detecção de movimento local (v0.103.0), a mesma regra do FrameMotionDetector do app Android: compara miniaturas
// cinzas de 32x18 (576 bytes) e guarda só a anterior, nunca a imagem. A sensibilidade (1 a 10) mexe no limiar da
// diferença por pixel e na fração da imagem que precisa mudar. Sem IA, sem rede.
function limiaresDe(sensibilidade = 5) {
  const s = Math.max(1, Math.min(10, Math.round(Number(sensibilidade) || 5)));
  // 5 = o padrão do Android (18 de diferença, 8% da imagem); 10 = 8 e 2%; 1 = 26 e 16%
  return { diferenca: 28 - 2 * s, fracao: Math.max(0.02, 0.18 - 0.016 * s) };
}

class DetectorMovimento {
  constructor({ sensibilidade = 5 } = {}) { this.ajustar(sensibilidade); this.anterior = null; }
  ajustar(sensibilidade) { this.limiares = limiaresDe(sensibilidade); }
  /** true quando a amostra mudou o bastante em relação à anterior. `{ fracao, media }` fica em `ultimo`. */
  detectar(amostra) {
    if (!Buffer.isBuffer(amostra) || !amostra.length) { this.anterior = null; return false; }
    const antiga = this.anterior;
    this.anterior = Buffer.from(amostra);
    if (!antiga || antiga.length !== amostra.length) return false;
    // tira a mudança de brilho da imagem inteira (a exposição automática, uma nuvem): só conta o que mudou de lugar
    let mediaA = 0, mediaB = 0;
    for (let i = 0; i < amostra.length; i++) { mediaA += antiga[i]; mediaB += amostra[i]; }
    const deslocamento = (mediaB - mediaA) / amostra.length;
    let soma = 0, alterados = 0;
    for (let i = 0; i < amostra.length; i++) {
      const d = Math.abs(amostra[i] - antiga[i] - deslocamento);
      soma += d;
      if (d >= this.limiares.diferenca) alterados++;
    }
    const media = soma / amostra.length;
    const fracao = alterados / amostra.length;
    this.ultimo = { media: Number(media.toFixed(2)), fracao: Number(fracao.toFixed(3)) };
    return fracao >= this.limiares.fracao;
  }
  zerar() { this.anterior = null; }
}

module.exports = { DetectorMovimento, limiaresDe };

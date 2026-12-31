'use strict';
// v0.115.0: o microfone, as câmeras, a tela e o Google da voz ao vivo, de mentira, para rodar DENTRO da página (antes dos
// scripts dela). A página é a de verdade; daqui o teste fala no lugar da pessoa e do Google:
//   __volume(0..1)        a altura da voz no microfone          __cameras   o que a página pediu a cada câmera
//   __ws[i]               as conexões: .url, .enviados (o que a página mandou), .falar(mensagem), .cair(motivo)
//   __recusas             o motivo com que cada conexão nova é recusada, na ordem ('' = aceita)
//   __lentes              as câmeras do aparelho ({ id, lado, nome }; no computador, sem lado)      __quebradas  ids que não abrem
//   __ocupada             quantos pedidos a câmera ainda recusa por estar "em uso" (o celular que demora a soltar a outra)
//   __comLuz              ids das que têm luz (v0.116.0)            __luzes     o que a página pediu à luz: true, false
//   (a imagem de cada câmera tem uma faixa vermelha na esquerda: dá para ver se uma foto saiu espelhada)
//   __pcm(segundos)       o som de uma resposta (base64)        __negar     'microfone', 'camera' ou 'tela'
module.exports = `
window.__ws = []; window.__recusas = []; window.__cameras = []; window.__microfones = []; window.__negar = '';
window.__volume = (v) => { window.__altura = v; for (const g of window.__ganhos) g.gain.value = v; };
window.__altura = 0; window.__ganhos = [];
window.__lentes = [{ id: 'tras', lado: 'environment', nome: 'camera2 0, facing back' }, { id: 'frente', lado: 'user', nome: 'camera2 1, facing front' }];
window.__quebradas = []; window.__ocupada = 0; window.__comLuz = []; window.__luzes = [];
{
  const recusado = () => { throw new DOMException('negado', 'NotAllowedError'); };
  const pintar = (largura, altura, cor) => {
    const c = document.createElement('canvas'); c.width = largura; c.height = altura;
    const g = c.getContext('2d'); let i = 0;
    const relogio = setInterval(() => { g.fillStyle = cor; g.fillRect(0, 0, largura, altura); g.fillStyle = '#c81e1e'; g.fillRect(0, 0, largura * 0.12, altura); g.fillStyle = '#fff'; g.fillRect((i++ * 7) % largura, altura / 2, 12, 12); }, 60);
    const fluxo = c.captureStream(15);
    fluxo.getVideoTracks()[0].addEventListener('ended', () => clearInterval(relogio));
    return fluxo;
  };
  const aparelhos = navigator.mediaDevices;
  aparelhos.enumerateDevices = async () => [{ kind: 'audioinput', deviceId: 'm', label: '' }, ...window.__lentes.map((l) => ({ kind: 'videoinput', deviceId: l.id, label: l.nome || '' }))];
  const exato = (x) => (x && typeof x === 'object' && x.exact) || '';
  const valor = (x) => (x && typeof x === 'object' ? x.exact || x.ideal || '' : x || '');
  aparelhos.getUserMedia = async (o = {}) => {
    if (o.video) {
      const { facingMode, deviceId } = o.video;
      const pedido = { ...o.video };
      const emUso = () => { throw new DOMException('Could not start video source', 'NotReadableError'); };
      // o celular só abre uma câmera por vez: com a outra ainda ligada, esta não abre
      if (window.__cameras.some((c) => c.fluxo && c.fluxo.getVideoTracks()[0].readyState === 'live')) { window.__cameras.push(pedido); emUso(); }
      window.__cameras.push(pedido);
      if (window.__negar === 'camera') recusado();
      if (window.__demoraDaCamera) await new Promise((ok) => setTimeout(ok, window.__demoraDaCamera));
      if (window.__ocupada > 0) { window.__ocupada--; emUso(); }
      const lente = window.__lentes.find((l) => (valor(deviceId) ? l.id === valor(deviceId) : valor(facingMode) ? l.lado === valor(facingMode) : true))
        || (exato(deviceId) || exato(facingMode) ? null : window.__lentes[0]);
      if (!lente) throw new DOMException('nenhuma serve', 'OverconstrainedError');
      if (window.__quebradas.includes(lente.id)) emUso();
      const fluxo = pintar(lente.lado ? 360 : 640, lente.lado ? 640 : 360, lente.lado === 'user' ? '#8a5a3a' : '#2f7a4a');
      const faixa = fluxo.getVideoTracks()[0];
      faixa.getSettings = () => ({ ...(lente.lado ? { facingMode: lente.lado } : {}), deviceId: lente.id });
      faixa.getCapabilities = () => (window.__comLuz.includes(lente.id) ? { torch: true } : {});
      faixa.applyConstraints = async (c) => { window.__luzes.push(c.advanced[0].torch); };
      pedido.lente = lente.id;
      pedido.fluxo = fluxo;
      return fluxo;
    }
    window.__microfones.push(null);
    if (window.__negar === 'microfone') recusado();
    const ctx = new AudioContext();
    const voz = ctx.createOscillator(); const ganho = ctx.createGain(); const destino = ctx.createMediaStreamDestination();
    ganho.gain.value = window.__altura; window.__ganhos.push(ganho);
    voz.frequency.value = 220; voz.connect(ganho); ganho.connect(destino); voz.start();
    window.__microfones[window.__microfones.length - 1] = destino.stream;
    return destino.stream;
  };
  aparelhos.getDisplayMedia = async () => { if (window.__negar === 'tela') recusado(); return pintar(1280, 720, '#dfe6f5'); };
}
window.WebSocket = class {
  constructor(url) { this.url = url; this.readyState = 0; this.enviados = []; window.__ws.push(this); setTimeout(() => { if (this.readyState) return; this.readyState = 1; if (this.onopen) this.onopen(); }, 10); }
  send(t) {
    const m = JSON.parse(t);
    this.enviados.push(m);
    if (!m.setup) return;
    const motivo = window.__recusas.length ? window.__recusas.shift() : '';
    setTimeout(() => (motivo ? this.cair(motivo) : this.falar({ setupComplete: {} })), 10);
  }
  falar(o) { if (this.onmessage) this.onmessage({ data: new Blob([JSON.stringify(o)]) }); }
  cair(motivo = '') { this.readyState = 3; if (this.onclose) this.onclose({ code: motivo ? 1008 : 1006, reason: motivo }); }
  close() { this.readyState = 3; this.fechada = true; }
};
window.__pcm = (segundos) => {
  const n = Math.round(24000 * segundos); const b = new Uint8Array(n * 2);
  for (let i = 0; i < n; i++) { const v = Math.round(9000 * Math.sin(i / 14)) & 0xffff; b[2 * i] = v & 255; b[2 * i + 1] = v >> 8; }
  let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
  return btoa(s);
};
window.__diz = (quem, texto, segundos = 0) => window.__ws.at(-1).falar({ serverContent: {
  ...(quem === 'voce' ? { inputTranscription: { text: texto } } : { outputTranscription: { text: texto } }),
  ...(segundos ? { modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: window.__pcm(segundos) } }] } } : {}),
} });
window.__fimDaVez = () => window.__ws.at(-1).falar({ serverContent: { turnComplete: true } });
`;

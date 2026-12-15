'use strict';
// A voz falsa dos testes de navegador (v0.92.0 no estudo; v0.99.0 também no bichinho e no modo voz da versão web): o
// Chromium do teste não tem microfone nem voz. Um reconhecimento que o teste comanda (cada um vai para
// window.__reconhecedores; start chama onstart, stop chama onend, abort chama onerror "aborted" e onend), o microfone
// que o teste solta quando quer (window.__soltarMic; com window.__estadoMic "granted" o pedido nem chega lá) e a fala
// anotada (window.__falas, window.__ultimaFala; nada toca de verdade). Vai no Page.addScriptToEvaluateOnNewDocument.
const VOZ_FALSA = 'window.__reconhecedores = []; window.__falas = []; window.__cancelados = 0; window.__estadoMic = "granted"; '
  + 'if (navigator.permissions) navigator.permissions.query = async () => ({ state: window.__estadoMic }); '
  + 'if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = () => new Promise((ok) => { window.__soltarMic = () => ok({ getTracks: () => [] }); }); '
  + 'class __Reconhecimento { constructor() { this.parado = ""; window.__reconhecedores.push(this); } '
  + 'start() { setTimeout(() => this.onstart && this.onstart(), 0); } '
  + 'stop() { this.parado = "stop"; setTimeout(() => this.onend && this.onend(), 0); } '
  + 'abort() { this.parado = "abort"; setTimeout(() => { if (this.onerror) this.onerror({ error: "aborted" }); if (this.onend) this.onend(); }, 0); } } '
  + 'window.SpeechRecognition = __Reconhecimento; window.webkitSpeechRecognition = __Reconhecimento; '
  + 'speechSynthesis.speak = (u) => { window.__falas.push(u.text); window.__ultimaFala = u; }; '
  + 'speechSynthesis.cancel = () => { window.__cancelados++; };';

module.exports = { VOZ_FALSA };

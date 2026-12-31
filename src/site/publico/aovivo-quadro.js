/* aovivo-quadro.js (v0.116.0) — quem faz o JPEG de cada quadro da voz ao vivo, fora da página (um Web Worker). O som passa pela
 * página: um quadro feito nela podia cortar a voz, e o toBlob, que espera a página ficar ociosa, atrasava segundos (numa ligação
 * ela quase nunca está). Recebe { imagem (um VideoFrame ou ImageBitmap), l, a, qualidade } e devolve o JPEG em base64 ('' quando
 * não deu). A tela é de processador (willReadFrequently): a da placa de vídeo entra na fila do que a página desenha. */
'use strict';

let tela = null;
self.onmessage = async ({ data }) => {
  const { imagem, l, a, qualidade } = data;
  let b64 = '';
  try {
    if (!tela || tela.width !== l || tela.height !== a) tela = new OffscreenCanvas(l, a);
    tela.getContext('2d', { alpha: false, willReadFrequently: true }).drawImage(imagem, 0, 0, l, a);
    const bytes = new Uint8Array(await (await tela.convertToBlob({ type: 'image/jpeg', quality: qualidade })).arrayBuffer());
    let s = '';
    for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
    b64 = btoa(s);
  } catch { /* quem pediu tenta de outro jeito */ }
  imagem.close();
  self.postMessage(b64);
};

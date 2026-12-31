/* receber-sw.js (v0.115.0) — receber de outro app: "Compartilhar" no WhatsApp, na galeria, no navegador... › Gemini Code. O
 * site instalado diz no manifesto (share_target) que aceita texto, foto, áudio, vídeo e documento, e o aparelho entrega tudo num
 * formulário para /receber. Quem atende é só o service worker (o sw.js do site e o da versão web carregam este arquivo):
 *  - nada vai para servidor nenhum: o que chegou fica numa caixa à parte deste navegador até a página do chat pegar (ela
 *    apaga na hora; chat.js, pegarRecebido);
 *  - nada vai para a IA: a página só enche a caixa de mensagem, e quem manda é a pessoa. Outro site também consegue abrir
 *    /receber com um texto: por isso ele chega marcado como de fora, e nunca é um comando. */
'use strict';
self.GeminiReceber = (() => {
  const CAIXA = 'gemini-code-recebido';
  const MAX_ARQUIVOS = 10; // como na mensagem do chat
  const MAX_BYTES = 500 * 1024 * 1024; // todos juntos
  const MAX_TEXTO = 500000;

  /** Um texto do formulário (o título, o texto e o link), sem repetir o que já está nos outros. */
  function textoDe(dados) {
    const partes = [];
    for (const nome of ['titulo', 'texto', 'link']) {
      const v = dados.get(nome);
      const t = typeof v === 'string' ? v.trim() : '';
      if (t && !partes.some((p) => p.includes(t))) partes.push(t);
    }
    // o título que é o começo do próprio texto (o Android manda os dois) não aparece duas vezes
    return partes.filter((p, i) => !partes.some((outra, j) => j > i && outra.startsWith(p))).join('\n');
  }

  async function guardar(pedido) {
    const dados = await pedido.formData();
    await caches.delete(CAIXA); // só o último: o que ficou de antes ninguém pegou
    const caixa = await caches.open(CAIXA);
    let arquivos = 0;
    let bytes = 0;
    let fora = 0;
    for (const f of dados.getAll('arquivos')) {
      if (typeof f === 'string' || !f || !f.size) continue;
      if (arquivos >= MAX_ARQUIVOS || bytes + f.size > MAX_BYTES) { fora++; continue; }
      await caixa.put(`/recebido/${arquivos}`, new Response(f, { headers: { 'content-type': f.type || 'application/octet-stream', 'x-nome': encodeURIComponent(String(f.name || 'arquivo').slice(0, 200)) } }));
      arquivos++;
      bytes += f.size;
    }
    const texto = textoDe(dados);
    // a nota por último: sem ela, a página sabe que o que está na caixa ficou pela metade
    if (texto || arquivos || fora) await caixa.put('/recebido/nota', new Response(JSON.stringify({ quando: Date.now(), texto: texto.slice(0, MAX_TEXTO), cortado: texto.length > MAX_TEXTO, arquivos, fora })));
  }

  /** O pedido é o de compartilhar? (o service worker pergunta antes de responder) */
  const eh = (pedido, url) => pedido.method === 'POST' && url.origin === self.location.origin && url.pathname === '/receber';
  /** Guarda e abre o chat. Sem espaço no aparelho, o chat abre do mesmo jeito e diz que não deu. */
  async function responder(pedido) {
    let coube = true;
    try { await guardar(pedido); } catch { coube = false; await caches.delete(CAIXA).catch(() => {}); }
    return Response.redirect(new URL(coube ? '/chat#recebido' : '/chat#recebido=nao', self.location.origin).href, 303);
  }
  return { eh, responder, textoDe, CAIXA };
})();

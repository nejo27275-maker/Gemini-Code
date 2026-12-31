/* documentos-trabalho.js (v0.116.0) — um Web Worker que abre um documento e devolve o texto dele: a página não trava com um PDF de
 * centenas de páginas, e um arquivo feito para travar é cortado por quem pediu (web-documentos.js). Nada sai daqui: ele não usa a rede
 * (só para carregar o próprio leitor), e o documento nunca roda nada. */
'use strict';

self.window = self; // os carregadores foram escritos para a página
self.importScripts('/documento-nucleo.js', '/modulos-web.js', '/node-web.js', '/documentos-web.js');

self.onmessage = async ({ data }) => {
  try {
    const { lerDocumento } = self.GeminiModulos.carregar('documentos.js');
    const r = await lerDocumento(new Uint8Array(await data.arquivo.arrayBuffer()), { nome: data.nome, senha: data.senha, aoAndar: (andou) => self.postMessage({ andou }) });
    self.postMessage({ ok: true, r });
  } catch (e) {
    // só os nossos erros têm um texto para mostrar
    const codigo = (e && e.codigo) || 'estragado';
    self.postMessage({ ok: false, codigo, erro: e && e.codigo ? e.message : 'não consegui abrir este documento (o arquivo pode estar estragado)' });
  }
};

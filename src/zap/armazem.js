// src/zap/armazem.js (v0.104.0) — o que o modo zap guarda em ~/.gemini-code/zap (ZAP_DIR: protegida e secreta, a IA
// nem lê nem grava): as regras (regras.json), o histórico do que foi enviado (historico.jsonl, as últimas 2000
// linhas), a sessão do WhatsApp (sessao/, as chaves do aparelho conectado) e a biblioteca Baileys (lib/).
// Pastas 0700 e arquivos 0600; as regras são gravadas inteiras (arquivo temporário + rename).
'use strict';

const fs = require('fs');
const path = require('path');
const { trocarArquivo } = require('../trocarArquivo');
const R = require('./regras');

const MAX_HISTORICO = 2000;

function pastas(base) {
  const raiz = base || require('../config').ZAP_DIR;
  return {
    raiz,
    regras: path.join(raiz, 'regras.json'),
    historico: path.join(raiz, 'historico.jsonl'),
    sessao: path.join(raiz, 'sessao'),
    lib: path.join(raiz, 'lib'),
  };
}

function garantirPasta(p) {
  fs.mkdirSync(p, { recursive: true, mode: 0o700 });
  try { fs.chmodSync(p, 0o700); } catch { /* Windows */ }
  const st = fs.lstatSync(p);
  if (st.isSymbolicLink() || !st.isDirectory()) throw new Error(`a pasta do modo zap não é uma pasta comum: ${p}`);
}

function criarArmazem(base) {
  const P = pastas(base);

  function lerRegras() {
    try { return R.validarConfig(JSON.parse(fs.readFileSync(P.regras, 'utf8'))); } catch { return R.validarConfig({}); }
  }

  /** Muda as regras (`mudar(regras) -> regras novas`) e grava; devolve as conferidas. */
  function mudarRegras(mudar) {
    garantirPasta(P.raiz);
    const novas = R.validarConfig(mudar({ ...lerRegras() }));
    const tmp = `${P.regras}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, `${JSON.stringify(novas, null, 2)}\n`, { mode: 0o600, flag: 'w' });
    trocarArquivo(tmp, P.regras);
    return novas;
  }

  /** Uma linha do histórico: { em, para, pedido, resposta, arquivos }. Textos curtos; nunca a sessão. */
  function anotar({ em = new Date().toISOString(), para = '', pedido = '', resposta = '', arquivos = [] } = {}) {
    garantirPasta(P.raiz);
    const linha = {
      em: String(em).slice(0, 40),
      para: R.normalizarNumero(para) || String(para).replace(/[^\w@.-]/g, '').slice(0, 80),
      pedido: String(pedido).slice(0, 300),
      resposta: String(resposta).slice(0, 600),
      arquivos: (Array.isArray(arquivos) ? arquivos : []).slice(0, 10).map((a) => path.basename(String(a)).slice(0, 120)),
    };
    fs.appendFileSync(P.historico, `${JSON.stringify(linha)}\n`, { mode: 0o600 });
    // poda: guarda só as últimas MAX_HISTORICO linhas
    try {
      const todas = fs.readFileSync(P.historico, 'utf8').split('\n').filter(Boolean);
      if (todas.length > MAX_HISTORICO * 1.2) fs.writeFileSync(P.historico, `${todas.slice(-MAX_HISTORICO).join('\n')}\n`, { mode: 0o600 });
    } catch { /* fica maior até a próxima */ }
    return linha;
  }

  function historico(n = 20) {
    let linhas;
    try { linhas = fs.readFileSync(P.historico, 'utf8').split('\n').filter(Boolean); } catch { return []; }
    const out = [];
    for (const l of linhas.slice(-Math.max(1, Math.min(500, Number(n) || 20)))) {
      try { out.push(JSON.parse(l)); } catch { /* linha quebrada */ }
    }
    return out;
  }

  const temSessao = () => {
    try { return fs.readdirSync(P.sessao).some((n) => n.startsWith('creds')); } catch { return false; }
  };

  function apagarSessao() {
    fs.rmSync(P.sessao, { recursive: true, force: true });
  }

  function pastaDaSessao() {
    garantirPasta(P.raiz);
    garantirPasta(P.sessao);
    return P.sessao;
  }

  return { P, lerRegras, mudarRegras, anotar, historico, temSessao, apagarSessao, pastaDaSessao, garantirPasta };
}

module.exports = { criarArmazem, pastas, MAX_HISTORICO };

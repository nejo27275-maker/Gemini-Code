// src/protecao/senha.js (v0.58.0) — a senha: forte o bastante? já apareceu em vazamentos? e uma senha nova forte.
// A senha nunca sai daqui inteira nem chega ao modelo: só o comando do terminal usa este módulo, com a senha
// digitada sem aparecer (perguntarSegredos). Para os vazamentos vale o "k-anonimato" do Have I Been Pwned: só os 5
// primeiros caracteres do SHA-1 da senha vão pela internet; a lista que volta (centenas de finais) é comparada aqui.
'use strict';

const crypto = require('crypto');

// as senhas mais usadas no Brasil e no mundo (as listas anuais de vazamentos repetem quase as mesmas)
const COMUNS = new Set([
  '123456', '123456789', '12345678', '12345', '1234567', '1234567890', '1234', '102030', '123123', '111111', '000000', '654321', '112233', '121212',
  '123321', '159753', '147258', '147258369', '123654', '987654321', '101010', '202020', '010203', '123mudar', 'mudar123', 'senha', 'senha123', 'senha1',
  'senha12', 'password', 'password1', 'qwerty', 'qwerty123', 'abc123', 'a123456', '123abc', '1q2w3e4r', '1q2w3e', 'qwe123', 'admin', 'admin123',
  'iloveyou', 'brasil', 'flamengo', 'corinthians', 'palmeiras', 'saopaulo', 'santos', 'gremio', 'vasco', 'cruzeiro', 'botafogo', 'internacional',
  'fluminense', 'atletico', 'gabriel', 'amor', 'teamo', 'jesus', 'jesus123', 'deus', 'deusefiel', 'familia', 'felipe', 'lucas', 'mateus', 'rafael',
  'daniel', 'juliana', 'mariana', 'beatriz', 'carlos', 'pedro', 'joao', 'maria', 'ana', 'futebol', 'princesa', 'estrela', 'chocolate', 'florzinha',
  '12341234', '696969', '7777777', '88888888', '99999999', '11111111', '00000000', '0000', '1111', '2580', 'abcdef', 'abcd1234', 'aaaaaa', 'qazwsx',
  'asdfgh', 'zxcvbn', 'dragon', 'monkey', 'master', 'sunshine', 'welcome', 'login', 'pass', 'teste', 'teste123', 'brasil123', 'mudar', 'trocar123',
]);
const TECLADO = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm', '1234567890', 'abcdefghijklmnopqrstuvwxyz'];

/** Tira o "enfeite" que não protege nada: maiúsculas, números e símbolos nas pontas, letras trocadas por números. */
function semEnfeite(s) {
  return String(s).toLowerCase().replace(/^[^a-z]+|[^a-z]+$/g, '')
    .replace(/0/g, 'o').replace(/1/g, 'i').replace(/3/g, 'e').replace(/4/g, 'a').replace(/5/g, 's').replace(/7/g, 't').replace(/@/g, 'a').replace(/\$/g, 's');
}
// as palavras (5+ letras) das senhas comuns: "minhasenha", "flamengo10" e "Brasil@2024" caem nelas
const PALAVRAS_COMUNS = [...COMUNS].filter((c) => /^[a-z]{5,}$/.test(c));

/** Pedaços em sequência (abcd, 4321, qwer) de 3 ou mais. */
function sequencias(s) {
  const t = String(s).toLowerCase();
  let total = 0;
  for (let i = 0; i + 2 < t.length;) {
    let fim = i + 1;
    const passo = t.charCodeAt(i + 1) - t.charCodeAt(i);
    if (Math.abs(passo) === 1) while (fim + 1 < t.length && t.charCodeAt(fim + 1) - t.charCodeAt(fim) === passo) fim++;
    let teclado = 0;
    for (const linha of TECLADO) {
      for (const sentido of [linha, [...linha].reverse().join('')]) {
        let n = 0;
        while (i + n < t.length && sentido.includes(t.slice(i, i + n + 1))) n++;
        if (n > teclado) teclado = n;
      }
    }
    const tam = Math.max(fim - i + 1, teclado);
    if (tam >= 3) { total += tam; i += tam; } else i++;
  }
  return total;
}

/**
 * Quão difícil é adivinhar a senha (uma estimativa honesta, sem prometer). Nunca devolve a senha.
 * @returns {{ bits: number, nivel: 'muito fraca'|'fraca'|'razoável'|'forte'|'muito forte', tempo: string, dicas: string[] }}
 */
function forcaDaSenha(senha) {
  const s = String(senha || '');
  const dicas = [];
  if (!s) return { bits: 0, nivel: 'muito fraca', tempo: 'na hora', dicas: ['A senha está vazia.'] };
  const chars = [...s];
  let pool = 0;
  if (/[a-z]/.test(s)) pool += 26;
  if (/[A-Z]/.test(s)) pool += 26;
  if (/\d/.test(s)) pool += 10;
  if (/[^A-Za-z0-9]/.test(s)) pool += 33;
  if (chars.some((c) => c.codePointAt(0) > 127)) pool += 60;
  let efetivo = chars.length;
  // repetições (aaaa, abcabc) e sequências contam pouco
  const unicos = new Set(chars).size;
  if (unicos <= 2) efetivo = Math.min(efetivo, 2);
  else {
    const metade = chars.length / 2;
    if (Number.isInteger(metade) && s.slice(0, metade) === s.slice(metade)) efetivo = metade + 1;
  }
  const seq = sequencias(s);
  if (seq) efetivo = Math.max(1, efetivo - Math.round(seq * 0.75));
  let bits = Math.round(efetivo * Math.log2(Math.max(pool, 10)));
  const base = semEnfeite(s);
  const comum = COMUNS.has(s.toLowerCase()) || COMUNS.has(base) || COMUNS.has(s.toLowerCase().replace(/\d+$/, ''));
  if (comum) { bits = Math.min(bits, 12); dicas.push('É uma das senhas mais usadas: está nas listas que os invasores testam primeiro.'); }
  else if (PALAVRAS_COMUNS.some((p) => base.includes(p))) {
    bits = Math.min(bits, 30);
    dicas.push('Tem uma palavra das senhas mais usadas (com números ou símbolos em volta, que os invasores também testam).');
  }
  // uma frase de palavras: conta por palavra (quem adivinha testa palavras, não letras)
  const palavras = s.trim().split(/[\s._-]+/).filter(Boolean);
  if (palavras.length >= 3 && palavras.every((w) => /^\p{L}+$/u.test(w))) bits = Math.min(bits, palavras.length * 13);
  if (/^[\d\s/.-]+$/.test(s) && /\d{2}[/.-]?\d{2}[/.-]?(?:\d{2}|\d{4})/.test(s)) bits = Math.min(bits, 18);
  if (/^\d+$/.test(s)) { bits = Math.min(bits, Math.round(s.length * 3.32)); dicas.push('Só números: são poucas combinações.'); }
  if (/(?:19|20)\d{2}/.test(s) || /\b\d{2}[/.-]?\d{2}[/.-]?(?:\d{2}|\d{4})\b/.test(s)) dicas.push('Tem cara de data (aniversário, ano): é das primeiras coisas que se testa.');
  if (seq) dicas.push('Tem sequência (abc, 123, qwerty): conta quase nada.');
  if (chars.length < 12) dicas.push('Use pelo menos 12 caracteres (o tamanho pesa mais que os símbolos).');
  if (pool <= 26 && !comum) dicas.push('Misture letras maiúsculas, minúsculas, números e símbolos — ou use uma frase longa.');
  let nivel = 'muito forte';
  if (bits < 28) nivel = 'muito fraca';
  else if (bits < 40) nivel = 'fraca';
  else if (bits < 60) nivel = 'razoável';
  else if (bits < 80) nivel = 'forte';
  return { bits, nivel, tempo: tempoParaAdivinhar(bits), dicas };
}

/** Quanto tempo um computador tentando 10 bilhões por segundo (vazamento de senha mal guardada) levaria, em média. */
function tempoParaAdivinhar(bits) {
  const segundos = 2 ** Math.max(0, bits - 1) / 1e10;
  if (segundos < 1) return 'na hora';
  const faixas = [[60, 'segundos'], [3600, 'minutos'], [86400, 'horas'], [86400 * 30, 'dias'], [86400 * 365, 'meses'], [86400 * 365 * 100, 'anos'], [86400 * 365 * 1e4, 'séculos']];
  for (const [limite, nome] of faixas) if (segundos < limite) return nome;
  return 'mais que milênios';
}

/**
 * Quantas vezes a senha apareceu em vazamentos (Have I Been Pwned, por k-anonimato). Só os 5 primeiros caracteres
 * do SHA-1 vão; o "Add-Padding" deixa todas as respostas do mesmo tamanho (os finais de enfeite vêm com 0).
 * @returns {Promise<{ vezes: number } | { erro: string }>}
 */
async function vezesVazada(senha, { fetchFn = globalThis.fetch, prazoMs = 9000 } = {}) {
  if (typeof fetchFn !== 'function') return { erro: 'este Node não tem fetch (atualize: pkg upgrade nodejs-lts)' };
  const sha1 = crypto.createHash('sha1').update(String(senha), 'utf8').digest('hex').toUpperCase();
  const prefixo = sha1.slice(0, 5);
  const resto = sha1.slice(5);
  try {
    const r = await fetchFn(`https://api.pwnedpasswords.com/range/${prefixo}`, {
      headers: { 'Add-Padding': 'true', 'user-agent': 'gemini-code-protecao' }, redirect: 'error', signal: AbortSignal.timeout(prazoMs),
    });
    if (!r.ok) return { erro: `o serviço respondeu ${r.status}` };
    const texto = await r.text();
    for (const linha of texto.split(/\r?\n/)) {
      const [fim, n] = linha.trim().split(':');
      if (fim && fim.toUpperCase() === resto) return { vezes: Number(n) || 0 };
    }
    return { vezes: 0 };
  } catch (e) {
    return { erro: `não deu para consultar (${String((e && (e.name === 'TimeoutError' ? 'sem resposta' : e.message)) || e).slice(0, 120)})` };
  }
}

// sem os caracteres que se confundem (l, I, 1, O, 0)
const GRUPOS = Object.freeze({ minusculas: 'abcdefghijkmnopqrstuvwxyz', maiusculas: 'ABCDEFGHJKLMNPQRSTUVWXYZ', numeros: '23456789', simbolos: '!@#$%&*-_=+?' });

/** Uma senha nova, aleatória de verdade (crypto), com pelo menos um de cada grupo. */
function gerarSenha({ tamanho = 16, simbolos = true, aleatorio = crypto.randomInt } = {}) {
  const n = Math.min(64, Math.max(12, Math.floor(Number(tamanho) || 16)));
  const grupos = [GRUPOS.minusculas, GRUPOS.maiusculas, GRUPOS.numeros, ...(simbolos ? [GRUPOS.simbolos] : [])];
  const todos = grupos.join('');
  const out = grupos.map((g) => g[aleatorio(g.length)]);
  while (out.length < n) out.push(todos[aleatorio(todos.length)]);
  for (let i = out.length - 1; i > 0; i--) {
    const j = aleatorio(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out.join('');
}

const DICAS_SENHA = Object.freeze([
  'Uma senha diferente para cada conta importante (e-mail, banco, WhatsApp): quando um site vaza, as outras ficam seguras.',
  'O e-mail é a conta mais importante: quem entra nele troca a senha de todas as outras.',
  'Ligue a verificação em duas etapas no e-mail, no banco e no WhatsApp.',
  'Um gerenciador de senhas (o do Google, que já vem no Android, ou o Bitwarden) guarda e cria senhas fortes por você.',
]);

module.exports = { COMUNS, GRUPOS, DICAS_SENHA, semEnfeite, sequencias, forcaDaSenha, tempoParaAdivinhar, vezesVazada, gerarSenha };

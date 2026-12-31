// src/telefoneCommands.js (v0.55.0) — "gemini-code telefone ...": WhatsApp, ligação, SMS, e-mail e agenda pelo terminal.
// A mesma lógica da ferramenta (src/tools/telefoneTools.js). Aqui a pessoa acabou de digitar o que quer, então abrir o
// app não pergunta de novo; o que sai direto (--direto) pergunta sempre.
'use strict';

const fs = require('fs');

const L = (nivel, texto) => ({ nivel, texto });
const existe = (f) => { try { return fs.statSync(f).isFile(); } catch { return false; } };

const AJUDA = [
  'Uso: gemini-code telefone whatsapp NUMERO "mensagem"        abre a conversa do WhatsApp com a mensagem pronta (você toca em enviar)',
  '     gemini-code telefone whatsapp --contato NOME "mensagem"  procura o nome na agenda do celular',
  '     gemini-code telefone ligar NUMERO [--direto]            abre o discador; --direto liga na hora (celular; pergunta antes)',
  '     gemini-code telefone sms NUMERO "texto" [--direto]      abre o app de mensagens; --direto envia na hora (pergunta antes)',
  '     gemini-code telefone email ENDERECO "assunto" "texto"   abre o e-mail preenchido (você toca em enviar)',
  '     gemini-code telefone contatos NOME                      procura na agenda do celular',
  '     gemini-code telefone compartilhar ARQUIVO | "texto"     a folha de compartilhar do Android (você escolhe o app e envia)',
  '',
  'O número vai com DDD (11 91234-5678) ou com +país. No lugar do NUMERO vale --contato NOME (celular, com o app Termux:API).',
  'O WhatsApp não deixa um programa enviar sozinho: a mensagem fica pronta e você toca em enviar. Emergência e 0800 só pelo discador.',
  '     gemini-code telefone aliado                             cria a aliada "secretaria" (pelo chat, pela voz e pelo site)',
  'Num aliado seu: gemini-code aliados criar NOME --ferramentas telefone (o preset "secretaria" tem o telefone e o Google; o "central", o telefone e o resto).',
];

/** @returns {Promise<{ linhas: {nivel: string, texto: string}[], codigo: number }>} */
async function executar(args = [], deps = {}) {
  const realizar = deps.realizar || ((a, o) => require('./tools/telefoneTools').realizar(a, o));
  const [sub, ...resto] = args;
  if (!sub || ['ajuda', 'help', '--help'].includes(sub)) return { linhas: AJUDA.map((t) => L('texto', t)), codigo: 0 };
  if (sub === 'aliado') {
    const t = require('./telefone');
    const aliados = deps.aliados || require('./personalAgents').defaultStore;
    if (aliados.existe('secretaria')) {
      // v0.68.0: a criada antes desta versão não tem o Google; trocar as ferramentas é escolha da pessoa
      let semGoogle = false;
      try { const atual = aliados.obter('secretaria'); semGoogle = Array.isArray(atual.tools) && !atual.tools.includes('google'); } catch { /* sem detalhes: só avisa */ }
      return {
        linhas: [L('dim', 'A aliada "secretaria" já existe. Pelo site: gemini-code site --abrir e escolha "secretaria" no topo (ou: gemini-code aliados chat secretaria).'),
          ...(semGoogle ? [L('dica', 'Para ela ler também o Google (a agenda, os e-mails e as tarefas, perguntando antes): gemini-code aliados editar secretaria --ferramentas secretaria')] : [])],
        codigo: 0,
      };
    }
    aliados.criar({
      name: 'secretaria', description: 'mensagens, ligações e o Google: WhatsApp com a mensagem pronta, ligar, SMS, e-mail, os contatos, a agenda e os e-mails',
      instructions: t.INSTRUCOES_SECRETARIA, tools: 'secretaria', memory: 'confirmar', starters: [...t.INICIADORES_SECRETARIA],
    });
    return { linhas: [L('ok', 'Aliada "secretaria" criada.'), L('dim', 'Pelo site: gemini-code site --abrir e escolha "secretaria" no topo (com o microfone: "manda um WhatsApp para a minha mãe dizendo que chego às 8"). No terminal: gemini-code aliados chat secretaria')], codigo: 0 };
  }
  const flags = { direto: false, contato: undefined };
  const livres = [];
  for (let i = 0; i < resto.length; i++) {
    if (resto[i] === '--direto') flags.direto = true;
    else if (resto[i] === '--contato') {
      if (i + 1 >= resto.length || resto[i + 1].startsWith('--')) return { linhas: [L('erro', 'Erro: --contato precisa de um nome.')], codigo: 1 };
      flags.contato = resto[++i];
    } else if (resto[i].startsWith('--')) return { linhas: [L('erro', `Erro: opção desconhecida ${resto[i].slice(0, 30)}. Veja: gemini-code telefone ajuda`)], codigo: 1 };
    else livres.push(resto[i]);
  }
  // com --contato, o primeiro texto livre já é a mensagem
  const numero = flags.contato === undefined ? livres.shift() : undefined;
  let a;
  switch (sub) {
    case 'whatsapp': case 'zap': case 'wpp': a = { acao: 'whatsapp', numero, contato: flags.contato, texto: livres.join(' ') }; break;
    case 'ligar': case 'ligacao': a = { acao: 'ligar', numero, contato: flags.contato, direto: flags.direto }; break;
    case 'sms': a = { acao: 'sms', numero, contato: flags.contato, texto: livres.join(' '), direto: flags.direto }; break;
    case 'email': a = { acao: 'email', para: numero, assunto: livres[0] || '', texto: livres.slice(1).join(' ') }; break;
    case 'compartilhar': {
      const oQue = [numero, ...livres].filter(Boolean).join(' ');
      // o nome de um arquivo (existe, ou tem cara de caminho: sem espaço e com extensão ou barra) ou um texto
      const arquivo = oQue && (existe(oQue) || (!/\s|^https?:/i.test(oQue) && /[\\/]|\.[a-z0-9]{2,5}$/i.test(oQue)));
      a = arquivo ? { acao: 'compartilhar', arquivo: oQue } : { acao: 'compartilhar', texto: oQue };
      break;
    }
    case 'contatos': case 'contato': a = { acao: 'contatos', busca: [numero, ...livres].filter(Boolean).join(' ') }; break;
    default: return { linhas: [L('erro', `Erro: "${String(sub).slice(0, 30)}" não é um comando do telefone. Veja: gemini-code telefone ajuda`)], codigo: 1 };
  }
  const texto = String(await realizar(a, { confirmarLinks: false }));
  const ruim = /^(Erro|Bloqueado)/.test(texto);
  const linhas = texto.split('\n').filter((l) => !/^\[.*\]$/.test(l.trim())).map((l) => L(ruim ? 'erro' : 'texto', l));
  return { linhas, codigo: ruim ? 1 : 0 };
}

module.exports = { executar, AJUDA };

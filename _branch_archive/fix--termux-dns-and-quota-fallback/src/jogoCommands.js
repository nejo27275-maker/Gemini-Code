// src/jogoCommands.js (v0.55.0) — "gemini-code jogo ...": o video game pelo terminal (RetroArch, botões de controle
// no Android, ligar pela rede) e o cadastro dos endereços, que só o dono faz (o agente não grava no config).
'use strict';

const L = (nivel, texto) => ({ nivel, texto });

const AJUDA = [
  'Uso: gemini-code jogo status                               o que está rodando no RetroArch (o emulador)',
  '     gemini-code jogo retroarch COMANDO                     pausar, continuar, salvar, carregar, slot_mais, slot_menos, reiniciar,',
  '                                                           rapido, lento, quadro, print, mudo, volume+, volume-, menu, tela_cheia,',
  '                                                           fechar_jogo, sair, disco_ejetar, disco_proximo, disco_anterior',
  '     gemini-code jogo retroarch mensagem "texto"            mostra o texto na tela do jogo',
  '     gemini-code jogo retroarch endereco [IP[:PORTA]|padrao]   onde está o RetroArch (padrão: este aparelho, porta 55355)',
  '     gemini-code jogo controle a a baixo start [--segurar] [--pausa 120] [--repetir 2] [--alvo IP:PORTA]',
  '                                                           aperta os botões de um controle num aparelho Android (pelo adb)',
  '     gemini-code jogo ligar NOME                            liga pela rede um PC/aparelho cadastrado (Wake-on-LAN)',
  '     gemini-code jogo aparelho add NOME MAC [BROADCAST]     cadastra (o MAC fica nas configurações de rede do aparelho)',
  '     gemini-code jogo aparelho listar | remover NOME',
  '',
  'RetroArch: ligue nele Configurações › Rede › Comandos de Rede. Botões do controle: a, b, x, y, l1, r1, l2, r2, l3, r3, start, select,',
  'home, cima, baixo, esquerda, direita, centro (também lb/rb/lt/rt e cruz/bola/quadrado/triangulo).',
  'PlayStation, Xbox e Switch não têm um jeito aberto de receber comandos pela rede: esses não dá para controlar por aqui.',
  '     gemini-code jogo aliado                                cria o aliado "gamer" (pelo chat, pela voz e pelo site)',
  'Num aliado seu: gemini-code aliados criar NOME --ferramentas jogo (ou o preset "central", que tem tudo).',
];

/** @returns {Promise<{ linhas: {nivel: string, texto: string}[], codigo: number }>} */
async function executar(args = [], deps = {}) {
  const jogo = require('./jogo');
  const realizar = deps.realizar || ((a, o) => require('./tools/jogoTools').realizar(a, o));
  const loadConfig = deps.loadConfig || (() => require('./config').loadConfig());
  const saveConfig = deps.saveConfig || ((p) => require('./config').saveConfig(p));
  const ok = (...linhas) => ({ linhas, codigo: 0 });
  const falha = (texto) => ({ linhas: [L('erro', `Erro: ${texto}`)], codigo: 1 });
  const daFerramenta = async (a) => {
    const texto = String(await realizar(a, { confirmar: false }));
    const ruim = /^(Erro|Bloqueado)/.test(texto);
    return { linhas: texto.split('\n').map((l) => L(ruim ? 'erro' : 'texto', l)), codigo: ruim ? 1 : 0 };
  };
  const [sub, ...resto] = args;
  if (!sub || ['ajuda', 'help', '--help'].includes(sub)) return { linhas: AJUDA.map((t) => L('texto', t)), codigo: 0 };
  try {
    switch (sub) {
      case 'aliado': {
        const aliados = deps.aliados || require('./personalAgents').defaultStore;
        if (aliados.existe('gamer')) return ok(L('dim', 'O aliado "gamer" já existe. Pelo site: gemini-code site --abrir e escolha "gamer" no topo (ou: gemini-code aliados chat gamer).'));
        aliados.criar({
          name: 'gamer', description: 'controle de voz do video game: RetroArch (pausar, salvar, status), botões no Android e ligar o PC pela rede',
          instructions: jogo.INSTRUCOES_GAMER, tools: 'jogo', memory: 'confirmar', starters: [...jogo.INICIADORES_GAMER],
        });
        return ok(L('ok', 'Aliado "gamer" criado.'), L('dim', 'Pelo site, com a voz: gemini-code site --aliado gamer --voz --abrir ("pausa o jogo", "salva", "o que está rodando?"). No terminal: gemini-code aliados chat gamer'));
      }
      case 'status': return daFerramenta({ acao: 'status' });
      case 'retroarch': {
        const [comando, ...mais] = resto;
        if (!comando) return falha('diga o comando (ex.: gemini-code jogo retroarch pausar). Veja: gemini-code jogo ajuda');
        if (comando === 'endereco' || comando === 'endereço') {
          if (!mais.length) { const e = jogo.enderecoDoConfig(loadConfig()); return ok(L('texto', `RetroArch em ${e.host}:${e.porta}. Para mudar: gemini-code jogo retroarch endereco IP[:PORTA]`)); }
          if (['padrao', 'padrão'].includes(mais[0])) { saveConfig({ jogoRetroarch: undefined }); return ok(L('ok', `RetroArch: voltou para o padrão (${jogo.RETROARCH_PADRAO}, este aparelho).`)); }
          const e = jogo.lerEndereco(mais[0]);
          saveConfig({ jogoRetroarch: `${e.host}:${e.porta}` });
          return ok(L('ok', `RetroArch: ${e.host}:${e.porta}. Teste com: gemini-code jogo status`), L('dim', jogo.LIGAR_COMANDOS));
        }
        return daFerramenta({ acao: 'retroarch', comando, texto: mais.join(' ') });
      }
      case 'controle': {
        const a = { acao: 'controle', botoes: [] };
        for (let i = 0; i < resto.length; i++) {
          const x = resto[i];
          if (x === '--segurar') a.segurar = true;
          else if (['--pausa', '--repetir', '--alvo'].includes(x)) {
            if (i + 1 >= resto.length || resto[i + 1].startsWith('--')) return falha(`${x} precisa de um valor.`);
            const v = resto[++i];
            if (x === '--alvo') a.alvo = v;
            else if (!/^\d{1,4}$/.test(v)) return falha(`${x} precisa de um número.`);
            else if (x === '--pausa') a.pausaMs = Number(v);
            else a.repetir = Number(v);
          } else if (x.startsWith('--')) return falha(`opção desconhecida ${x.slice(0, 30)}.`);
          else a.botoes.push(x);
        }
        return daFerramenta(a);
      }
      case 'ligar': return daFerramenta({ acao: 'ligar', aparelho: resto[0] });
      case 'aparelho': case 'aparelhos': {
        const [op, nomeBruto, macBruto, broadcast] = resto;
        const cfg = loadConfig();
        const lista = jogo.aparelhosDoConfig(cfg);
        if (!op || op === 'listar' || op === 'list') {
          return ok(...(lista.length ? lista.map((x) => L('texto', `${x.nome}  ${x.mac}${x.broadcast ? `  (rede ${x.broadcast})` : ''}`)) : [L('dim', 'Nenhum aparelho cadastrado. Cadastre com: gemini-code jogo aparelho add NOME MAC')]));
        }
        const nome = String(nomeBruto || '').toLowerCase();
        if (!jogo.NOME_APARELHO_OK.test(nome)) return falha('dê um nome simples ao aparelho (letras minúsculas, números, - e _; ex.: pc-gamer).');
        const atuais = cfg && typeof cfg.jogoAparelhos === 'object' && cfg.jogoAparelhos ? { ...cfg.jogoAparelhos } : {};
        if (op === 'add' || op === 'adicionar') {
          const mac = jogo.lerMac(macBruto);
          if (broadcast !== undefined && !jogo.ipDaRede(broadcast)) return falha('o endereço da rede (broadcast) precisa ser um IP da sua rede, ex.: 192.168.0.255.');
          if (!atuais[nome] && Object.keys(atuais).length >= 20) return falha('são no máximo 20 aparelhos.');
          atuais[nome] = { mac, ...(broadcast ? { broadcast } : {}) };
          saveConfig({ jogoAparelhos: atuais });
          return ok(L('ok', `Aparelho "${nome}" cadastrado (${mac}). Para ligar: gemini-code jogo ligar ${nome}`), L('dim', 'O aparelho precisa aceitar ligar pela rede (Wake-on-LAN ligado na BIOS/sistema; por cabo funciona melhor que por Wi-Fi).'));
        }
        if (op === 'remover' || op === 'rm') {
          if (!atuais[nome]) return falha(`não há um aparelho "${nome}" cadastrado.`);
          delete atuais[nome];
          saveConfig({ jogoAparelhos: Object.keys(atuais).length ? atuais : undefined });
          return ok(L('ok', `Aparelho "${nome}" removido.`));
        }
        return falha('use: gemini-code jogo aparelho add NOME MAC | listar | remover NOME');
      }
      default: return falha(`"${String(sub).slice(0, 30)}" não é um comando do jogo. Veja: gemini-code jogo ajuda`);
    }
  } catch (e) {
    return falha(e && e.deUso ? e.message : String((e && e.message) || e).slice(0, 200));
  }
}

module.exports = { executar, AJUDA };

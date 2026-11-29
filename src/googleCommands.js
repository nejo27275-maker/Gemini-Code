// src/googleCommands.js (v0.68.0) — "gemini-code google ...": configurar o cliente OAuth (o JSON que o Google Cloud
// baixa, ou o ID e a chave digitados, a chave sem aparecer), entrar pelo navegador, ver o status, sair (revoga no
// Google), e ler pelo terminal: e-mails, um e-mail, a agenda, as tarefas; e abrir um evento novo no Google Agenda.
'use strict';

const fs = require('fs');
const path = require('path');

const L = (nivel, texto) => ({ nivel, texto });

const AJUDA = [
  'Google — o Gmail, a Agenda, as Tarefas e (se você pedir) o Drive, só para ler (o evento novo abre no Google Agenda e você salva):',
  '  gemini-code google configurar ARQUIVO.json     o cliente OAuth que você criou no Google Cloud (passo a passo: docs/GOOGLE.md)',
  '  gemini-code google entrar [--drive] [--so gmail,agenda,tarefas,drive]   abre o Google no navegador para você autorizar',
  '                                                 (--drive: também o Google Drive, para ler os seus arquivos)',
  '  gemini-code google status | sair               o que está conectado | desconectar (revoga no Google)',
  '  gemini-code google hoje | amanha               o resumo do dia: a agenda, as tarefas que vencem e os e-mails não lidos',
  '  gemini-code google emails [BUSCA] [--nao-lidas] [--max 10]   ex.: emails from:banco   ou   emails --nao-lidas',
  '  gemini-code google email ID                    um e-mail inteiro (o id aparece na busca)',
  '  gemini-code google agenda [hoje|amanha|semana|mes] [--de 25/11 --ate 30/11] [--busca dentista]',
  '  gemini-code google evento "Dentista" --inicio "25/11 15h" [--minutos 60 | --fim "25/11 16h"] [--local "..."]',
  '  gemini-code google tarefas',
  '  gemini-code google arquivos [BUSCA] [--max 10]   o Google Drive: a busca, ou os modificados por último',
  '  gemini-code google arquivo ID                  um arquivo do Drive como texto (documento, planilha, apresentação, texto)',
  '  No chat (e no site), ligue o plugin "Google" e peça: "tenho e-mail do banco?", "o que tenho amanhã?".',
];

const COM_VALOR = new Set(['so', 'max', 'de', 'ate', 'busca', 'inicio', 'fim', 'minutos', 'local', 'detalhes', 'periodo']);
const SEM_VALOR = new Set(['nao-lidas', 'drive']);

function lerFlags(itens) {
  const flags = { _: [] };
  for (let i = 0; i < itens.length; i++) {
    const it = String(itens[i]);
    if (!it.startsWith('--')) { flags._.push(it); continue; }
    const nome = it.slice(2);
    if (SEM_VALOR.has(nome)) { flags[nome] = true; continue; }
    if (!COM_VALOR.has(nome)) throw new Error(`opção desconhecida: ${it}`);
    if (i + 1 >= itens.length) throw new Error(`falta o valor de ${it}`);
    flags[nome] = String(itens[++i]);
  }
  return flags;
}

/** No terminal, sem as marcas de "conteúdo de terceiros" (elas são para o modelo de IA). */
const paraPessoa = (t) => String(t).split('\n').filter((l) => !/^\[(CONTEÚDO DE E-MAILS|AGENDA DO USUÁRIO|TAREFAS DO USUÁRIO|ARQUIVOS DO GOOGLE DRIVE|fim d)/.test(l)).join('\n');

/**
 * @param {string[]} args depois de "google"
 * @param {{ conta?, abrirUrl?, perguntarSegredos?, cwd?, fetchFn? }} deps
 */
async function executar(args, deps = {}) {
  const [sub, ...resto] = args;
  const ok = (...linhas) => ({ linhas, codigo: 0 });
  const falha = (texto) => ({ linhas: [L('erro', texto)], codigo: 1 });
  if (!sub || ['ajuda', 'help', '--help'].includes(sub)) return ok(...AJUDA.map((t) => L('texto', t)));
  const { paraTerminal } = require('./ui/textoSeguro');
  const C = require('./google/conta');
  const S = require('./google/servicos');
  const conta = deps.conta || C.criarConta();
  const linhasDe = (texto) => paraPessoa(texto).split('\n').map((t) => L('texto', paraTerminal(t)));
  const api = () => S.criarApi(conta, deps.fetchFn ? { fetchFn: deps.fetchFn } : {});
  try {
    const f = lerFlags(resto);
    switch (sub) {
      case 'configurar': {
        let cliente;
        if (f._.length) {
          const arq = path.resolve(deps.cwd || process.cwd(), f._[0]);
          let st;
          try { st = fs.statSync(arq); } catch { return falha(`não encontrei ${paraTerminal(f._[0])}.`); }
          if (!st.isFile() || st.size > 64 * 1024) return falha('esse arquivo não parece o JSON do cliente OAuth (um arquivo pequeno, "client_secret_....json").');
          cliente = C.lerCliente(fs.readFileSync(arq, 'utf8'));
        } else {
          const perguntar = deps.perguntarSegredos || require('./ui/prompt').perguntarSegredos;
          const [id, segredo] = await perguntar([{ pergunta: 'ID do cliente (termina em .apps.googleusercontent.com): ', visivel: true }, 'Chave secreta do cliente (não aparece ao digitar): ']);
          if (!id || !segredo) return falha('nada configurado (faltou o ID ou a chave).');
          cliente = C.validarCliente({ id, segredo });
        }
        const r = conta.configurar(cliente);
        return ok(L('ok', `Cliente do Google configurado (${cliente.id.slice(0, 12)}…).`),
          ...(r.mudou ? [L('dim', 'Era outro cliente: a entrada anterior saiu.')] : []),
          L('dica', 'Agora: gemini-code google entrar. A chave já está guardada num lugar protegido: você pode apagar o arquivo baixado.'));
      }
      case 'entrar': {
        // v0.71.0: --drive acrescenta o Drive (aos de sempre, ou aos do --so); sem nada, os mesmos da última vez
        let servicos = f.so ? C.lerServicos(f.so) : undefined;
        if (f.drive === true) servicos = [...new Set([...(servicos || C.PADRAO), 'drive'])];
        const abrir = deps.abrirUrl || ((u) => require('./abrir').abrir(u));
        const avisos = [];
        const r = await conta.entrar({
          servicos,
          abrirUrl: abrir,
          avisar: (url) => {
            const linhas = ['Abrindo o Google no navegador para você autorizar (só leitura):', `  ${url}`, 'Se não abrir sozinho, copie o endereço acima no navegador DESTE aparelho. Esperando até 5 minutos…'];
            if (deps.avisar) deps.avisar(linhas); else for (const l of linhas) console.log(l);
          },
        });
        let email = '';
        if (r.servicos.includes('gmail')) {
          try { email = (await S.perfil(api())).email; conta.anotarConta(email); } catch { /* o e-mail é só para o status */ }
        }
        const nomes = r.servicos.map((s) => C.NOMES[s]);
        avisos.push(L('ok', `Conectado${email ? ` (${email})` : ''}: ${nomes.join(', ') || 'nenhum serviço'}.`));
        if (r.faltaram.length) avisos.push(L('aviso', `Você não marcou: ${r.faltaram.map((s) => C.NOMES[s]).join(', ')}. Para incluir, rode "gemini-code google entrar" de novo e marque.`));
        avisos.push(L('dim', 'No modo de teste do Google, a entrada vale 7 dias: depois, é só entrar de novo.'));
        return ok(...avisos);
      }
      case 'status': {
        const e = conta.estado();
        if (!e.configurado) return ok(L('texto', 'O Google não está configurado. Passo a passo: docs/GOOGLE.md (criar o cliente no Google Cloud, depois "gemini-code google configurar ARQUIVO.json" e "gemini-code google entrar").'));
        if (!e.conectado) return ok(L('texto', 'Cliente configurado; a conta não está conectada: gemini-code google entrar'));
        return ok(L('ok', `Conectado${e.conta ? ` (${paraTerminal(e.conta)})` : ''}: ${e.servicos.map((s) => C.NOMES[s]).join(', ')}.`), L('dim', `Desde ${e.desde.slice(0, 10).split('-').reverse().join('/')}.`));
      }
      case 'sair': {
        const r = await conta.sair();
        if (!r.tinha) return ok(L('texto', 'A conta Google já não estava conectada.'));
        return ok(L('ok', r.revogado ? 'Desconectado: o acesso foi revogado no Google e apagado daqui.' : 'Apagado daqui. Não deu para avisar o Google agora (sem rede?): tire o acesso também em myaccount.google.com/permissions.'));
      }
      case 'hoje':
      case 'amanha':
      case 'amanhã': {
        // v0.69.0: o mesmo resumo da notificação da manhã (todas as agendas marcadas; dos e-mails, só o número)
        const e = conta.estado();
        if (!e.conectado) return falha('a conta Google não está conectada: gemini-code google entrar');
        const r = await S.resumoDoDia(api(), { dia: sub === 'hoje' ? 'hoje' : 'amanha', tem: (s) => conta.tem(s) });
        const linhas = [L('ok', `${sub === 'hoje' ? 'Hoje' : 'Amanhã'}:`)];
        if (conta.tem('agenda') && !r.falhas.includes('agenda')) {
          if (!r.eventos.length) linhas.push(L('texto', '  nada na agenda'));
          for (const ev of r.eventos) linhas.push(L(S.passou(ev, new Date()) ? 'dim' : 'texto', `  ${paraTerminal(S.quandoDoEvento(ev))}  ${paraTerminal(ev.titulo)}${ev.local ? ` (${paraTerminal(ev.local)})` : ''}${ev.agenda ? ` [${paraTerminal(ev.agenda)}]` : ''}`));
        }
        for (const t of r.tarefas) {
          const sit = S.situacaoDaTarefa(t, new Date());
          linhas.push(L(sit === 'atrasada' ? 'aviso' : 'texto', `  tarefa${sit === 'atrasada' ? ' ATRASADA' : ''}: ${paraTerminal(t.titulo)} (até ${t.prazo.split('-').reverse().join('/')})`));
        }
        if (r.naoLidos !== null) linhas.push(L('texto', `  ${r.naoLidos} e-mail${r.naoLidos === 1 ? '' : 's'} não lido${r.naoLidos === 1 ? '' : 's'} (gemini-code google emails --nao-lidas)`));
        if (r.falhas.length) linhas.push(L('aviso', `  não consegui ler: ${r.falhas.join(', ')}`));
        return ok(...linhas);
      }
      case 'emails': {
        const busca = f._.join(' ');
        return ok(...linhasDe(S.textoDosEmails(await S.buscarEmails(api(), { busca, max: f.max, naoLidos: f['nao-lidas'] === true }), { busca })));
      }
      case 'email': {
        if (f._.length !== 1) return falha('uso: gemini-code google email ID (o id aparece em "gemini-code google emails").');
        const m = await S.lerEmail(api(), f._[0]);
        return ok(...linhasDe(S.textoDoEmail(m)), L('dim', `Abrir no Gmail: ${S.linkDoEmail(m.id)}`));
      }
      case 'agenda': {
        if (f._.length > 1) return falha('uso: gemini-code google agenda [hoje|amanha|semana|mes]');
        return ok(...linhasDe(S.textoDaAgenda(await S.eventos(api(), { periodo: f._[0] || f.periodo, de: f.de, ate: f.ate, busca: f.busca, max: f.max }))));
      }
      case 'tarefas':
        return ok(...linhasDe(S.textoDasTarefas(await S.tarefas(api()))));
      case 'arquivos': {
        if (!conta.tem('drive')) return falha('a entrada no Google não inclui o Drive: gemini-code google entrar --drive');
        const busca = f._.join(' ');
        return ok(...linhasDe(S.textoDosArquivos(await S.arquivos(api(), { busca, max: f.max }), { busca })));
      }
      case 'arquivo': {
        if (f._.length !== 1) return falha('uso: gemini-code google arquivo ID (o id aparece em "gemini-code google arquivos").');
        if (!conta.tem('drive')) return falha('a entrada no Google não inclui o Drive: gemini-code google entrar --drive');
        const arq = await S.lerArquivo(api(), f._[0]);
        return ok(...linhasDe(S.textoDoArquivo(arq)), ...(arq.link ? [L('dim', `Abrir no Drive: ${arq.link}`)] : []));
      }
      case 'evento': {
        if (!f._.length) return falha('uso: gemini-code google evento "Título" --inicio "25/11 15h" [--minutos 60]');
        const { url, resumo } = S.linkNovoEvento({ titulo: f._.join(' '), inicio: f.inicio, fim: f.fim, minutos: f.minutos, local: f.local, detalhes: f.detalhes });
        const abriu = await (deps.abrirUrl || ((u) => require('./abrir').abrir(u)))(url);
        return ok(L('ok', `${abriu ? 'Abri' : 'Abra'} o Google Agenda com: ${paraTerminal(resumo)}`), L('dim', abriu ? 'Toque em Salvar para criar o evento.' : `Link: ${url}`));
      }
      default:
        return falha(`não conheço "google ${paraTerminal(String(sub))}". Veja: gemini-code google ajuda`);
    }
  } catch (e) {
    return falha(paraTerminal(String(e && e.message ? e.message : e)));
  }
}

module.exports = { executar, AJUDA, paraPessoa };

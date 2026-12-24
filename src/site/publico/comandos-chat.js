'use strict';
(function (raiz, fabrica) {
  const api = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (raiz) raiz.GeminiComandosChat = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : null), function () {
  const CHAT_HELP = `
Comandos disponíveis no chat:
  /help (ou /ajuda)  mostra esta lista
  /clear             zera o histórico da conversa atual
  /nova              começa uma conversa nova (também depois de a IA encerrar uma conversa em que foi ofendida)
  /modelos [BUSCA]   todos os modelos de resposta das suas chaves, com números (ex.: /modelos flash);
                     /modelos normal N ou /modelos ultra N troca quem responde (o número, um pedaço do nome ou auto)
  /model NOME        troca o modelo só nesta conversa (ex.: /model hydrogen usa o ID Hydrogen que a sua chave listar)
  /ia [ID [MODELO]]  as outras IAs (Claude, GPT, DeepSeek, OpenRouter, Groq, Mistral, Grok): sem nada, a lista;
                     /ia claude usa o Claude nesta conversa; /ia auto volta ao do config (a chave: gemini-code ia chave ID)
  /codeia            usa o code-ia (modelo próprio, local, sem internet)
  /ensinar P :: R    ensina o code-ia na hora (pergunta :: resposta); mesma pergunta de novo substitui
  /local             força o modelo local (Ollama) a partir de agora
  /cloud             força a nuvem (o Gemini, ou a IA de gemini-code ia nuvem) a partir de agora
  /auto              volta a deixar o config decidir (provider)
  /save [nome]       salva o histórico atual em arquivo e na sessão persistente
  /session list      lista sessões persistentes
  /session new [nome] inicia uma nova sessão
  /session use ID    retoma uma sessão existente
  /session rename NOME renomeia a sessão atual
  /ciencia pergunta  modo ciência: explica em formato fixo (números, comparação, dá para escapar?)
  /agenda dia N              o que está marcado nesse dia
  /agenda add texto --dia N  marca algo nesse dia (ou --data AAAA-MM-DD)
  /agenda listar             lista tudo que está marcado
  /projetos                  lista os projetos registrados (gemini-code projetos add "nome" fora do chat)
  /compact           resume a conversa antiga (sem custo) e mantém só as últimas mensagens inteiras
  /compact ia        o próprio modelo resume a conversa antiga (perde menos detalhe; custa 1 chamada)
  /imagem ARQ [texto] manda uma imagem (png/jpg/webp/gif) junto com a pergunta
  /foto [texto]      tira foto com a câmera do celular (Termux:API) e manda ao agente
  /tarefas           mostra a lista de tarefas que o agente está seguindo (todo_write)
  /ensinados         lista os conhecimentos e ensinamentos salvos no code-ia
  /esquecer          gerencia o que deve ser esquecido da memória/conhecimento salvo
  /todo              mostra as tarefas pendentes do agente (todo_write)
  /rewind [N|lista]  desfaz o que o agente gravou no(s) último(s) N turno(s) (como Ctrl+Z; --force sobrescreve o que você mudou depois)
  /snapshots         fotos automáticas do projeto (git escondido, inclui o que o shell mudou); /snapshots restaurar N volta à foto N
  /hooks             lista seus hooks (~/.gemini-code/hooks.json): comandos que rodam antes/depois das ferramentas
  /plano [pedido]    modo plano: o agente só lê e planeja (nada é gravado nem executado); /plano off cancela
  /aprovar [ajuste]  aprova o plano e deixa o agente executar
  /custo [zerar]     tokens gastos nesta sessão (reais, do Gemini), chamadas locais e limite; /custo zerar recomeça a contagem
  /passo [on|off]    aprovação passo a passo: mostra uma prévia e pergunta s/n/t antes de cada write_file/edit_file
  /ate-terminar [on|off]  modo até terminar: o agente continua sozinho até a tarefa estar feita (Ctrl+C ainda para)
  /ultra [on|off]         modo Ultra: o modelo mais forte da sua chave, pensando no máximo (mais lento, gasta mais cota)
  /rapido [on|off]        resposta rápida: a IA pensa menos antes de escrever e começa mais depressa (o Ultra vale mais)
  /melhorar [on|off]      deixa mais claro o pedido de criar algo antes de ir para a IA (o seu original vai junto e vale)
  /estudo [nível] [matéria]  modo de estudo: a IA vira um tutor (passo a passo, no seu nível, sem entregar a resposta
                     de cara; cartões, quiz e plano até a prova); /estudo off desliga, /estudo niveis lista os níveis
  /aprender          o que a IA aprendeu sozinha com você; /aprender que FRASE ensina, /aprender estudar ASSUNTO lê a
                     Wikipédia e se testa, /aprender desfazer volta atrás (tudo: /aprender ajuda)
  /conselho IDEIA    o Conselho: cinco conselheiros avaliam a ideia (cada um pela sua lente, sem ver os outros) e o
                     relator dá o veredito com nota; sem opções, pergunta o objetivo, o que você tem e para quem é
                     (ou: --objetivo negocio|pessoal|social|trabalho|outro, --tem ..., --para ...); o veredito fica na conversa
  /conselho de novo  avalia de novo com as mudanças que o último veredito sugeriu (você escolhe quais) e as suas
                     respostas às perguntas dele; um conselho novo, do zero, com a nota de antes ao lado
  /workflows         lista os workflows salvos que o agente pode acionar sozinho (run_workflow)
  /workflows rodar <nome> [var=valor ...]   roda um workflow direto, sem o modelo escolher
  /workflows validar <nome>                 confere o workflow sem rodar (erros e avisos)
  /workflows ver <nome>                     resumo dos passos, opções e variáveis de um workflow
  /workflows exemplos                       lista os workflows de exemplo que vêm no projeto
  /workflows instalar <exemplo> [--forcar]  copia um exemplo para a sua pasta de workflows (sem mexer em arquivo)
  /workflows novo <nome>                    cria um esqueleto válido para você editar
  /workflows criar <nome> <pedido>          a IA escreve um RASCUNHO do workflow (fora de uso até você aprovar)
  /workflows rascunhos | aprovar <nome> | descartar <nome>   revisar, ativar ou jogar fora um rascunho
  /workflows historico [nome] [--erros]     últimas execuções: resultado, passos, tokens e duração (--erros: só as que falharam)
  /workflows resumo [nome]                  por workflow: % de sucesso, média de tokens/tempo, passo que mais falha
  /workflows retomar <nome>                 continua um workflow que falhou no meio, sem refazer os passos que deram certo
  /workflows limpar historico|<nome>        apaga o histórico, ou descarta a execução interrompida de um workflow
  /commands          lista seus comandos de barra (.md em .gemini-code/commands ou ~/.gemini-code/commands)
  /aliados           lista seus aliados (agentes pessoais; crie com: gemini-code aliados criar NOME --ia "...")
  /aliado NOME       a conversa passa a ser com esse aliado (instruções, memória e conhecimento dele); /aliado off volta
  @NOME mensagem     manda só esta mensagem para o aliado NOME
  /memoria [esquecer ID]   o que o aliado ativo guardou sobre você
  Ctrl+C             para a resposta em andamento (e o comando que ela estiver rodando); no "você>", apaga o que
                     você digitou, e com a linha vazia sai (Ctrl+D também sai)
`;
  function listar() {
    const encontrados = new Map();
    for (const linha of CHAT_HELP.split(/\r?\n/)) {
      const m = /^\s{2}(\/[a-z0-9][\w-]*)(.*)$/i.exec(linha);
      if (!m) continue;
      const comando = m[1].toLowerCase();
      if (encontrados.has(comando)) continue;
      const resto = m[2].replace(/\s*\(ou \/[a-z0-9_-]+\)/ig, '');
      const partes = /^\s*(.*?)\s{2,}(.+)$/.exec(resto);
      const uso = partes ? partes[1].trim() : resto.trim();
      const descricao = partes ? partes[2].trim() : '';
      const item = Object.freeze({ comando, uso, descricao });
      encontrados.set(comando, item);
      const alias = /\(ou (\/[a-z0-9_-]+)\)/i.exec(m[2]);
      if (alias && !encontrados.has(alias[1].toLowerCase())) {
        const nomeAlias = alias[1].toLowerCase();
        encontrados.set(nomeAlias, Object.freeze({ comando: nomeAlias, uso: '', descricao }));
      }
    }
    return Array.from(encontrados.values());
  }
  function filtrar(entrada, limite = 12) {
    const texto = String(entrada || '').toLowerCase();
    const m = /^\/([a-z0-9_-]*)$/.exec(texto);
    if (!m) return [];
    return listar().filter((item) => item.comando.slice(1).startsWith(m[1])).slice(0, Math.max(0, limite));
  }
  /** Quantas letras é preciso trocar, tirar ou pôr para um texto virar o outro. */
  function distancia(a, b) {
    let ant = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const atual = [i];
      for (let j = 1; j <= b.length; j++) atual[j] = Math.min(ant[j] + 1, atual[j - 1] + 1, ant[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      ant = atual;
    }
    return ant[b.length];
  }
  /** v0.107.0: o comando mais parecido com o digitado, se for bem parecido, ou null (o terminal e a página); `mais`: os da pessoa. */
  function parecido(digitado, mais = []) {
    const d = String(digitado || '').toLowerCase().slice(0, 40);
    let melhor = null;
    let menor = Infinity;
    for (const n of new Set([...listar().map((item) => item.comando), ...mais])) {
      const dist = distancia(d, n);
      if (dist < menor) { menor = dist; melhor = n; }
    }
    return melhor && menor <= (d.length <= 5 ? 1 : 2) ? melhor : null;
  }
  return Object.freeze({ CHAT_HELP, listar, filtrar, distancia, parecido });
});

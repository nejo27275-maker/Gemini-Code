'use strict';
// src/aliadosProntos.js (v0.110.0) — os aliados que o gemini-code já traz prontos (o professor, o treinador, a secretária...).
// No terminal, cada um nasce do comando do assunto dele ("gemini-code estudo aliado", "gemini-code futebol aliado"...);
// aqui estão os mesmos textos numa lista só, para a página Aliados da versão web criar com um toque. Nada aqui grava.

/** Os aliados prontos: [{ name, description, instructions, starters, tools, memory }], no formato de src/personalAgents.js. */
function aliadosProntos() {
  const estudo = require('./estudoCommands');
  const biblia = require('./bibliaCommands');
  const xadrez = require('./xadrezCommands');
  const design = require('./designCommands');
  const futebol = require('./futebol');
  const saude = require('./saude');
  const telefone = require('./telefone');
  const redes = require('./redes');
  const desafios = require('./desafios');
  const reversa = require('./reversa');
  const jogo = require('./jogo');
  const guardiao = require('./protecao/guardiao');
  const pronto = (name, tools, description, instructions, starters) => ({ name, description, instructions, starters: [...starters].slice(0, 6), tools, memory: 'confirmar' });
  return [
    pronto('professor', 'estudo', 'professor particular: explica passo a passo no seu nível, faz cartões de revisão, quizzes e o plano até a prova', estudo.INSTRUCOES_PROFESSOR, estudo.INICIADORES_PROFESSOR),
    pronto('treinador', 'futebol', 'treinador de futebol de elite: treinos, semana até o jogo, carga, prancheta e análise de vídeo', futebol.INSTRUCOES_TREINADOR, futebol.INICIADORES),
    pronto('biblia', 'biblia', 'estudo bíblico: lê e explica a Bíblia, com respeito às tradições, e acompanha o plano de leitura', biblia.INSTRUCOES_BIBLIA, biblia.INICIADORES_BIBLIA),
    pronto('xadrez', 'xadrez', 'professor de xadrez: joga, analisa e ensina com o motor do gemini-code (nunca inventa um lance)', xadrez.INSTRUCOES_XADREZ, xadrez.INICIADORES_XADREZ),
    pronto('designer', 'design', 'cria e ajusta telas, posts e desenhos no criador de design, vendo o quadro', design.INSTRUCOES_DESIGNER, design.INICIADORES_DESIGNER),
    pronto('secretaria', 'secretaria', 'mensagens, ligações e o Google: WhatsApp com a mensagem pronta, ligar, SMS, e-mail, os contatos, a agenda e os e-mails', telefone.INSTRUCOES_SECRETARIA, telefone.INICIADORES_SECRETARIA),
    pronto('redes', 'redes', 'escreve, adapta e publica nas suas redes sociais (sempre pergunta antes)', redes.INSTRUCOES_ALIADO, ['Escreve um post sobre a promoção de sábado para o Bluesky e o Mastodon', 'O que me responderam esta semana?', 'Adapta este texto para o LinkedIn e para o X']),
    pronto('desafios', 'desafios', 'acompanha seus desafios: metas do dia, lembrete, sequência e post do progresso', desafios.INSTRUCOES_ALIADO, ['Quero começar um desafio de 30 dias de leitura', 'Como estou no meu desafio?', 'Fiz hoje! Posta meu progresso']),
    pronto('saude', 'saude', 'assistente de saúde pessoal (não é médico)', saude.INSTRUCOES_ALIADO, ['Minha pressão deu 13 por 8, está boa?', 'Como foi minha glicemia este mês?', 'Me ajuda a preparar perguntas para a consulta']),
    pronto('guardiao', 'protecao', 'protege o celular: apps perigosos, tela preta, golpes, links, Wi-Fi e anúncios/+18', guardiao.INSTRUCOES_GUARDIAO, guardiao.INICIADORES_GUARDIAO),
    pronto('analista', 'reversa', 'engenharia reversa só de leitura: o que um arquivo, programa ou APK é e o que ele pode fazer', reversa.INSTRUCOES_ANALISTA, reversa.INICIADORES_ANALISTA),
    pronto('gamer', 'jogo', 'controle de voz do video game: RetroArch (pausar, salvar, status), botões no Android e ligar o PC pela rede', jogo.INSTRUCOES_GAMER, jogo.INICIADORES_GAMER),
  ];
}

module.exports = { aliadosProntos };

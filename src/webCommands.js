'use strict';
// src/webCommands.js (v0.73.0) — "gemini-code webapp": a versão web do gemini-code, para qualquer navegador (sem Termux).
//   gemini-code webapp [--porta 8090] [--sem-abrir]   serve neste aparelho (só 127.0.0.1) e abre no navegador
//   gemini-code webapp exportar PASTA                 a pasta pronta para publicar de graça (Vercel, Netlify, Cloudflare, GitHub Pages)
// v0.88.0: a versão web é o site do celular. As mesmas páginas (src/site/publico): o chat (a página principal), o modo
// de estudo, o xadrez, o estúdio de música, o modo treino e o design, mais o criador de sites, a chave e os ajustes
// (src/web/publico/web.html). Não há servidor: o "servidor" das páginas é o próprio navegador (web-api.js), e a conversa
// vai direto para o Gemini, com a chave da própria pessoa (cifrada no aparelho, nunca mostrada de volta). Nada do celular
// (arquivos, comandos, adb, Google, automações) existe nela. v0.101.0: a Bíblia também (o mesmo código do celular, com
// a tradução que a pessoa escolhe, lida e cifrada no navegador).
const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');

const L = (nivel, texto) => ({ nivel, texto });
const RAIZ = __dirname;
const PUBLICO_WEB = path.join(RAIZ, 'web', 'publico');
const PUBLICO_SITE = path.join(RAIZ, 'site', 'publico');
const VERSAO = require('../package.json').version;

// A CSP de todas as páginas, na meta de cada uma (o GitHub Pages não manda cabeçalhos). O cabeçalho (_headers, vercel.json,
// o servidor deste aparelho) é a mesma mais o frame-ancestors, que a meta não aceita. A conversa só fala com o Gemini; o
// microfone é o do ditado e o da gravação do estúdio (media-src mediastream:); frame-src 'self' é a prévia do criador.
const CSP_PAGINA = [
  "default-src 'none'", "script-src 'self'", "style-src 'self'", "img-src 'self' data: blob:", "font-src 'self' data:",
  "media-src 'self' blob: mediastream:", 'connect-src https://generativelanguage.googleapis.com', "frame-src 'self'",
  "manifest-src 'self'", "worker-src 'self'", "base-uri 'none'", "form-action 'none'",
].join('; ');
const CSP_APP = `${CSP_PAGINA}; frame-ancestors 'none'`;
// v0.104.0: o modo VTuber é a única página que compila WebAssembly (o rastreador do rosto, servido do próprio site em
// /vtuber/mp/: "wasm-unsafe-eval" libera só compilar .wasm, nunca eval de texto), busca arquivos do próprio site e
// pode pedir a câmera
const CSP_VTUBER = CSP_PAGINA.replace("script-src 'self'", "script-src 'self' 'wasm-unsafe-eval'")
  .replace('connect-src https://generativelanguage.googleapis.com', "connect-src 'self' https://generativelanguage.googleapis.com");
const CSP_APP_VTUBER = `${CSP_VTUBER}; frame-ancestors 'none'`;
// v0.105.0: a voz ao vivo é a única página que abre um WebSocket (só com o Gemini, com um token de uso único) e que pode
// pedir o microfone, a câmera e a tela juntos
const CSP_AOVIVO = CSP_PAGINA.replace('connect-src https://generativelanguage.googleapis.com', 'connect-src https://generativelanguage.googleapis.com wss://generativelanguage.googleapis.com');
const CSP_APP_AOVIVO = `${CSP_AOVIVO}; frame-ancestors 'none'`;
// v0.105.0: Meu dia, Chaves e Automações leem o Google da pessoa (só leitura, com o acesso que ela deu no navegador) e a
// previsão do tempo (Open-Meteo); nenhuma outra página fala com esses endereços
const HOSTS_SERVICOS = 'https://api.open-meteo.com https://geocoding-api.open-meteo.com https://www.googleapis.com https://gmail.googleapis.com https://tasks.googleapis.com';
const CSP_SERVICOS = CSP_PAGINA.replace('connect-src https://generativelanguage.googleapis.com', `connect-src https://generativelanguage.googleapis.com ${HOSTS_SERVICOS}`);
const CSP_APP_SERVICOS = `${CSP_SERVICOS}; frame-ancestors 'none'`;
// v0.111.0: a Central fala só com o servidor do próprio site (api/gc-backend, as funções da Vercel); com o Google fala ele
const CSP_CENTRAL = CSP_PAGINA.replace('connect-src https://generativelanguage.googleapis.com', "connect-src 'self'");
const PAGINAS_SERVICOS = Object.freeze(['/dia', '/chaves', '/automacoes']);
// v0.105.0: as outras IAs (src/ias.js: só os endereços oficiais fixos da tabela) respondem no chat e no modo voz; a página
// Chaves confere a chave delas. Nenhuma outra página fala com essas empresas.
const HOSTS_IAS = [...new Set(Object.values(require('./ias').IAS).map((ia) => new URL(ia.base).origin))].join(' ');
// v0.107.0: aprender sozinha: o estudo lê a Wikipédia (só os dois endereços fixos do núcleo), no chat e na página dele
const HOSTS_WIKIPEDIA = Object.values(require('./site/publico/aprender-nucleo').WIKIS).join(' ');
// v0.114.0: a busca na internet (src/pesquisa.js) pergunta às fontes abertas direto do navegador, no chat, no modo voz e no widget
const PESQUISA = require('./pesquisa');
const HOSTS_PESQUISA = [...new Set(Object.values(PESQUISA.ENDERECOS))].filter((e) => !PESQUISA.SEM_SITE.includes(e) && !HOSTS_WIKIPEDIA.split(' ').includes(e)).join(' ');
// v0.105.0: e a ponte do aparelho no 127.0.0.1 (src/ponte.js), para a IA do chat usar as ferramentas de lá com o "sim"
// no terminal do aparelho
const PONTE_LOCAL = 'http://127.0.0.1:*';
const CSP_CHAT = CSP_PAGINA.replace('connect-src https://generativelanguage.googleapis.com', `connect-src https://generativelanguage.googleapis.com ${HOSTS_IAS} ${HOSTS_WIKIPEDIA} ${HOSTS_PESQUISA} ${PONTE_LOCAL}`);
const CSP_APP_CHAT = `${CSP_CHAT}; frame-ancestors 'none'`;
const CSP_CHAVES = CSP_SERVICOS.replace(HOSTS_SERVICOS, `${HOSTS_SERVICOS} ${HOSTS_IAS}`);
const CSP_APP_CHAVES = `${CSP_CHAVES}; frame-ancestors 'none'`;
const PAGINAS_CHAT = Object.freeze(['/', '/chat', '/voz']);
// v0.107.0: "O que eu aprendi" fala com quem responde no chat (o estudo e a prova) e com a Wikipédia
const CSP_APRENDIZADO = CSP_PAGINA.replace('connect-src https://generativelanguage.googleapis.com', `connect-src https://generativelanguage.googleapis.com ${HOSTS_IAS} ${HOSTS_WIKIPEDIA}`);
// v0.110.0: a página Aliados (a IA que escreve a configuração) fala com quem responde no chat, e com mais ninguém
const CSP_ALIADOS = CSP_PAGINA.replace('connect-src https://generativelanguage.googleapis.com', `connect-src https://generativelanguage.googleapis.com ${HOSTS_IAS}`);
// v0.107.0: a página que responde o widget do Android (só dentro do APK: src/appWeb.js) também (nem com a ponte do aparelho).
// v0.114.0: e com as fontes da busca ("quanto está o dólar?" na tela inicial)
const CSP_WIDGET = CSP_PAGINA.replace('connect-src https://generativelanguage.googleapis.com', `connect-src https://generativelanguage.googleapis.com ${HOSTS_IAS} ${HOSTS_WIKIPEDIA} ${HOSTS_PESQUISA}`);
// v0.105.0: a página Aparelho (e o chat, acima) falam com a ponte do gemini-code no aparelho da pessoa (src/ponte.js), só no 127.0.0.1;
// nenhuma outra página fala com o aparelho
const CSP_APARELHO = CSP_PAGINA.replace('connect-src https://generativelanguage.googleapis.com', `connect-src https://generativelanguage.googleapis.com ${PONTE_LOCAL}`);
const CSP_APP_APARELHO = `${CSP_APARELHO}; frame-ancestors 'none'`;
// v0.110.0: a Oficina fala só com as duas listas de segurança (e só quando a pessoa marca a consulta): a de sites
// perigosos da Cloudflare (vai só o nome do site) e a de senhas vazadas (vão só 5 letras do resumo da senha)
const HOSTS_OFICINA = 'https://security.cloudflare-dns.com https://api.pwnedpasswords.com';
const CSP_OFICINA = CSP_PAGINA.replace('connect-src https://generativelanguage.googleapis.com', `connect-src ${HOSTS_OFICINA}`);
// v0.110.0: "Minha voz" fala com a ElevenLabs (a chave da pessoa) e com o Gemini (que confere a frase de autorização)
const CSP_VOZ_CLONADA = CSP_PAGINA.replace('connect-src https://generativelanguage.googleapis.com', 'connect-src https://generativelanguage.googleapis.com https://api.elevenlabs.io');
// v0.110.0: os apps de estudo (src/web/estudoNaWeb.js): o CSS deles usa estilos escritos nos elementos
const CSP_ESTUDO_APPS = CSP_PAGINA.replace("style-src 'self'", "style-src 'self' 'unsafe-inline'");
const ESTUDO_NA_WEB = require('./web/estudoNaWeb');
const ENXUGAR = require('./web/enxugar'); // v0.112.0
const { papel } = require('./web/papel'); // v0.112.0
const { comEscolhaDeTema } = require('./site/temaDaFolha'); // v0.115.0
const ENDERECOS_ESTUDO = Object.freeze(Object.keys(ESTUDO_NA_WEB.APPS).map((n) => `/${n}`));
/** A CSP de cada endereço de página (a da meta; o cabeçalho é a mesma com o frame-ancestors). */
const cspDoEndereco = (e) => (e === '/vtuber' ? CSP_VTUBER : e === '/aovivo' ? CSP_AOVIVO : e === '/chaves' ? CSP_CHAVES : e === '/aparelho' ? CSP_APARELHO : e === '/widget' ? CSP_WIDGET : e === '/aprendizado' ? CSP_APRENDIZADO : e === '/aliados' ? CSP_ALIADOS : e === '/oficina' ? CSP_OFICINA : e === '/minha-voz' ? CSP_VOZ_CLONADA : e === '/central' ? CSP_CENTRAL : ENDERECOS_ESTUDO.includes(e) ? CSP_ESTUDO_APPS
  : PAGINAS_SERVICOS.includes(e) ? CSP_SERVICOS : PAGINAS_CHAT.includes(e) ? CSP_CHAT : CSP_PAGINA);
const CSP_PREVIA = "default-src 'none'; script-src 'self' 'unsafe-inline' https:; style-src 'unsafe-inline' https:; img-src https: data: blob:; font-src https: data:; media-src https: data: blob:; connect-src 'none'; frame-src 'none'; worker-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors 'self'";
const PERMISSOES = 'camera=(), microphone=(self), geolocation=(), payment=(), usb=()';
const PERMISSOES_CHAT = 'camera=(self), microphone=(self), geolocation=(), payment=(), usb=()'; // v0.116.0: a câmera do chat (só com o toque)
const PERMISSOES_VTUBER = 'camera=(self), microphone=(), geolocation=(), payment=(), usb=()';
const PERMISSOES_AOVIVO = 'camera=(self), microphone=(self), display-capture=(self), geolocation=(), payment=(), usb=()';

// As páginas do celular que rodam na versão web (o nome publicado -> o arquivo de src/site/publico). O chat também é o
// index.html: o endereço principal abre a conversa.
const PAGINAS_DO_SITE = Object.freeze({
  'index.html': 'chat.html', 'chat.html': 'chat.html', 'estudo.html': 'estudo.html', 'xadrez.html': 'xadrez.html',
  'musica.html': 'musica.html', 'treino.html': 'treino.html', 'design.html': 'design.html', 'bichinho.html': 'bichinho.html',
  'voz.html': 'index.html', // v0.99.0: o modo voz (a esfera, o holograma e a voz do próprio navegador)
  'biblia.html': 'biblia.html', // v0.101.0: a Bíblia (a tradução que a pessoa escolhe, lida e cifrada no navegador)
  'funcoes.html': 'funcoes.html', // v0.104.0: todas as funções, em categorias (as que só rodam no aparelho, sem botão)
  'vtuber.html': 'vtuber.html', // v0.104.0: o modo VTuber (o rastreador vem de /vtuber/mp/, baixado no build)
  'aovivo.html': 'aovivo.html', // v0.105.0: a voz ao vivo (a Live API do Gemini: ouve, fala, vê a câmera ou a tela)
  // v0.105.0: o Meu dia (o Google e o tempo), as automações, os plugins e as chaves, rodando no navegador (web-servicos.js)
  'dia.html': 'dia.html', 'automacoes.html': 'automacoes.html', 'plugins.html': 'plugins.html', 'chaves.html': 'chaves.html',
  'editor.html': 'editor.html', // v0.105.0: o editor de vídeo e áudio (cortar, o som, legendas; o arquivo fica no aparelho)
  'aparelho.html': 'aparelho.html', // v0.105.0: a ponte segura com o gemini-code do aparelho (cada ação aprovada lá)
  'arquivos.html': 'arquivos.html', // v0.106.0: procurar segredos e a engenharia reversa, com o arquivo só no navegador
  'aprendizado.html': 'aprendizado.html', // v0.107.0: o que a IA aprendeu sozinha com a pessoa
  'minha-voz.html': 'minha-voz.html', // v0.110.0: a cópia da própria voz (ElevenLabs), com a frase de autorização
  'oficina.html': 'oficina.html', // v0.110.0: as ferramentas sem IA (golpe, senha, cofre, foto, holograma, vídeo, prancheta...)
  'aliados.html': 'aliados.html', // v0.110.0: os aliados (agentes com papel, memória e arquivos próprios)
  'central.html': 'central.html', // v0.111.0: o que fica no servidor do site (o Google que não cai, as ideias de automação)
});
// O motor da versão web, antes do comum.js (que muda para o modo web quando acha o GeminiWebApi): os núcleos da conversa
// (v0.99.0: com o do modo até terminar, o mesmo do agente), o da imagem (v0.96.0: o criar_imagem do chat, o mesmo do
// Node), o cofre (web-base), o "servidor" no navegador (web-api) e a trava da senha do app (web-trava).
const MOTOR = Object.freeze(['seguranca-nucleo.js', 'ate-terminar-nucleo.js', 'resposta-nucleo.js', 'melhorar-nucleo.js', 'segredos-nucleo.js', 'gemini-erros-nucleo.js', 'imagem-nucleo.js', 'modelos-nucleo.js',
  'documento-nucleo.js', 'web-nucleo.js', 'aovivo-nucleo.js', 'web-base.js', 'contexto-nucleo.js', 'conversas-nucleo.js', 'modos-nucleo.js', 'web-servicos.js', 'web-api.js', 'web-trava.js']);
// o código do celular que só uma página usa (v0.101.0: com o carregador comum, modulos-web.js, antes do pacote)
const SERVICOS_WEB = Object.freeze(['modulos-web.js', 'servicos-web.js']); // v0.105.0: o Google, o tempo, as automações e os plugins
// v0.105.0: as outras IAs no chat e no modo voz; v0.106.0: e as ferramentas que rodam no site (com o modelo 3D, que usa o
// pouco do Node do node-web.js: ele vem logo depois do carregador, antes dos pacotes)
// v0.108.0: o modelo 3D (model3d-web.js, ~100 KB) não vai numa tag: a página só baixa quando a IA chama o model3d (o
// service worker já guardou), e a declaração dele vem pronta no ferramentas-web.js (a página abre mais leve)
const IAS_WEB = Object.freeze(['modulos-web.js', 'node-web.js', 'ias-web.js', 'ferramentas-web.js']);
const APRENDER_WEB = Object.freeze(['aprender-nucleo.js', 'web-aprender.js']); // v0.107.0: aprender sozinha
const EXTRAS_WEB = Object.freeze(['web-extras.js']); // v0.110.0: as ferramentas grandes do chat (o código, extras-web.js, só vem quando a IA chama uma)
const ALIADOS_WEB = Object.freeze(['web-aliados.js']); // v0.110.0: os aliados (as regras, aliados-web.js, só vêm quando há um)
const PESQUISA_WEB = Object.freeze(['web-pesquisa.js']); // v0.114.0: a busca na internet (o código, pesquisa-web.js, só vem quando alguém procura)
const DOCUMENTOS_WEB = Object.freeze(['web-documentos.js']); // v0.116.0: os documentos no chat (quem abre o arquivo é o documentos-trabalho.js, fora da página)
const ARQUIVOS_WEB = Object.freeze(['modulos-web.js', 'node-web.js', 'arquivos-web.js']); // v0.106.0: a página Arquivos
const DO_MOTOR_POR_PAGINA = Object.freeze({
  'treino.html': ['modulos-web.js', 'treino-web.js'], 'biblia.html': ['modulos-web.js', 'biblia-web.js'],
  'dia.html': SERVICOS_WEB, 'automacoes.html': SERVICOS_WEB, 'plugins.html': SERVICOS_WEB, 'chaves.html': ['modulos-web.js', 'servicos-web.js', 'ias-web.js'],
  ...Object.fromEntries(['index.html', 'chat.html', 'voz.html'].map((n) => [n, [...IAS_WEB, ...EXTRAS_WEB, ...APRENDER_WEB, ...PESQUISA_WEB, ...ALIADOS_WEB, ...DOCUMENTOS_WEB]])), 'arquivos.html': ARQUIVOS_WEB,
  'aprendizado.html': ['modulos-web.js', 'ias-web.js', ...APRENDER_WEB],
  'aliados.html': ['modulos-web.js', 'node-web.js', 'ias-web.js', 'aliados-web.js', ...ALIADOS_WEB, ...DOCUMENTOS_WEB],
  'minha-voz.html': ['modulos-web.js', 'node-web.js', 'voz-web.js', 'web-voz.js'], // v0.110.0
  'oficina.html': ['modulos-web.js', 'node-web.js', 'oficina-web.js'], // v0.110.0
  'widget.html': ['modulos-web.js', 'ias-web.js', ...APRENDER_WEB, ...PESQUISA_WEB], // v0.107.0: só no app do Android (a página que responde o widget)
});
// v0.112.0: o que o chat e o modo voz não usam para abrir (as outras IAs, as ferramentas, os aliados, o que ela aprendeu, as
// fórmulas: um terço do que baixam) vem DEPOIS do script da página: na primeira visita ela fica pronta sem esperar por eles.
// Quem espera é cada pedido que precisa deles (web-api.js, pedir). Da segunda visita em diante tudo já está no aparelho.
const DEPOIS_DA_PAGINA = Object.freeze(['web-servicos.js', ...IAS_WEB, ...EXTRAS_WEB, ...APRENDER_WEB, ...PESQUISA_WEB, ...ALIADOS_WEB, ...DOCUMENTOS_WEB, 'formula-nucleo.js', 'codigo-nucleo.js']);
const COM_O_RESTO_DEPOIS = Object.freeze(['index.html', 'chat.html', 'voz.html']);
// O que não está numa tag das páginas: a prévia do criador de sites (um iframe do web.html) e o script dela.
// v0.108.0: e o modelo 3D, que o chat carrega só quando a IA chama o model3d
// v0.110.0: e as regras dos aliados, só quando a pessoa tem um
// v0.110.0: e as ferramentas grandes (e os núcleos delas), só quando a IA chama uma
// v0.114.0: e a busca na internet, só quando alguém procura
// v0.116.0: e o leitor de documentos, só quando a pessoa manda um; a câmera do chat, só quando ela abre o menu do clipe; e quem
// faz o JPEG da câmera na voz ao vivo, só quando ela liga a câmera
const OUTROS = Object.freeze(['previa.html', 'previa.js', 'receber-sw.js', 'model3d-web.js', 'aliados-web.js', 'extras-web.js', 'pesquisa-web.js', 'documentos-web.js', 'documentos-trabalho.js', 'tirar-foto.js', 'tirar-foto.css', 'aovivo-quadro.js', 'descricao-nucleo.js', 'musica-nucleo.js',
  'efeitos-nucleo.js', 'treino-nucleo.js', 'markdown-nucleo.js']);
// O treino do celular, empacotado para o navegador (treino-web.js): o nome do módulo -> o arquivo
const MODULOS_DO_TREINO = Object.freeze({
  'treino/index.js': path.join(RAIZ, 'treino', 'index.js'), 'futebol.js': path.join(RAIZ, 'futebol.js'),
  'academia.js': path.join(RAIZ, 'academia.js'), 'datas.js': path.join(RAIZ, 'datas.js'),
});
// v0.101.0: a Bíblia do celular (biblia-web.js): os livros, os formatos, ler e buscar, o plano e os favoritos, e a
// ferramenta "biblia" da IA (a biblia_plano vem junto no arquivo, mas a versão web nunca a declara)
const MODULOS_DA_BIBLIA = Object.freeze({
  'biblia/livros.js': path.join(RAIZ, 'biblia', 'livros.js'), 'biblia/formatos.js': path.join(RAIZ, 'biblia', 'formatos.js'),
  'biblia/textos.js': path.join(RAIZ, 'biblia', 'textos.js'), 'biblia/pessoal.js': path.join(RAIZ, 'biblia', 'pessoal.js'),
  'biblia/index.js': path.join(RAIZ, 'biblia', 'index.js'), 'tools/bibliaTools.js': path.join(RAIZ, 'tools', 'bibliaTools.js'),
  'ui/textoSeguro.js': path.join(RAIZ, 'ui', 'textoSeguro.js'), 'crc32.js': path.join(RAIZ, 'crc32.js'),
});
// v0.105.0: o Meu dia, a previsão do tempo, as automações e os plugins do celular (servicos-web.js), sem mudar uma linha
const MODULOS_DOS_SERVICOS = Object.freeze({
  'datas.js': path.join(RAIZ, 'datas.js'), 'ui/textoSeguro.js': path.join(RAIZ, 'ui', 'textoSeguro.js'),
  'google/servicos.js': path.join(RAIZ, 'google', 'servicos.js'), 'google/meuDia.js': path.join(RAIZ, 'google', 'meuDia.js'),
  'google/avisos.js': path.join(RAIZ, 'google', 'avisos.js'), 'tempo.js': path.join(RAIZ, 'tempo.js'), 'condicaoDoTempo.js': path.join(RAIZ, 'condicaoDoTempo.js'),
  'pesquisa/tentativa.js': path.join(RAIZ, 'pesquisa', 'tentativa.js'),
  'automacoes/nos.js': path.join(RAIZ, 'automacoes', 'nos.js'), 'automacoes/fluxos.js': path.join(RAIZ, 'automacoes', 'fluxos.js'),
  'automacoes/motor.js': path.join(RAIZ, 'automacoes', 'motor.js'), 'plugins.js': path.join(RAIZ, 'plugins.js'),
  'tools/automacaoTools.js': path.join(RAIZ, 'tools', 'automacaoTools.js'),
});
// v0.105.0: as outras IAs (ias-web.js): a tabela e, v0.107.0, o pedido inteiro nos três formatos (o mesmo do aparelho)
// (e quem responde no Normal e no Ultra: escolhaDeModelo.js)
const MODULOS_DAS_IAS = Object.freeze({
  'ias.js': path.join(RAIZ, 'ias.js'), 'escolhaDeModelo.js': path.join(RAIZ, 'escolhaDeModelo.js'), 'providers/argumentos.js': path.join(RAIZ, 'providers', 'argumentos.js'),
  'providers/formatos.js': path.join(RAIZ, 'providers', 'formatos.js'), 'providers/formatoClaude.js': path.join(RAIZ, 'providers', 'formatoClaude.js'),
  'providers/nucleoDasIas.js': path.join(RAIZ, 'providers', 'nucleoDasIas.js'),
});
// v0.106.0: as ferramentas que rodam direto no site, sem o aparelho (os dados no cofre do navegador)
const MODULOS_DAS_FERRAMENTAS = Object.freeze(Object.fromEntries([
  'saude.js', 'compras.js', 'desafios.js', 'redes.js', 'datas.js', 'ui/textoSeguro.js',
  'tools/saudeTools.js', 'tools/comprasTools.js', 'tools/desafioTools.js', 'tools/todoTools.js', 'pesquisa/declaracao.js',
].map((n) => [n, path.join(RAIZ, n)])));
// v0.106.0: a engenharia reversa e a procura de segredos (a página Arquivos) e o modelo 3D (o chat), com o node-web.js
const MODULOS_DOS_ARQUIVOS = Object.freeze(Object.fromEntries([
  'reversa/index.js', 'reversa/arquivo.js', 'reversa/elf.js', 'reversa/pe.js', 'reversa/zip.js', 'reversa/android.js', 'reversa/jar.js',
  'crc32.js', 'securityScan.js',
].map((n) => [n, path.join(RAIZ, n)])));
// v0.110.0: as regras dos aliados do celular (aliados-web.js). O nome leva "aliados/" para os módulos vazios (a
// configuração e as sessões do celular) valerem só para eles
const MODULOS_DOS_ALIADOS = Object.freeze(Object.fromEntries([
  'personalAgents.js', 'code-ia/tokenizer.js', 'securityScan.js', 'ui/textoSeguro.js',
].map((n) => [`aliados/${n}`, path.join(RAIZ, n)])));
// v0.110.0: as ferramentas sem IA da página Oficina (oficina-web.js), com o nome separado pelo mesmo motivo
const MODULOS_DA_OFICINA = Object.freeze(Object.fromEntries([
  'protecao/comum.js', 'protecao/golpes.js', 'protecao/senha.js', 'ui/textoSeguro.js', 'holograma.js', 'crc32.js', 'telefone.js', 'agenda.js',
  'futebol.js', 'criador.js', 'code-ia/model.js', 'code-ia/tokenizer.js',
].map((n) => [`oficina/${n}`, path.join(RAIZ, n)])));
// v0.110.0: as ferramentas grandes do chat (extras-web.js): o futebol, a academia, a música, o vídeo com IA, o telefone e o golpe
const MODULOS_DOS_EXTRAS = Object.freeze(Object.fromEntries([
  'futebol.js', 'academia.js', 'datas.js', 'treino/index.js', 'tools/futebolTools.js', 'tools/academiaTools.js', 'tools/musicaTools.js',
  'modelosDeMidia.js', 'securityScan.js', 'ui/textoSeguro.js', 'telefone.js', 'protecao/comum.js', 'protecao/golpes.js',
].map((n) => [`extras/${n}`, path.join(RAIZ, n)])));
// v0.114.0: a busca na internet com as fontes (pesquisa-web.js); a declaração dela vai no ferramentas-web.js, que o chat já traz
const MODULOS_DA_PESQUISA = Object.freeze(Object.fromEntries([
  'pesquisa.js', 'condicaoDoTempo.js', ...fs.readdirSync(path.join(RAIZ, 'pesquisa')).filter((n) => n.endsWith('.js')).sort().map((n) => `pesquisa/${n}`),
].map((n) => [n, path.join(RAIZ, n)])));
// v0.116.0: o leitor de documentos do aparelho (documentos-web.js); o documento-nucleo.js vem da página
const MODULOS_DOS_DOCUMENTOS = Object.freeze(Object.fromEntries([
  'documentos.js', ...fs.readdirSync(path.join(RAIZ, 'documentos')).filter((n) => n.endsWith('.js')).sort().map((n) => `documentos/${n}`), 'code-ia/tokenizer.js', 'reversa/arquivo.js', 'reversa/zip.js', 'crc32.js',
].map((n) => [n, path.join(RAIZ, n)])));
const MODULOS_DO_3D = Object.freeze(Object.fromEntries([
  'model3d.js', 'model3dPrevia.js', 'png.js', 'crc32.js', 'ui/textoSeguro.js', 'tools/model3dTools.js',
].map((n) => [n, path.join(RAIZ, n)])));
const ICONES = Object.freeze({
  'icone-192.png': [192, false, 'esfera'], 'icone-512.png': [512, false, 'esfera'], 'icone-mascara-512.png': [512, true, 'esfera'],
  'icone-estudo-192.png': [192, false, 'estudo'], 'icone-musica-192.png': [192, false, 'musica'],
  'icone-treino-192.png': [192, false, 'treino'], 'icone-xadrez-192.png': [192, false, 'xadrez'],
  'icone-bichinho-192.png': [192, false, 'bichinho'], 'icone-biblia-192.png': [192, false, 'biblia'],
  'icone-dia-192.png': [192, false, 'dia'], 'icone-automacoes-192.png': [192, false, 'automacoes'], // v0.105.0
});

const atalho = (name, short_name, description, url, icone) => ({ name, short_name, description, url, icons: [{ src: `/${icone}`, sizes: '192x192', type: 'image/png' }] });
const MANIFESTO = Object.freeze({
  name: 'Gemini Code Web', short_name: 'Gemini Code',
  description: 'O gemini-code no navegador: o chat com o Gemini, o modo voz, o modo de estudo, o xadrez, a música, o treino, o design, o bichinho, a Bíblia e o criador de sites, com a sua própria chave (cifrada no aparelho).',
  lang: 'pt-BR', dir: 'ltr', id: '/', start_url: '/', scope: '/', display: 'standalone', orientation: 'any',
  background_color: '#0b1530', theme_color: '#0b1530',
  icons: [
    { src: '/icone-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: '/icone-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: '/icone-mascara-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
  // v0.115.0: o "Compartilhar" dos outros apps: quem recebe é só o service worker (receber-sw.js), nada vai para um servidor
  share_target: {
    action: '/receber', method: 'POST', enctype: 'multipart/form-data',
    params: { title: 'titulo', text: 'texto', url: 'link', files: [{ name: 'arquivos', accept: ['image/*', 'audio/*', 'video/*', ...require('./site/publico/documento-nucleo').COMPARTILHAVEIS] }] },
  },
  shortcuts: [
    // v0.105.0: as conversas guardadas e os modos do chat, direto do ícone do app instalado (o chat.js confere o modo)
    atalho('Conversas', 'Conversas', 'As conversas guardadas: abrir uma antiga e continuar', '/chat?painel=conversas', 'icone-192.png'),
    atalho('Modo medicina', 'Medicina', 'O chat no modo medicina (explica, sem diagnosticar nem receitar)', '/chat?modo=medicina', 'icone-192.png'),
    atalho('Modo cyber', 'Cyber', 'O chat no modo cyber (segurança)', '/chat?modo=cyber', 'icone-192.png'),
    atalho('Modo de estudo', 'Estudo', 'Cartões com revisão espaçada, quiz, foco e o tutor', '/estudo', 'icone-estudo-192.png'),
    atalho('Xadrez', 'Xadrez', 'Jogar contra a máquina e aprender com o professor', '/xadrez', 'icone-xadrez-192.png'),
    atalho('Modo treino', 'Treino', 'O treino no campo: cronômetro, apito e a carga do time', '/treino', 'icone-treino-192.png'),
    atalho('Estúdio de música', 'Música', 'Compor, copiar um instrumento, efeitos e ver uma música', '/musica', 'icone-musica-192.png'),
    atalho('Design', 'Design', 'Criar e desenhar, com a IA vendo o quadro', '/design', 'icone-192.png'),
    atalho('Modo voz', 'Voz', 'Conversar falando, com a esfera (e o holograma)', '/voz', 'icone-192.png'),
    atalho('Bichinho', 'Bichinho', 'O companheiro animado com o nome que você der', '/bichinho', 'icone-bichinho-192.png'),
    atalho('Bíblia', 'Bíblia', 'Ler, ouvir, buscar, o plano de leitura e a IA que lê o capítulo', '/biblia', 'icone-biblia-192.png'),
    atalho('Criar site', 'Criar site', 'Descreva o site: a IA faz, com a prévia e o download', '/web#site', 'icone-192.png'),
  ],
});

const ler = (pasta, nome) => fs.readFileSync(path.join(pasta, nome));
const textoDe = (pasta, nome) => ler(pasta, nome).toString('utf8');
const conta = (texto, trecho) => texto.split(trecho).length - 1;
const tagDoScript = (nome) => `<script src="/${nome}"></script>`;
const O_INICIO = '<script id="gc-inicio" src="/web-inicio.js"></script>';

/** Troca um trecho que tem de aparecer exatamente uma vez (o build falha alto, em vez de publicar uma página errada). */
function trocarUmaVez(texto, trecho, novo, onde) {
  if (conta(texto, trecho) !== 1) throw new Error(`versão web: ${onde} mudou (esperava um "${trecho.trim().slice(0, 60)}")`);
  return texto.replace(trecho, () => novo);
}

/**
 * Uma página do celular no modo web: a CSP na meta (antes de qualquer arquivo), o CSS da versão web e o motor antes do
 * comum.js; um script do motor que a página já carregava depois (o segredos-nucleo do chat) sai, para rodar uma vez só.
 */
function paginaWeb(nome, html) {
  const depoisDela = COM_O_RESTO_DEPOIS.includes(nome) ? DEPOIS_DA_PAGINA : [];
  const todoOMotor = [...MOTOR, ...(DO_MOTOR_POR_PAGINA[nome] || [])];
  const motor = todoOMotor.filter((n) => !depoisDela.includes(n));
  const csp = cspDoEndereco(enderecoDe(nome));
  let h = trocarUmaVez(html, '<meta charset="utf-8">\n', `<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="${csp}">\n`, nome);
  if (nome !== 'widget.html') h = trocarUmaVez(h, `${tagDoScript('tema.js')}\n</head>`, '</head>', nome); // (vai dentro do web-inicio.js)
  h = trocarUmaVez(h, '</head>', '<link rel="stylesheet" href="/web-paginas.css">\n</head>', nome);
  // v0.107.0: o que é só da web já vem à mostra (o comum.js só mostrava depois de carregar, e a página piscava)
  h = h.split(' data-so-web hidden').join(' data-so-web');
  const comum = tagDoScript('comum.js');
  if (conta(h, comum) !== 1) throw new Error(`versão web: ${nome} não carrega o comum.js uma vez`);
  const antes = h.slice(0, h.indexOf(comum));
  let depois = h.slice(h.indexOf(comum) + comum.length);
  if (antes.includes('<script')) throw new Error(`versão web: ${nome} carrega um script antes do comum.js`);
  for (const m of [...todoOMotor, ...depoisDela]) depois = depois.split(`${tagDoScript(m)}\n`).join('');
  h = `${antes}${motor.map(tagDoScript).join('\n')}\n${comum}${depois}`;
  if (depoisDela.length) h = trocarUmaVez(h, '</body>', `${depoisDela.map((m) => `${tagDoScript(m)}\n`).join('')}</body>`, nome);
  for (const m of [...motor, ...depoisDela, 'comum.js']) if (conta(h, tagDoScript(m)) !== 1) throw new Error(`versão web: ${nome} carrega o ${m} mais de uma vez`);
  return primeiraVisita(nome, jaDesenhado(nome, h));
}

/**
 * v0.112.0: o que uma página desenha sempre igual (a lista de funções) ou igual para quem chega pela primeira vez (o
 * bichinho) já vai desenhado no HTML, pela mesma função que a página usa: aparece sem esperar os scripts.
 */
function jaDesenhado(nome, html) {
  if (nome === 'funcoes.html') {
    const F = require('./site/publico/funcoes-nucleo');
    const D = require('./site/publico/desenhos-nucleo');
    const doc = papel();
    const { categorias } = F.montar(doc, 'web', (desenho) => D.ladrilho(desenho, doc), { soAPrimeira: true });
    let h = trocarUmaVez(html, '<div id="categorias" class="categorias"></div>', `<div id="categorias" class="categorias">${categorias.join('')}</div>`, nome);
    h = trocarUmaVez(h, '<span id="versao" class="selo"></span>', '<span id="versao" class="selo">Versão web</span>', nome);
    return trocarUmaVez(h, 'role="status" aria-live="polite"></p>\n      <button id="btn-abrir-tudo"', `role="status" aria-live="polite">${F.resumo('web')}</p>\n      <button id="btn-abrir-tudo"`, nome);
  }
  if (nome === 'bichinho.html') {
    const N = require('./site/publico/bichinho-nucleo');
    const desenho = N.svgDoTuim(papel());
    const novo = N.estadoNovo(0);
    desenho.vestir({ paleta: 'quente', corpo: 'respira', velocidade: 'normal', olhos: 'abertos', bico: 'sorriso', efeito: 'nenhum', semente: 1 }, novo);
    return html.replace(/(<button id="btn-tuim"[^>]*>)(?=<\/button>)/, (abre) => `${abre}${desenho.svg}`);
  }
  return html;
}

// v0.112.0: o cartão da chave (o do cartaoChave, em comum.js, sem as partes que só funcionam com os scripts), já na página
const CARTAO_DA_CHAVE = '<form class="chave" autocomplete="off" aria-label="Chave da API do Gemini">'
  + '<p class="chave-titulo">Falta só a chave da API do Gemini</p>'
  + '<p class="chave-texto">É grátis: toque no link, crie a chave no site do Google, copie e cole aqui. Ela fica cifrada neste navegador, só vai para o Google e não aparece mais, nem para você.</p>'
  + '<a class="chave-link" href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer">Pegar a minha chave grátis (aistudio.google.com)</a>'
  + '<div class="chave-linha"><input class="chave-campo" type="password" autocomplete="off" spellcheck="false" placeholder="AQ… ou AIza…" aria-label="Chave da API do Gemini">'
  + '<button class="botao chave-colar" type="button" disabled>Colar</button></div>'
  + '<button class="botao botao-primario" type="submit" disabled>Salvar e começar</button><p class="chave-estado" role="status"></p></form>';
/**
 * v0.112.0: a tela de quem chega pela primeira vez já vem pronta na página: aparece junto com ela, e nada pula quando os
 * scripts chegam. Na página, `data-visita` marca a parte que já está certa para essa pessoa; `hidden data-visita="mostra"` e
 * `data-visita="some"`, o que na versão web começa à mostra ou escondido. Quem já veio antes não a vê: o web-inicio.js, que
 * roda antes do primeiro desenho, deixa essa parte invisível (class="espera") até a página saber o que mostrar.
 */
function primeiraVisita(nome, html) {
  let h = html.includes('id="vazio-chave"') ? primeiraVisitaDoChat(nome, html) : html;
  // o modo voz sem a chave: o pedido dela, no painel
  const painel = '<section id="painel" class="painel espera" hidden data-visita="mostra">\n';
  if (nome === 'voz.html') h = trocarUmaVez(h, painel, `${painel}    ${CARTAO_DA_CHAVE}\n`, nome);
  h = h.split(' hidden data-visita="mostra"').join(' data-visita').split(' data-visita="some"').join(' data-visita hidden');
  if (/ data-visita="/.test(h)) throw new Error(`versão web: ${nome} tem um data-visita que não é "mostra" (com o hidden antes) nem "some"`);
  // o primeiro script de toda página, o único que roda antes do primeiro desenho: veste o tema escolhido (tema.js) e cuida do
  // arquivo que não chegou. v0.115.0: ele vem depois das folhas de estilo, que assim começam a baixar junto com ele (antes, o
  // navegador só descobria que elas existiam quando ele terminava de chegar)
  if (nome === 'widget.html') return h; // (só existe no app do Android, com os arquivos dentro dele, e ninguém a vê)
  return trocarUmaVez(h, '</head>', `${O_INICIO}\n</head>`, nome);
}
/** O chat sem a chave: o pedido dela no lugar das sugestões, só os atalhos que funcionam sem ela, e quem responde. */
function primeiraVisitaDoChat(nome, html) {
  let h = trocarUmaVez(html, '<section id="vazio" class="vazio espera"', '<section id="vazio" class="vazio espera" data-visita', nome);
  h = trocarUmaVez(h, '<div class="sugestoes">', '<div class="sugestoes" hidden>', nome);
  h = trocarUmaVez(h, '<span id="quem-nome">…</span>', '<span id="quem-nome" class="espera" data-visita>Gemini</span>', nome); // (quem responde a quem ainda não escolheu nada)
  h = trocarUmaVez(h, ' aria-label="Quem responde">', ' aria-label="Quem responde: Gemini">', nome); // (o nome para o leitor de tela diz o que está escrito)
  h = trocarUmaVez(h, '<div id="vazio-chave" class="vazio-chave" hidden></div>', `<div id="vazio-chave" class="vazio-chave"><div class="msg msg-chave">${CARTAO_DA_CHAVE}</div></div>`, nome);
  h = trocarUmaVez(h, '>Ou vá direto para</h3>', '>Já funciona, mesmo sem a chave</h3>', nome);
  return h.replace(/<li data-quando="(chave|sem-chave)"([^>]*)>/g, (_, quando, resto) => {
    const some = quando === 'chave' || resto.includes('data-so-celular');
    return `<li data-quando="${quando}"${resto.replace(/ hidden(?=[ >]|$)/g, '')}${some ? ' hidden' : ''}>`;
  });
}

/** Os arquivos locais que uma página carrega (scripts e links: CSS, ícones, manifesto), sem a barra do começo. */
function arquivosDaPagina(html) {
  const achados = new Set();
  const tags = /<(script|link)\b[^>]*>/g;
  for (let m = tags.exec(html); m; m = tags.exec(html)) {
    const at = /\s(src|href)="\/([^"/][^"]*)"/.exec(m[0]);
    if (at && !/^[a-z]+:/i.test(at[2])) achados.add(at[2].split(/[?#]/)[0]);
  }
  return [...achados];
}

/** Os módulos do celular no lugar marcado de um pacote (src/web/publico/<arquivo>): cada um vira uma função. */
function pacote(arquivo, modulos, gerados = {}) {
  const fontes = [...Object.entries(modulos), ...Object.entries(gerados)].map(([nome, origem]) => {
    const codigo = Object.prototype.hasOwnProperty.call(gerados, nome) ? origem : fs.readFileSync(origem, 'utf8');
    if (/^#!/.test(codigo)) throw new Error(`versão web: ${nome} começa com #!`);
    return `    ${JSON.stringify(nome)}: function (module, exports, require, process, Buffer, setImmediate) {\n${codigo}\n    },`;
  });
  return trocarUmaVez(textoDe(PUBLICO_WEB, arquivo), '  const FONTES = {}; // webapp exportar: os módulos do celular\n',
    `  const FONTES = {\n${fontes.join('\n')}\n  };\n`, arquivo);
}
/** O treino do celular para o navegador (src/web/publico/treino-web.js). */
const pacoteDoTreino = () => pacote('treino-web.js', MODULOS_DO_TREINO);
/** v0.101.0: a Bíblia do celular para o navegador (src/web/publico/biblia-web.js). */
const pacoteDaBiblia = () => pacote('biblia-web.js', MODULOS_DA_BIBLIA);
/** v0.105.0: o Meu dia, o tempo, as automações e os plugins do celular para o navegador (src/web/publico/servicos-web.js). */
const pacoteDosServicos = () => pacote('servicos-web.js', MODULOS_DOS_SERVICOS);
/** v0.105.0: as outras IAs do celular para o navegador (src/web/publico/ias-web.js). */
const pacoteDasIas = () => pacote('ias-web.js', MODULOS_DAS_IAS);
/**
 * v0.106.0: as skills do próprio Gemini-Code (a pasta skills/ do projeto, só os SKILL.md) para o read_skill do site:
 * um módulo gerado com o texto de cada uma (nada é lido da rede).
 */
function skillsEmbutidas() {
  const pasta = path.join(RAIZ, '..', 'skills');
  const out = {};
  let nomes;
  try { nomes = fs.readdirSync(pasta).filter((n) => /^[a-z0-9][a-z0-9-]{0,60}$/.test(n)).sort(); } catch { nomes = []; }
  for (const n of nomes) {
    const arq = path.join(pasta, n, 'SKILL.md');
    try { if (fs.statSync(arq).isFile() && fs.statSync(arq).size <= 64 * 1024) out[n] = fs.readFileSync(arq, 'utf8'); } catch { /* sem SKILL.md */ }
  }
  return out;
}
/** v0.108.0: a declaração do model3d (a mesma do celular), pronta, para o chat oferecer sem carregar o modelo 3D. */
function declaracaoDo3d() {
  const d = require('./tools/model3dTools').declarations.find((x) => x.name === 'model3d');
  return { name: d.name, description: d.description, parameters: d.parameters };
}
/** v0.110.0: as declarações do futebol, da academia e da música (as do celular), prontas pelo mesmo motivo. */
const declaracoesDosExtras = () => Object.fromEntries(['futebol', 'academia', 'musica'].map((n) => {
  const d = require(`./tools/${n}Tools`).declarations[0];
  return [n, { name: d.name, description: d.description, parameters: d.parameters }];
}));
const pacoteDasFerramentas = () => pacote('ferramentas-web.js', MODULOS_DAS_FERRAMENTAS, {
  'tools/extrasDeclaracoes.js': `module.exports = ${JSON.stringify(declaracoesDosExtras())};`,
  'skills/embutidas.js': `module.exports = ${JSON.stringify(skillsEmbutidas())};`,
  'tools/model3dDeclaracao.js': `module.exports = ${JSON.stringify(declaracaoDo3d())};`,
});
/** v0.106.0: a reversa e os segredos para a página Arquivos (src/web/publico/arquivos-web.js). */
const pacoteDosArquivos = () => pacote('arquivos-web.js', MODULOS_DOS_ARQUIVOS);
/** v0.110.0: os aliados para a web (src/web/publico/aliados-web.js): as regras do celular, os prontos e os textos da página. */
const pacoteDosAliados = () => pacote('aliados-web.js', MODULOS_DOS_ALIADOS, {
  async_hooks: 'exports.AsyncLocalStorage = class { run(_, fn) { return fn(); } getStore() { return undefined; } };', // (as ferramentas do aliado na web não usam)
  'aliados/config.js': "module.exports = { ALIADOS_DIR: '/web/aliados', HOME_DIR: '/web', loadConfig: () => ({}) };",
  'aliados/jsonStore.js': 'module.exports = { lerJson(c, v, vazio) { return vazio(); }, escreverJson() { throw new Error("na versão web, os aliados ficam no cofre do navegador"); } };',
  'aliados/sessions.js': 'module.exports = { createSessionStore() { throw new Error("na versão web, as conversas ficam na lista do chat"); } };',
  'aliados/textos.js': `module.exports = ${JSON.stringify({
    prontos: require('./aliadosProntos').aliadosProntos(),
    presets: require('./personalAgentCommands').DESCRICAO_PRESETS,
    ferramentas: require('./tools').nomesNativos().filter((n) => !require('./personalAgents').FERRAMENTAS_DO_AGENTE.includes(n)),
  })};`,
});
// ler um nome de site com letras especiais (o domainToUnicode do Node; RFC 3492)
const URL_NA_WEB = `exports.domainToUnicode = (host) => host.split('.').map((p) => {
  if (!p.startsWith('xn--')) return p;
  const s = p.slice(4); const fim = s.lastIndexOf('-'); const saida = fim > 0 ? Array.from(s.slice(0, fim)) : [];
  let n = 128; let i = 0; let peso = 72;
  for (let k = fim > 0 ? fim + 1 : 0; k < s.length;) {
    const antes = i; let w = 1;
    for (let b = 36; ; b += 36) {
      const c = s.charCodeAt(k++); const d = c >= 97 && c <= 122 ? c - 97 : c >= 48 && c <= 57 ? c - 22 : -1;
      if (d < 0) return p;
      i += d * w; const t = b <= peso ? 1 : b >= peso + 26 ? 26 : b - peso;
      if (d < t) break;
      w *= 36 - t;
    }
    let delta = antes === 0 ? Math.floor((i - antes) / 700) : (i - antes) >> 1; const tam = saida.length + 1; delta += Math.floor(delta / tam);
    let b = 0; while (delta > 455) { delta = Math.floor(delta / 35); b += 36; }
    peso = b + Math.floor((36 * delta) / (delta + 38)); n += Math.floor(i / tam); i %= tam;
    if (n > 0x10ffff) return p;
    saida.splice(i++, 0, String.fromCodePoint(n));
  }
  return saida.join('');
}).join('.');`;
/** v0.110.0: a Oficina para a web (src/web/publico/oficina-web.js): as ferramentas sem IA e o que o code-ia sabe. */
const pacoteDaOficina = () => pacote('oficina-web.js', MODULOS_DA_OFICINA, {
  // o Node traz estes dois; aqui, só o que as ferramentas usam
  url: URL_NA_WEB,
  http: '/* o servidor do criador é só do celular */',
  'oficina/config.js': "module.exports = { HOME_DIR: '/web' };",
  // a agenda: a página lê do cofre, põe aqui e guarda de volta o que mudou
  'oficina/jsonStore.js': `const m = { valor: null, mudou: false }; module.exports = { _agenda: m,
  lerJson(c, ok, vazio) { return m.valor && ok(m.valor) ? JSON.parse(JSON.stringify(m.valor)) : vazio(); },
  escreverJson(c, d) { m.valor = JSON.parse(JSON.stringify(d)); m.mudou = true; } };`,
  'oficina/code-ia/seed.js': `module.exports = ${JSON.stringify(fs.readdirSync(path.join(RAIZ, 'code-ia', 'seed')).filter((n) => /^[a-z0-9-]+\.md$/.test(n)).sort()
    .map((n) => ({ nome: n, texto: fs.readFileSync(path.join(RAIZ, 'code-ia', 'seed', n), 'utf8') })))};`,
});
/**
 * v0.110.0: as ferramentas grandes do chat (src/web/publico/extras-web.js). O que elas gravariam no celular fica na
 * memória da página; a chave só existe em "config" enquanto o pedido ao Google corre.
 */
const pacoteDosExtras = () => pacote('extras-web.js', MODULOS_DOS_EXTRAS, {
  url: URL_NA_WEB,
  // o "global" do Node: só o fetch. O navegador não deixa ler um redirecionamento; ele segue, e a CSP só deixa o do Google
  'extras/rede.js': "exports.fetch = (u, o) => window.fetch(u, o && o.redirect === 'manual' ? { ...o, redirect: 'follow' } : o);",
  'extras/tools/mediaTools.js': `const global = require('../rede');\n${textoDe(RAIZ, 'tools/mediaTools.js')}`,
  'extras/musica/lyria.js': `const global = require('../rede');\n${textoDe(RAIZ, 'musica/lyria.js')}`,
  'extras/config.js': "let chave = ''; module.exports = { HOME_DIR: '/web', _usar(c) { chave = c; }, loadConfig: () => ({ apiKey: chave }) };",
  'extras/caminhos.js': "module.exports = { paraMostrar: () => 'na conversa', abrirSemLink() { throw new Error('sem disco na versão web'); } };",
  'extras/midiaGerada.js': 'module.exports = { registrar() {} };',
  'extras/emAndamento.js': 'module.exports = { acompanharTarefa: () => ({ fim() {} }) };',
  'extras/tools/protectedPaths.js': 'module.exports = { isProtected: () => false, isSecret: () => false };',
  'extras/musica/arquivos.js': `const novos = []; module.exports = { _novos: novos, pastaDeSaida: () => '/web', pastaDasMusicas: () => '/web', nomeDeArquivo: () => 'instrumental',
  gravarNovos(d, n, lista) { return lista.map(([ext, bytes]) => { novos.push({ ext: ext.slice(1), bytes }); return d + '/' + n + ext; }); } };`,
});
/** v0.110.0: as regras de "Minha voz" (src/web/publico/voz-web.js). */
const pacoteDaVoz = () => pacote('voz-web.js', { 'voz/vozClonada.js': path.join(RAIZ, 'vozClonada.js') });
/** v0.106.0: o modelo 3D para o chat (src/web/publico/model3d-web.js). */
const pacoteDo3d = () => pacote('model3d-web.js', MODULOS_DO_3D);
/** v0.114.0: a busca na internet para o navegador (src/web/publico/pesquisa-web.js). */
const pacoteDaPesquisa = () => pacote('pesquisa-web.js', MODULOS_DA_PESQUISA);
/** v0.116.0: o leitor de documentos para o navegador (src/web/publico/documentos-web.js). */
const pacoteDosDocumentos = () => pacote('documentos-web.js', MODULOS_DOS_DOCUMENTOS);

/** Os endereços do site (sem ".html"; o index é "/"), na ordem dos arquivos. */
const enderecoDe = (nome) => (nome === 'index.html' ? '/' : `/${nome.replace(/\.html$/, '')}`);

/**
 * O service worker (src/web/publico/web-sw.js) com a versão e os arquivos. v0.107.0: cada endereço vai com o resumo do
 * arquivo (SHA-256, os 16 primeiros bytes), e a versão leva o resumo da lista: um arquivo diferente é outra versão, mesmo
 * sem mudar o número dela (o navegador nunca mistura as duas). A 404.html fica fora: o endereço dela sempre responde 404.
 */
function trabalhadorDoSite(arquivos) {
  const resumo = (x) => crypto.createHash('sha256').update(x).digest('hex').slice(0, 32);
  const lista = Object.fromEntries(Object.entries(arquivos).filter(([nome]) => nome !== '404.html').map(([nome, corpo]) => [enderecoDe(nome), resumo(corpo)]));
  let sw = textoDe(PUBLICO_WEB, 'web-sw.js');
  sw = trocarUmaVez(sw, "const VERSAO = '0.0.0'; // webapp exportar: a versão\n", `const VERSAO = ${JSON.stringify(`${VERSAO}-${resumo(JSON.stringify(lista)).slice(0, 12)}`)};\n`, 'web-sw.js');
  sw = trocarUmaVez(sw, 'const ARQUIVOS = {}; // webapp exportar: os endereços do site, cada um com o resumo do arquivo\n', `const ARQUIVOS = ${JSON.stringify(lista)};\n`, 'web-sw.js');
  return sw;
}

/**
 * v0.107.0: os scripts da página pedidos todos de uma vez (defer: rodam na mesma ordem, depois de a página ser lida). Com
 * a CSP na meta, o navegador não adianta os arquivos: cada script esperava o anterior chegar, uma ida e volta por arquivo.
 */
const todosDeUmaVez = (html) => html.replace(/<script src="/g, '<script defer src="');

/**
 * Os arquivos da versão web (nome -> conteúdo). v0.112.0: o JavaScript e o CSS sem os comentários (um quarto do que o chat
 * baixava); `inteiros`: como estão no projeto, para o teste comparar os dois.
 */
function arquivosDaWeb({ inteiros = false } = {}) {
  const enxugar = inteiros ? (nome, conteudo) => conteudo : ENXUGAR.enxugar;
  const { iconeDe } = require('./site/icones');
  const arquivos = {};
  for (const [nome, origem] of Object.entries(PAGINAS_DO_SITE)) arquivos[nome] = todosDeUmaVez(paginaWeb(nome, textoDe(PUBLICO_SITE, origem)));
  const app = textoDe(PUBLICO_WEB, 'web.html');
  if (!app.includes(`<meta http-equiv="Content-Security-Policy" content="${CSP_PAGINA}">`)) throw new Error('versão web: a CSP do web.html não é a das páginas');
  if (!app.includes(`\n${O_INICIO}\n</head>`)) throw new Error('versão web: o web.html não carrega o web-inicio.js no fim do <head>');
  arquivos['web.html'] = todosDeUmaVez(app);
  const gerados = {
    'web-inicio.js': () => `${textoDe(PUBLICO_SITE, 'tema.js')}\n${textoDe(PUBLICO_WEB, 'web-inicio.js')}`,
    'treino-web.js': pacoteDoTreino,
    'biblia-web.js': pacoteDaBiblia,
    'servicos-web.js': pacoteDosServicos,
    'ias-web.js': pacoteDasIas,
    'ferramentas-web.js': pacoteDasFerramentas,
    'arquivos-web.js': pacoteDosArquivos,
    'model3d-web.js': pacoteDo3d,
    'aliados-web.js': pacoteDosAliados,
    'oficina-web.js': pacoteDaOficina,
    'extras-web.js': pacoteDosExtras,
    'pesquisa-web.js': pacoteDaPesquisa,
    'documentos-web.js': pacoteDosDocumentos,
    'voz-web.js': pacoteDaVoz,
    'manifest.webmanifest': () => `${JSON.stringify(MANIFESTO, null, 2)}\n`,
  };
  for (const [nome, [n, mascaravel, tipo]] of Object.entries(ICONES)) gerados[nome] = () => iconeDe(tipo, n, { mascaravel });
  const pedidos = new Set(OUTROS);
  for (const html of Object.values(arquivos)) for (const a of arquivosDaPagina(html)) pedidos.add(a);
  for (const nome of [...pedidos].sort()) {
    if (arquivos[nome] !== undefined) continue;
    let conteudo;
    if (Object.prototype.hasOwnProperty.call(gerados, nome)) conteudo = gerados[nome]();
    else if (fs.existsSync(path.join(PUBLICO_WEB, nome))) conteudo = ler(PUBLICO_WEB, nome);
    else if (fs.existsSync(path.join(PUBLICO_SITE, nome))) conteudo = ler(PUBLICO_SITE, nome);
    else throw new Error(`versão web: não achei o arquivo "${nome}" que uma página carrega`);
    arquivos[nome] = enxugar(nome, nome.endsWith('.css') ? comEscolhaDeTema(conteudo) : conteudo);
  }
  for (const nome of Object.keys(ICONES)) if (arquivos[nome] === undefined) arquivos[nome] = gerados[nome](); // os ícones dos atalhos
  // os dois apps de estudo (v0.110.0)
  Object.assign(arquivos, ESTUDO_NA_WEB.arquivosDoEstudo(cspDoEndereco));
  for (const nome of ESTUDO_NA_WEB.MOTOR_DO_APP) if (arquivos[nome] === undefined) arquivos[nome] = enxugar(nome, ler(PUBLICO_WEB, nome));
  arquivos['sw.js'] = enxugar('sw.js', trabalhadorDoSite(arquivos));
  arquivos['404.html'] = textoDe(PUBLICO_WEB, '404.html'); // Vercel, Netlify, Cloudflare e GitHub Pages mostram esta num endereço errado (fora da lista do sw.js: ela sempre vem com o status 404)
  return arquivos;
}

// Para hospedar de verdade: o Netlify e o Cloudflare Pages leem o _headers (os cabeçalhos de segurança: a CSP com
// frame-ancestors, que a meta não aceita); a Vercel lê o vercel.json do repositório (o mesmo, em configDaVercel); o
// GitHub Pages não lê nada disso (por isso a página também se recusa a rodar dentro de outro site, por conta própria) e
// precisa do .nojekyll para servir tudo como está. Cada endereço recebe uma CSP só: a das páginas ou a da prévia.
const ENDERECOS_DAS_PAGINAS = () => ['/', ...Object.keys(PAGINAS_DO_SITE).filter((n) => n !== 'index.html').map(enderecoDe), '/web', ...ENDERECOS_ESTUDO];
const CABECALHOS_DA_PAGINA = (endereco = '') => {
  const e = endereco; // '' = uma página qualquer (a CSP de sempre)
  const csp = cspDoEndereco(e);
  const permissoes = e === '/vtuber' ? PERMISSOES_VTUBER : e === '/aovivo' ? PERMISSOES_AOVIVO : ['/', '/chat'].includes(e) ? PERMISSOES_CHAT : PERMISSOES;
  return [['Content-Security-Policy', `${csp}; frame-ancestors 'none'`], ['X-Frame-Options', 'DENY'], ['Cross-Origin-Opener-Policy', 'same-origin'], ['Permissions-Policy', permissoes]];
};
const CABECALHOS = () => {
  const bloco = (rota, pares) => [rota, ...pares.map(([k, v]) => `  ${k}: ${v}`), ''];
  const paginas = ENDERECOS_DAS_PAGINAS().flatMap((e) => (e === '/' ? ['/', '/index.html'] : [e, `${e}.html`]));
  return [
    ...bloco('/*', [['X-Content-Type-Options', 'nosniff'], ['Referrer-Policy', 'no-referrer'], ['Cache-Control', 'no-cache, must-revalidate']]),
    ...paginas.flatMap((rota) => bloco(rota, CABECALHOS_DA_PAGINA(rota === '/index.html' ? '/' : rota.replace(/\.html$/, '')))),
    ...['/previa', '/previa.html'].flatMap((rota) => bloco(rota, [['Content-Security-Policy', CSP_PREVIA]])),
    // a prévia roda numa origem opaca (sandbox sem allow-same-origin): o script dela é "de outra origem" para o navegador
    ...bloco('/previa.js', [['Cross-Origin-Resource-Policy', 'cross-origin']]),
  ].join('\n');
};
/** O vercel.json do repositório (conferido em teste): o site estático em dist, os endereços sem ".html" e os cabeçalhos. */
function configDaVercel() {
  const cab = (pares) => pares.map(([key, value]) => ({ key, value }));
  // as páginas com a CSP de sempre num bloco só; as que têm uma CSP própria, cada uma no seu
  const nomes = ENDERECOS_DAS_PAGINAS().filter((e) => e !== '/' && cspDoEndereco(e) === CSP_PAGINA).map((e) => e.slice(1));
  const proprias = ENDERECOS_DAS_PAGINAS().filter((e) => e !== '/' && cspDoEndereco(e) !== CSP_PAGINA);
  return {
    $schema: 'https://openapi.vercel.sh/vercel.json',
    framework: null,
    buildCommand: 'npm run build:vercel',
    outputDirectory: 'dist',
    cleanUrls: true,
    headers: [
      { source: '/(.*)', headers: cab([['X-Content-Type-Options', 'nosniff'], ['Referrer-Policy', 'no-referrer'], ['Cache-Control', 'no-cache, must-revalidate'], ['Strict-Transport-Security', 'max-age=31536000; includeSubDomains']]) },
      { source: '/', headers: cab(CABECALHOS_DA_PAGINA('/')) },
      { source: `/:pagina(${nomes.join('|')})`, headers: cab(CABECALHOS_DA_PAGINA()) },
      ...proprias.map((e) => ({ source: e, headers: cab(CABECALHOS_DA_PAGINA(e)) })),
      { source: '/previa', headers: cab([['Content-Security-Policy', CSP_PREVIA]]) },
      { source: '/previa.js', headers: cab([['Cross-Origin-Resource-Policy', 'cross-origin']]) },
    ],
  };
}

const LEIA_ME = `Gemini Code Web (v${VERSAO}) — o gemini-code para qualquer navegador

É o site do gemini-code do celular, sem precisar do Termux: o chat (a página principal, com as conversas guardadas, o
"Melhorar o pedido", o modo Ultra, o modo até terminar e o ditado), o modo voz (a esfera e o holograma), o modo de
estudo, o xadrez, o estúdio de música, o modo treino, o design, o bichinho e a Bíblia. No menu do chat também ficam o
criador de sites, a chave e os ajustes. Também rodam aqui (v0.105.0) a voz ao vivo, o "Meu dia" (o seu Google, só
leitura, com um ID do cliente do tipo Aplicativo da Web que você cria e cola em Chaves), as automações (as agendadas
rodam com a página Automações aberta), os plugins (cada um abre na página dele), as outras IAs no chat (Claude, GPT
e mais, com as suas chaves) e o editor de vídeo e áudio (cortar, o som e as legendas, que a IA escreve pelo som). Os
comandos, os arquivos, o adb, o pendrive e o telefone chegam pela página Aparelho, com o gemini-code instalado no seu
computador ou celular ("gemini-code ponte --origem ESTE-SITE"): cada pedido só roda depois do seu "s" no terminal de
lá. Os aliados, a Oficina (golpe, senha, cofre de arquivos, foto, holograma, agenda...), "Minha voz" e os apps de estudo
Estudo Gamer e Missão Saber também rodam aqui (v0.110.0).
Sozinha, a IA não mexe em arquivos nem no aparelho: ela conversa, explica e ajuda com o que a página mostra (o tabuleiro
com a análise do motor, o treino, a música, o cartão do estudo, o quadro do design, o capítulo aberto da Bíblia, que
ela lê pela tradução instalada e nunca cita de memória). No chat ela vê as fotos, ouve os áudios e vê os vídeos que
você manda pelo clipe (o navegador desenha a foto e refaz o som antes de saírem do aparelho: o lugar onde foi tirada e
o resto do EXIF ficam para trás; do vídeo vão os quadros e o som, nunca o arquivo) e cria imagens com o Nano Banana 3 (ou o melhor modelo de imagem da chave), também a partir da sua foto ("tira o
fundo dessa foto"): antes de cada uma, a página pergunta com o modelo, o tamanho e o preço; criar imagem só funciona
no plano pago da chave do Gemini, e as fotos e as imagens ficam cifradas neste navegador. Ela também lê documentos
(v0.116.0: PDF, Word, Excel, PowerPoint, livro, texto): quem abre o arquivo é o navegador, e só o texto vai para a IA (ou
o próprio PDF, quando ela precisa ver as páginas). O clipe também abre a câmera, que só liga com o seu toque.

A chave: cada pessoa põe a SUA chave do Gemini (grátis em aistudio.google.com/apikey) em "Chave e senha", no menu do
chat. Ela não aparece mais na tela, nem para o dono. Quem publica este site não vê a chave de ninguém: ele não tem
servidor, e a conversa vai do navegador direto para o Google (por https).

Ela aprende com você (v0.107.0): a IA anota do que você gosta, o que você ensina e o que deu errado, e usa na próxima
vez. O que não soube responder, ela pode estudar na Wikipédia (com a fonte) e se testar antes de guardar. Tudo aparece
em "O que eu aprendi", no menu do chat: dá para corrigir, desfazer, apagar ou desligar, e fica cifrado neste navegador.
Isso não treina o modelo nem muda as permissões dele: são anotações que ele lê antes de responder.

A Bíblia: esta página só conversa com o Google, então não baixa a Bíblia de outro site. Na página da Bíblia, baixe a
Bíblia Livre (CC BY 4.0, ebible.org) pelo link e escolha o arquivo baixado; ou importe outra tradução que você tenha o
direito de usar (USFM, ZIP ou "Livro 1:1 texto").

Criptografado: a chave, as conversas, as fotos e as imagens do chat, os sites criados, os designs, os treinos anotados
a Bíblia (o texto importado, o plano de leitura e os favoritos) e o que a IA aprendeu com você ficam cifrados (AES-GCM)
no navegador de quem usa. Com a "senha do app", nada disso abre sem ela, em nenhuma página; o site tranca sozinho depois de
15 minutos sem uso. Esqueceu a senha? Não tem como recuperar: só apagando tudo deste navegador. Os cartões do estudo,
as partidas de xadrez e as músicas ficam no armazenamento comum do navegador, como no celular.

Publicar de graça (precisa de https e da raiz do domínio: os endereços das páginas começam com "/"):
  - Vercel: importe o repositório do gemini-code (o vercel.json dele monta esta pasta e põe os cabeçalhos).
  - Netlify Drop: abra app.netlify.com/drop e arraste esta pasta.
  - Cloudflare Pages: crie um projeto e envie esta pasta.
  - GitHub Pages: num repositório "SEU-USUARIO.github.io" (o site fica na raiz), com os arquivos desta pasta.
Depois, no celular: abra o endereço e use "Instalar app" (Android) ou "Adicionar à Tela de Início" (iPhone).

Testar no próprio aparelho: gemini-code webapp (abre em http://127.0.0.1).
`;
const README_DO_SITE = `# Gemini Code Web

O gemini-code no navegador, sem Termux: o chat com o Gemini (a página principal, que vê as suas fotos e os seus vídeos,
ouve os seus áudios e cria ou muda imagens), o modo voz, o modo de estudo, o xadrez, o estúdio de música, o modo treino, o design, o bichinho, a Bíblia e
o criador de sites.

- **A sua chave, só sua:** cada pessoa põe a própria chave do Gemini (grátis em aistudio.google.com/apikey) em
  "Chave e senha", no menu do chat. Este site não tem servidor: a conversa vai do navegador direto para o Google, e
  ninguém mais vê a chave.
- **Criptografado no seu aparelho:** a chave, as conversas, as fotos e as imagens do chat, os sites, os designs, os
  treinos anotados e a Bíblia importada, com o plano de leitura e os favoritos (AES-GCM). Com a "senha do app", nada disso abre sem ela, em
  nenhuma página.
- **Aprende com você:** a IA anota o que você ensina, do que você gosta e o que deu errado, e usa na próxima vez. O que
  não sabe, pode estudar na Wikipédia, com a fonte e uma prova antes de guardar. Tudo fica à vista em "O que eu
  aprendi", para corrigir, desfazer ou apagar (são anotações que ela lê: o modelo não é treinado).
- **Funciona sem internet:** o estudo, o xadrez, a música, o treino, o design e a Bíblia (depois de importada) rodam no
  navegador; só a conversa com a IA precisa de rede.
- **Respeito:** a IA não xinga nem fala palavrão, recusa o que machuca e, se for ofendida de propósito, encerra a
  conversa (você continua numa conversa nova).

Versão ${VERSAO}. Feito para o celular e para o computador; dá para instalar como app pelo menu do navegador.
`;

/** Grava o site em `pasta` (nova ou vazia), mais o LEIA-ME. @returns {string[]} os arquivos */
function exportar(pasta) {
  const destino = path.resolve(String(pasta || ''));
  const { isProtected, isSecret } = require('./tools/protectedPaths');
  if (!pasta) throw new Error('diga a pasta nova: gemini-code webapp exportar ./gemini-web');
  const { HOME_DIR } = require('./config');
  const dentroDaConfig = destino === path.resolve(HOME_DIR) || destino.startsWith(path.resolve(HOME_DIR) + path.sep);
  if (dentroDaConfig || isProtected(destino) || isSecret(destino)) throw new Error('essa pasta é protegida do gemini-code (a pasta da configuração): escolha outra');
  if (fs.existsSync(destino)) {
    const st = fs.lstatSync(destino);
    if (!st.isDirectory() || st.isSymbolicLink()) throw new Error(`${pasta} já existe e não é uma pasta`);
    if (fs.readdirSync(destino).length) throw new Error(`${pasta} não está vazia: escolha uma pasta nova`);
  }
  const arquivos = { ...arquivosDaWeb(), 'LEIA-ME.txt': LEIA_ME, 'README.md': README_DO_SITE, '_headers': `${CABECALHOS()}\n`, '.nojekyll': '' };
  fs.mkdirSync(destino, { recursive: true });
  for (const [nome, conteudo] of Object.entries(arquivos)) fs.writeFileSync(path.join(destino, nome), conteudo, { flag: 'wx' });
  return Object.keys(arquivos);
}

const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };

/** O arquivo de um endereço: "/" é o index.html, "/chat" é o chat.html (como a Vercel com cleanUrls). null se não há. */
function arquivoDoEndereco(arquivos, caminho) {
  const tem = (n) => Object.prototype.hasOwnProperty.call(arquivos, n);
  const nome = caminho.replace(/^\/+/, '');
  if (!nome) return 'index.html';
  if (tem(nome)) return nome;
  if (!nome.includes('.') && tem(`${nome}.html`)) return `${nome}.html`;
  return null;
}

/** Os cabeçalhos de um arquivo servido (os mesmos do _headers e do vercel.json). */
function cabecalhosDe(nome) {
  const cab = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cache-control': 'no-cache', 'cross-origin-resource-policy': 'same-origin' };
  if (nome === '404.html') cab['content-security-policy'] = "default-src 'none'; style-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
  else if (nome === 'previa.html') cab['content-security-policy'] = CSP_PREVIA;
  else if (nome.endsWith('.html')) for (const [k, v] of CABECALHOS_DA_PAGINA(enderecoDe(nome))) cab[k.toLowerCase()] = v;
  if (nome === 'previa.js') cab['cross-origin-resource-policy'] = 'cross-origin';
  return cab;
}

/**
 * O servidor deste aparelho: só 127.0.0.1, só GET/HEAD, só os arquivos do site (da memória), o Host conferido
 * (DNS rebinding) e os cabeçalhos de segurança (a CSP das páginas; a da prévia, que deixa o site criado rodar isolado).
 */
function criarServidor(arquivos = arquivosDaWeb()) {
  return http.createServer((req, res) => {
    const porta = req.socket.localPort;
    const host = String(req.headers.host || '');
    if (host !== `127.0.0.1:${porta}` && host !== `localhost:${porta}`) { res.writeHead(421, { 'content-type': 'text/plain; charset=utf-8' }); res.end('endereço errado'); return; }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { allow: 'GET, HEAD' }); res.end(); return; }
    let caminho;
    try { caminho = decodeURIComponent(new URL(req.url, `http://${host}`).pathname); } catch { res.writeHead(400); res.end(); return; }
    // v0.104.0: o rastreador do modo VTuber, se baixado neste aparelho (gemini-code vtuber instalar)
    if (caminho.startsWith('/vtuber/mp/')) {
      const f = require('./vtuber/instalar').arquivoServido(caminho.slice('/vtuber/mp/'.length));
      if (!f) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); res.end('o rastreador do modo VTuber não está neste aparelho'); return; }
      res.writeHead(200, { 'content-type': f.tipo, 'content-length': f.tamanho, 'x-content-type-options': 'nosniff', 'cross-origin-resource-policy': 'same-origin' });
      if (req.method === 'HEAD') { res.end(); return; }
      fs.createReadStream(f.caminho).on('error', () => res.destroy()).pipe(res);
      return;
    }
    const achado = arquivoDoEndereco(arquivos, caminho);
    const nome = achado || '404.html';
    if (arquivos[nome] === undefined) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); res.end('não encontrado'); return; }
    const corpo = Buffer.from(arquivos[nome]);
    res.writeHead(achado && nome !== '404.html' ? 200 : 404, { 'content-type': TIPOS[path.extname(nome)] || 'application/octet-stream', 'content-length': corpo.length, ...cabecalhosDe(nome) });
    res.end(req.method === 'HEAD' ? undefined : corpo);
  });
}

const AJUDA = [
  'Gemini Code Web — o gemini-code para qualquer navegador (sem Termux): o chat, o estudo, o xadrez, a música, o treino, o design e o criador de sites.',
  '  gemini-code webapp [--porta 8090] [--sem-abrir]   serve neste aparelho (http://127.0.0.1) e abre no navegador',
  '  gemini-code webapp exportar PASTA                 a pasta pronta para publicar de graça (Vercel, Netlify Drop, Cloudflare Pages, GitHub Pages)',
  '  A chave do Gemini vai em "Chave e senha", no menu do chat: fica cifrada só no navegador e não aparece mais, nem para você.',
];

/**
 * @returns {Promise<{ linhas, codigo, servir? }>} `servir`: { porta, abrir } — o bin sobe o servidor e espera o Ctrl+C
 */
async function executar(args, deps = {}) {
  const [sub, ...resto] = args;
  const ok = (...linhas) => ({ linhas, codigo: 0 });
  const falha = (texto) => ({ linhas: [L('erro', texto)], codigo: 1 });
  if (['ajuda', 'help', '--help'].includes(sub)) return ok(...AJUDA.map((t) => L('texto', t)));
  if (sub === 'exportar') {
    try {
      const comVtuber = resto.includes('--com-vtuber');
      const pasta = resto.filter((a) => a !== '--com-vtuber')[0];
      const feitos = (deps.exportar || exportar)(pasta);
      // v0.104.0: o rastreador do modo VTuber dentro do site (o build da Vercel pede; cada arquivo conferido por hash)
      const extra = [];
      if (comVtuber) {
        try {
          const r = await (deps.instalarVtuber || ((o) => require('./vtuber/instalar').instalar(o)))({ destino: path.join(path.resolve(pasta), 'vtuber', 'mp') });
          extra.push(L('ok', `Rastreador do modo VTuber junto (${r.arquivos.length} arquivos, conferidos por hash).`));
        } catch (e) {
          extra.push(L('aviso', `Sem o rastreador do modo VTuber (${e.message}): a página fica no modo do dedo e do mouse.`));
        }
      }
      return ok(...extra,
        L('ok', `Gemini Code Web em ${path.resolve(pasta)}: ${feitos.length} arquivos.`),
        L('texto', 'Publique de graça na raiz de um endereço https: Vercel (o vercel.json do repositório), Netlify Drop, Cloudflare Pages ou GitHub Pages. Veja o LEIA-ME.txt.'),
        L('dim', 'Cada pessoa põe a própria chave do Gemini em "Chave e senha": quem publica não vê a chave de ninguém.'),
      );
    } catch (e) {
      return falha(e.message);
    }
  }
  const flags = { _: [] };
  for (let i = 0; i < [sub, ...resto].length; i++) {
    const a = [sub, ...resto][i];
    if (a === undefined) continue;
    if (a === '--sem-abrir') flags.semAbrir = true;
    else if (a === '--porta') flags.porta = [sub, ...resto][++i];
    else if (a !== 'servir') return falha(`não conheço "webapp ${a}". Veja: gemini-code webapp ajuda`);
  }
  const porta = flags.porta === undefined ? 8090 : Number(flags.porta);
  if (!Number.isInteger(porta) || porta < 0 || porta > 65535) return falha('porta inválida (use um número de 1 a 65535).');
  return { linhas: [], codigo: 0, servir: { porta, abrir: !flags.semAbrir } };
}

module.exports = {
  CSP_VTUBER, CSP_APP_VTUBER, PERMISSOES_VTUBER, CSP_AOVIVO, CSP_APP_AOVIVO, PERMISSOES_AOVIVO, CSP_SERVICOS, CSP_APP_SERVICOS, PAGINAS_SERVICOS, MODULOS_DOS_SERVICOS, pacoteDosServicos,
  CSP_CHAT, CSP_APP_CHAT, CSP_CHAVES, CSP_APP_CHAVES, CSP_APARELHO, CSP_APP_APARELHO, CSP_APRENDIZADO, HOSTS_IAS, HOSTS_WIKIPEDIA, PAGINAS_CHAT, MODULOS_DAS_IAS, pacoteDasIas, MODULOS_DAS_FERRAMENTAS, pacoteDasFerramentas, MODULOS_DOS_ARQUIVOS, pacoteDosArquivos, MODULOS_DO_3D, pacoteDo3d, HOSTS_PESQUISA, MODULOS_DA_PESQUISA, pacoteDaPesquisa, MODULOS_DOS_DOCUMENTOS, pacoteDosDocumentos, cspDoEndereco,
  AJUDA, CSP_PAGINA, CSP_APP, CSP_PREVIA, PERMISSOES, PERMISSOES_CHAT, MANIFESTO, MOTOR, PAGINAS_DO_SITE, CABECALHOS,
  paginaWeb, arquivosDaPagina, pacoteDoTreino, pacoteDaBiblia, arquivosDaWeb, trabalhadorDoSite, configDaVercel, arquivoDoEndereco, exportar, criarServidor, executar,
  DO_MOTOR_POR_PAGINA, DEPOIS_DA_PAGINA, COM_O_RESTO_DEPOIS, MODULOS_DO_TREINO, MODULOS_DA_BIBLIA, ICONES, VERSAO, cabecalhosDe, todosDeUmaVez, CSP_WIDGET, CSP_ALIADOS, CSP_OFICINA, CSP_VOZ_CLONADA, CSP_CENTRAL, CSP_ESTUDO_APPS, ENDERECOS_ESTUDO,
};

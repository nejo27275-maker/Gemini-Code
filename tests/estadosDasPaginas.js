'use strict';
// tests/estadosDasPaginas.js — roda por paginasEstados.test.js (celular) e paginasEstadosNoComputador.test.js.
// v0.80.0: a auditoria (tests/auditoriaPagina.js) em estados que só aparecem depois de mexer na página, num Chrome/Chromium
// de verdade, no celular e no computador, nos temas claro e escuro, e o teclado em todas as páginas:
//   - os estados: a conversa aberta na voz, o menu de uma conversa e a chave colada no chat, ligar um plugin sensível,
//     (v0.89.0) o Conselho no chat (o diálogo com o motivo, os conselheiros avaliando e o veredito com a tabela),
//     o "Testar tudo" com os quatro resultados, um retângulo selecionado no Design, o xadrez depois de um lance e nas
//     abas, a música com notas e nas abas, os modelos e um modelo aberto (com um nó escolhido) nas Automações, e o
//     treino montado, rodando e o de futebol, (v0.99.0) a grade das figurinhas e uma reação numa resposta, (v0.100.0) as
//     outras IAs com uma chave em uso e o "Trocar o modelo" aberto, e a escolha da IA no topo do chat. Cada um num
//     navegador limpo (sem o que outro estado guardou);
//   - o teclado está em tests/paginasTeclado.test.js (roda em paralelo).
// O que estes testes acharam na 0.80.0: as notas do lance no xadrez ("Ótimo lance!" com 2,9:1), o "!" branco no âmbar
// dos nós (2,15:1) e os botões de variável (22 px) nas Automações, a caixa "Com sombra" (18 px) e o "⤒" (23 px) no
// Design, e a caixa de mensagem da voz e o nome do Design sem sinal de foco.
const fs = require('fs');
const os = require('os');
const path = require('path');

const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-estados-'));
process.env.HOME = HOME;
process.env.USERPROFILE = HOME;
fs.mkdirSync(path.join(HOME, '.gemini-code'), { recursive: true });

const test = require('node:test');
const assert = require('node:assert/strict');
const { Navegador, acharNavegador } = require('../src/navegador');
const A = require('./auditoriaPagina');
const { IAS } = require('../src/ias');

const CHROME = acharNavegador();
const pular = CHROME ? false : 'nenhum Chrome/Chromium instalado';
test.after(() => fs.rmSync(HOME, { recursive: true, force: true }));

const URI = 'mongodb+srv://joao:' + 'Senh4' + 'Forte9@cluster0.ab1cd.mongodb.net/loja';
const IDEIA_CONSELHO = 'Vender marmitas fit para quem trabalha no centro, com entrega de bicicleta e assinatura semanal.';
// v0.94.0: o servidor é um só para todos os estados, e a página traz de volta o veredito do estado anterior (e o
// "Avaliar de novo" dele, v0.91.0). Esperar só "existe um botão habilitado" achava esse botão velho no instante entre
// "chamar" e a página ficar ocupada, e o clique caía nele já desabilitado: o diálogo nunca abria (falhou na suíte cheia).
// Cada rodada do conselho tem agora uma ideia única, e a espera é pelo que vem DEPOIS da mensagem desta rodada, com a
// página livre. A página marca "ocupado" antes de mostrar a mensagem e só desmarca no fim da resposta.
let rodadasDoConselho = 0;
const ideiaDaRodada = () => `${IDEIA_CONSELHO} Rodada ${++rodadasDoConselho}.`;
const depoisDaRodada = (ideia, seletor, { habilitado = false } = {}) => `(() => {
  const minhas = [...document.querySelectorAll('.msg-voce')].filter((li) => li.textContent.includes(${JSON.stringify(ideia)}));
  const todos = document.querySelectorAll(${JSON.stringify(seletor)});
  const el = todos[todos.length - 1];
  if (!minhas.length || !el || document.getElementById('app').dataset.ocupado) return false;
  if (${habilitado} && el.disabled) return false;
  return Boolean(minhas[minhas.length - 1].compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
})()`;

/** O site com um agente e um "Testar tudo" de mentira, num projeto com duas chaves. */
async function subirSite(t) {
  const site = require('../src/site/servidor');
  const projeto = path.join(fs.mkdtempSync(path.join(HOME, 'p-')), 'loja');
  fs.mkdirSync(path.join(projeto, 'src'), { recursive: true });
  fs.writeFileSync(path.join(projeto, '.env.example'), 'MONGODB_URI=\nSTRIPE_SECRET_KEY=\n');
  fs.writeFileSync(path.join(projeto, 'src', 'app.js'), 'process.env.MONGODB_URI; process.env.STRIPE_SECRET_KEY;\n');
  const conversar = async (texto, { historico, onText }) => {
    const final = /submarino/.test(texto) ? 'Não sei dizer.' : 'Pronto: a loja responde em `/produtos`.';
    onText(final);
    return { texto: final, historico: [...historico, { role: 'user', parts: [{ text: texto }] }, { role: 'model', parts: [{ text: final }] }] };
  };
  const testarTudo = async () => [
    { estado: 'ok', nome: 'Internet', texto: 'funcionando' },
    { estado: 'aviso', nome: 'Chave guardada', texto: 'sem senha', dica: 'para cifrar com uma senha: gemini-code config set-passphrase' },
    { estado: 'falhou', nome: 'Google', texto: 'a entrada no Google acabou', dica: 'entre de novo: gemini-code google entrar' },
    { estado: 'pulado', nome: 'Notificação', texto: 'não testada', dica: 'marque "Mandar uma notificação de teste" e teste de novo' },
  ];
  // v0.89.0: o Conselho com uma IA de mentira (o núcleo de verdade); a ideia com "DEMORAR" deixa o cético pensando
  const N = require('../src/site/publico/conselho-nucleo');
  const notas = { usuario: 7, executor: 6.5, mercado: 5, riscos: 6, cetico: 4 };
  const conselho = async (o) => N.reunir({
    ideia: o.ideia, pedido: o.pedido, aoEvento: o.aoEvento, signal: o.signal, concorrencia: 2,
    perguntar: async ({ esquema, papel, signal }) => {
      if (papel === 'cetico' && /DEMORAR/.test(o.ideia)) {
        await new Promise((resolve, reject) => {
          const tempo = setTimeout(resolve, 20000);
          signal.addEventListener('abort', () => { clearTimeout(tempo); reject(Object.assign(new Error('parado'), { name: 'AbortError' })); }, { once: true });
        });
      }
      if (esquema === N.ESQUEMA_RELATOR) {
        return JSON.stringify({ recusa: false, frase: 'Dá para testar antes de investir: a demanda existe, a margem é a dúvida.', forcas: ['demanda no almoço'], riscos: ['margem apertada'], mudancas: ['começar com um prédio só'], premissas: ['as pessoas assinam por semana'], teste: { oQue: 'a recorrência', como: 'pré-venda no WhatsApp', sucesso: '15 assinaturas pagas', prazo: '1 semana' }, mudaria: 'o custo por marmita', divergencias: 'O cético achou o mercado saturado.', perguntas: ['qual o preço?'], veredito: 'testar-antes' });
      }
      return JSON.stringify({ recusa: false, resumo: `Na lente ${papel}, a ideia tem público, mas a margem é apertada.`, pros: ['demanda no almoço'], contras: ['margem apertada'], premissas: ['gente pagaria toda semana'], teste: 'vender 20 marmitas numa semana', pergunta: 'quanto custa cada marmita?', gravidade: 'baixa', confianca: 'media', nota: notas[papel] });
    },
  });
  // v0.100.0: as outras IAs com uma empresa de mentira (a lista de modelos; nada sai daqui)
  const fetchIas = async (url) => new Response(String(url).startsWith('https://openrouter.ai/') ? JSON.stringify(require('./fixtures/catalogo-das-ias.json')) : JSON.stringify({ data: ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'].map((id) => ({ id })) }), { status: 200, headers: { 'content-type': 'application/json' } });
  const s = site.criarServidorSite({ conversar, aprendiz: A.aprendizDeExemplo(path.join(HOME, 'aprendizado')), testarTudo, conselho, fetchIas, lerModelosDoOllama: async () => [{ name: 'qwen3:4b', sizeGB: 2.6 }], pasta: projeto, chaves: { estado: () => ({ configurada: true, precisa: false }) }, ouvirNoAparelho: null, melhorarPadrao: () => false, tempo: require('../src/tempo').criarTempo(require('./fixtures/cidadesFalsas').openMeteoFalso()) });
  await new Promise((r) => s.servidor.listen(0, '127.0.0.1', r));
  t.after(() => s.servidor.close());
  return s;
}

// v0.87.0: um estado do modo de estudo (dois baralhos com cartões para hoje, um plano até a prova e dias estudados)
const hojeLocal = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const maisDias = (dia, n) => { const d = new Date(`${dia}T12:00:00`); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const ESTUDO_EXEMPLO = JSON.stringify((() => {
  const hoje = hojeLocal();
  const cartao = (i, frente, verso) => ({ id: `c${i}`, frente, verso, caixa: i % 3, proxima: hoje, acertos: i % 2, erros: i % 3 });
  return {
    nivel: 'medio', materia: 'Física',
    baralhos: [
      { id: 'b1', nome: 'Leis de Newton', materia: 'Física', criado: maisDias(hoje, -5), cartoes: [
        cartao(1, 'O que diz a 1ª lei de Newton?', 'Um corpo fica parado ou em movimento retilíneo uniforme se a força resultante for zero (inércia).'),
        cartao(2, 'Fórmula da 2ª lei', 'F = m · a'),
        cartao(3, 'O que diz a 3ª lei?', 'Toda ação tem uma reação de mesma intensidade e sentido oposto.'),
        cartao(4, 'Unidade de força no SI', 'newton (N)'),
      ] },
      { id: 'b2', nome: 'Energia', materia: 'Física', criado: maisDias(hoje, -3), cartoes: [
        cartao(5, 'Energia cinética', 'Ec = m · v² / 2'),
        cartao(6, 'Energia potencial gravitacional', 'Ep = m · g · h'),
      ] },
    ],
    dias: { [maisDias(hoje, -2)]: { cartoes: 12, acertos: 9, foco: 50, quizzes: 1 }, [maisDias(hoje, -1)]: { cartoes: 8, acertos: 7, foco: 25, quizzes: 0 } },
    historico: [],
    plano: { criado: hoje, prova: maisDias(hoje, 6), assuntos: ['Leis de Newton', 'Energia'], minutos: 45 },
  };
})());

// cada estado: a página e o que fazer nela (ses = a sessão de tests/auditoriaPagina.js; tela = a tela emulada)
const clicar = (seletor) => `document.querySelector(${JSON.stringify(seletor)}).click()`;
const ESTADOS = [
  ['/', 'a conversa aberta', async (ses) => { await ses.js(clicar('#btn-historico')); }],
  ['/chat', 'o menu de uma conversa', async (ses, tela) => {
    if (tela.mobile) { await ses.js(clicar('#btn-conversas')); await A.dormir(350); }
    await ses.esperar('Boolean(document.querySelector("#lista-conversas .menu-conversa"))');
    await ses.js(clicar('#lista-conversas .menu-conversa'));
    await ses.esperar('Boolean(document.querySelector("#dlg-conversa[open]"))');
  }],
  ['/chat', 'a chave colada', async (ses) => {
    await ses.esperar('!document.getElementById("texto").disabled');
    await ses.js(`(() => { document.getElementById('texto').value = ${JSON.stringify(`usa o banco ${URI}`)}; document.getElementById('form').requestSubmit(); })()`);
    await ses.esperar('Boolean(document.querySelector("#dlg-segredo[open]"))');
  }],
  // v0.107.0: aprender sozinha: o aviso embaixo da resposta e o "posso estudar isso?"; na página, a correção de uma nota
  ['/chat', 'o que ela aprendeu e o que ela quer estudar', async (ses) => {
    await ses.esperar('!document.getElementById("texto").disabled');
    const mandar = (t) => ses.js(`(() => { document.getElementById('texto').value = ${JSON.stringify(t)}; document.getElementById('form').requestSubmit(); })()`);
    await mandar('prefiro em tópicos curtos, por favor');
    await ses.esperar('Boolean(document.querySelector(".aprendeu-linha"))');
    await mandar('como funciona um submarino por dentro?');
    await ses.esperar('Boolean(document.querySelector(".aprendeu-estudo button"))');
    // o próximo estado começa sem esta anotação (o aprendizado é um só para todos)
    await ses.js('[...document.querySelectorAll(".aprendeu-linha button")].find((b) => b.textContent === "Desfazer").click()');
    await ses.esperar('/Desfiz/.test(document.querySelector(".aprendeu-linha").textContent)');
  }],
  ['/aprendizado', 'corrigir uma anotação', async (ses) => {
    await ses.esperar('document.querySelectorAll("#notas .nota").length >= 5');
    await ses.js(`(() => { document.querySelector('.como').open = true; [...document.querySelectorAll('#notas .nota button')].find((b) => b.textContent === 'Corrigir').click(); })()`);
    await ses.esperar('Boolean(document.querySelector("#dlg-editar[open]"))');
  }],
  ['/aprendizado', 'esquecer tudo (a pergunta)', async (ses) => {
    await ses.esperar('document.querySelectorAll("#notas .nota").length >= 5');
    await ses.js(clicar('#btn-esquecer'));
    await ses.esperar('Boolean(document.querySelector("#dlg-esquecer[open]"))');
  }],
  ['/plugins', 'ligar um plugin sensível', async (ses) => {
    await ses.esperar('[...document.querySelectorAll(".selo-sensivel")].length > 0');
    await ses.js(`[...document.querySelectorAll('[aria-label^="Ligar "]')].find((b) => { const item = b.closest('li') || b.parentElement.parentElement; return item && item.querySelector('.selo-sensivel'); }).click()`);
    await ses.esperar('Boolean(document.querySelector("#dlg-sensivel[open]"))');
  }],
  ['/chaves', 'o "Testar tudo" com os quatro resultados', async (ses) => {
    await ses.js(`document.getElementById('form-testar').requestSubmit()`);
    await ses.esperar('document.querySelectorAll(".resultados .res").length >= 4');
    await ses.js(`document.querySelector('.resultados').scrollIntoView()`);
  }],
  // v0.100.0: as outras IAs — o Claude com a chave guardada (uma chave FICTÍCIA, montada em partes), respondendo agora,
  // e o "Trocar o modelo" aberto com a lista da chave. A config fica entre os estados, então só guarda e usa se faltar.
  ['/chaves', 'as outras IAs com uma chave em uso e o modelo aberto', async (ses) => {
    await ses.esperar(`document.querySelectorAll("#ias-lista .ias-item, #ias-catalogo .ias-item").length === ${Object.keys(IAS).length}`); // v0.107.0: todas as do catálogo
    const temChave = await ses.js(`Boolean(document.querySelector('[aria-label="Apagar a chave do Claude"]'))`);
    if (!temChave) {
      const falsa = ['sk', 'ant', 'api03', 'chaveficticiadeteste0123456789'].join('-');
      await ses.js(`(() => { const q = document.getElementById('ias-qual'); q.value = 'claude'; q.dispatchEvent(new Event('change')); document.getElementById('ias-chave').value = ${JSON.stringify(falsa)}; document.getElementById('form-ias').requestSubmit(); })()`);
      await ses.esperar('/^Pronto/.test(document.getElementById("ias-msg").textContent)');
    }
    if (!(await ses.js(`Boolean(document.querySelector('.ias-item.em-uso'))`))) {
      await ses.esperar(`Boolean(document.querySelector('[aria-label="Usar o Claude"]'))`);
      await ses.js(clicar('[aria-label="Usar o Claude"]'));
      await ses.esperar('Boolean(document.querySelector(".ias-item.em-uso")) && !document.getElementById("ias-voltar").hidden');
    }
    await ses.js(`(() => { document.getElementById('ias-todas').open = true; document.getElementById('ias-modelo').open = true; const q = document.getElementById('ias-modelo-qual'); q.value = 'claude'; q.dispatchEvent(new Event('change')); })()`);
    await ses.js(clicar('#ias-ver-modelos'));
    await ses.esperar('/modelos na sua chave/.test(document.getElementById("ias-modelo-msg").textContent)');
    await ses.js(`document.getElementById('t-ias').scrollIntoView()`);
  }],
  // v0.107.0: a janela "Quem responde" do chat, com os modelos das chaves. A chave FICTÍCIA do Claude já vem do estado
  // anterior (a config fica entre os estados); se este rodar sozinho, guarda e usa pela API da própria página.
  ['/chat', 'a janela Quem responde', async (ses) => {
    await ses.esperar('!document.getElementById("texto").disabled');
    const falsa = ['sk', 'ant', 'api03', 'chaveficticiadeteste0123456789'].join('-');
    await ses.js(`(async () => {
      const h = { 'content-type': 'application/json', authorization: 'Bearer ' + sessionStorage.getItem('gc-token') };
      const pedir = (rota, corpo) => fetch(rota, { method: 'POST', headers: h, body: JSON.stringify(corpo) }).then((r) => r.json());
      const e = await pedir('/api/chaves/ias/estado', {});
      if (!e.ias.find((x) => x.id === 'claude').chave) await pedir('/api/chaves/ias/guardar', { id: 'claude', chave: ${JSON.stringify(falsa)} });
      if (!e.outra) await pedir('/api/chaves/ias/usar', { id: 'claude' });
      document.dispatchEvent(new Event('visibilitychange'));
    })()`);
    await ses.esperar('!document.getElementById("ia-caixa").hidden && !document.getElementById("escolhas-topo").hidden && /^Claude/.test(document.getElementById("quem-nome").textContent)');
    await ses.js(clicar('#btn-quem'));
    await ses.esperar('document.getElementById("dlg-quem").open && /^[0-9]+ modelos: [0-9]+ prontos, [0-9]+ pedem a chave$/.test(document.querySelector(".qr-conta").textContent)');
    await ses.js(clicar('#qr-aba-ultra'));
    // v0.109.0: um modelo sem chave aberto, com o que falta embaixo dele
    await ses.js(clicar('.qr-sem-chave'));
    await ses.esperar('Boolean(document.querySelector(".qr-falta .qr-forte"))');
  }],
  ['/design', 'um retângulo selecionado', async (ses) => {
    await ses.tecla('r', 'KeyR', 82, { text: 'r' });
    const c = await ses.js(`(() => { const r = document.getElementById('tela').getBoundingClientRect(); return { x: r.x + r.width * 0.35, y: r.y + r.height * 0.3 }; })()`);
    await ses.mouse('mouseMoved', c.x, c.y, 0);
    await ses.mouse('mousePressed', c.x, c.y, 1);
    for (let i = 1; i <= 4; i++) await ses.mouse('mouseMoved', c.x + i * 15, c.y + i * 12, 1);
    await ses.mouse('mouseReleased', c.x + 60, c.y + 48, 0);
    await ses.esperar('[...document.querySelectorAll(".grupo h2")].some((h) => /Aparência/.test(h.textContent))');
  }],
  ['/xadrez', 'depois de um lance', async (ses) => {
    const casa = (n) => `[...document.querySelectorAll('[data-casa]')].find((b) => /^${n}:/.test(b.getAttribute('aria-label'))).click()`;
    await ses.esperar(`[...document.querySelectorAll('[data-casa]')].length === 64`);
    await ses.js(casa('e2'));
    await A.dormir(150);
    await ses.js(casa('e4'));
    await ses.esperar('Boolean(document.querySelector(".professor .rotulo"))', 20000);
    await A.dormir(1500); // a resposta da máquina
  }],
  ['/xadrez', 'a aba Problemas', async (ses) => { await ses.js(`[...document.querySelectorAll('[role=tab]')].find((x) => /Problemas/.test(x.textContent)).click()`); }],
  ['/xadrez', 'a aba Lições', async (ses) => { await ses.js(`[...document.querySelectorAll('[role=tab]')].find((x) => /Lições/.test(x.textContent)).click()`); }],
  ['/musica', 'com notas', async (ses) => {
    await ses.esperar('document.querySelectorAll("#grade .celula").length > 80');
    for (const i of [3, 20, 40, 75]) { await ses.js(`document.querySelectorAll('#grade .celula')[${i}].click()`); await A.dormir(60); }
  }],
  ['/musica', 'copiar instrumento', async (ses) => { await ses.js(clicar('#aba-copiar')); }],
  ['/musica', 'ver música', async (ses) => { await ses.js(clicar('#aba-ver')); }],
  // v0.86.0: a aba Efeitos com um efeito feito (o som é feito no Web Worker da página)
  ['/musica', 'um efeito feito', async (ses) => {
    await ses.js(clicar('#aba-efeitos'));
    await ses.esperar('document.querySelectorAll("#ef-ideias .chip").length > 3');
    await ses.js(clicar('#ef-ideias .chip'));
    await ses.esperar('!document.getElementById("ef-resultado").hidden', 30000);
  }],
  // v0.87.0: o modo de estudo — a revisão com o verso à mostra, um quiz no meio, o foco rodando, o progresso com o plano
  // e o painel do tutor aberto (o estado entra pelo gancho de teste da página, passando pelo validador)
  ['/estudo', 'uma revisão com o verso à mostra', async (ses) => {
    await ses.esperar('Boolean(window.__estudo)');
    await ses.js(`window.__estudo.usar(${ESTUDO_EXEMPLO})`);
    await ses.js(clicar('#btn-revisar-tudo'));
    await ses.esperar('!document.getElementById("vista-revisao").hidden');
    await ses.js(clicar('#btn-virar'));
    await ses.esperar('!document.getElementById("rev-notas").hidden');
  }],
  // v0.92.0: responder antes de virar — o campo com a resposta escrita (o microfone e o "Ouvir" ao lado) e, virado, a
  // comparação ("quase", nas cores dela) com a nota sugerida marcada
  ['/estudo', 'a revisão antes de virar, com a resposta escrita', async (ses) => {
    await ses.esperar('Boolean(window.__estudo)');
    await ses.js(`window.__estudo.usar(${ESTUDO_EXEMPLO})`);
    await ses.js(clicar('#btn-revisar-tudo'));
    await ses.esperar('!document.getElementById("vista-revisao").hidden && !document.getElementById("rev-resposta-caixa").hidden');
    await ses.js(`(() => { const el = document.getElementById('rev-resposta'); el.value = 'inércia'; el.focus(); })()`);
  }],
  ['/estudo', 'a resposta conferida antes de virar, com a nota sugerida', async (ses) => {
    await ses.esperar('Boolean(window.__estudo)');
    await ses.js(`window.__estudo.usar(${ESTUDO_EXEMPLO})`);
    await ses.js(clicar('#btn-revisar-tudo'));
    await ses.esperar('!document.getElementById("vista-revisao").hidden');
    await ses.js(clicar('#btn-virar'));
    await ses.esperar('!document.getElementById("rev-notas").hidden');
    await ses.js(clicar('#btn-acertei'));
    await ses.esperar('document.getElementById("rev-frente").textContent === "Unidade de força no SI" && !document.getElementById("btn-virar").hidden');
    await ses.js(`(() => { document.getElementById('rev-resposta').value = 'nweton'; document.getElementById('btn-virar').click(); })()`);
    await ses.esperar('!document.getElementById("rev-conferencia").hidden && document.getElementById("rev-veredito").classList.contains("quase") && document.getElementById("btn-dificil").classList.contains("sugerida")');
  }],
  // v0.91.0: um baralho aberto com a busca achando (o trecho marcado nos dois temas) e o "Treinar os que mais erro"
  ['/estudo', 'a busca nos cartões, com o achado marcado', async (ses) => {
    await ses.esperar('Boolean(window.__estudo)');
    await ses.js(`window.__estudo.usar(${ESTUDO_EXEMPLO})`);
    await ses.js(clicar('[aria-label="Abrir: Leis de Newton"]'));
    await ses.esperar('!document.getElementById("vista-baralho").hidden && !document.getElementById("busca-caixa").hidden');
    await ses.js(`(() => { const el = document.getElementById('busca-cartoes'); el.value = 'lei acao'; el.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await ses.esperar('document.querySelectorAll("#lista-cartoes mark").length >= 2 && !document.getElementById("btn-dificeis").hidden');
  }],
  // v0.93.0: exportar o baralho — o diálogo com os dois formatos (Anki e planilha), a planilha marcada
  ['/estudo', 'o diálogo de exportar o baralho', async (ses) => {
    await ses.esperar('Boolean(window.__estudo)');
    await ses.js(`window.__estudo.usar(${ESTUDO_EXEMPLO})`);
    await ses.js(clicar('[aria-label="Abrir: Leis de Newton"]'));
    await ses.esperar('!document.getElementById("vista-baralho").hidden && !document.getElementById("btn-exportar-baralho").hidden');
    await ses.js(clicar('#btn-exportar-baralho'));
    await ses.esperar('document.getElementById("dlg-exportar").open');
    await ses.js(`(() => { const el = document.querySelector('#dlg-exportar input[value="planilha"]'); el.checked = true; el.focus(); })()`);
  }],
  ['/estudo', 'um quiz respondido', async (ses) => {
    await ses.esperar('Boolean(window.__estudo)');
    await ses.js(`window.__estudo.usar(${ESTUDO_EXEMPLO})`);
    await ses.js(clicar('#aba-quiz'));
    await ses.js(`document.getElementById('form-quiz-cartoes').requestSubmit()`);
    await ses.esperar('document.querySelectorAll("#quiz-opcoes .opcao").length >= 2');
    await ses.js(clicar('#quiz-opcoes .opcao'));
    await ses.esperar('!document.getElementById("quiz-retorno").hidden');
  }],
  ['/estudo', 'o foco rodando', async (ses) => {
    await ses.esperar('Boolean(window.__estudo)');
    await ses.js(clicar('#aba-foco'));
    await ses.js(clicar('#btn-foco'));
    await ses.esperar('/Pausar/.test(document.getElementById("btn-foco").textContent)');
  }],
  ['/estudo', 'o progresso com o plano', async (ses) => {
    await ses.esperar('Boolean(window.__estudo)');
    await ses.js(`window.__estudo.usar(${ESTUDO_EXEMPLO})`);
    await ses.js(clicar('#aba-progresso'));
    await ses.esperar('!document.getElementById("plano-mostrado").hidden');
  }],
  // a cópia do que não abriu (o guardado estragado que a página pôs à parte): o aviso com "Baixar a cópia"
  ['/estudo', 'a cópia do que não abriu', async (ses) => {
    await ses.esperar('Boolean(window.__estudo)');
    await ses.js(`(() => { localStorage.setItem('gemini-code-estudo-estragado', '{"baralhos": [estragado'); window.__estudo.trocarAba('cartoes'); })()`);
    await ses.esperar('!document.getElementById("copia").hidden');
  }],
  ['/estudo', 'o tutor aberto', async (ses) => {
    await ses.esperar('Boolean(window.__estudo)');
    await ses.js(clicar('#btn-ia'));
    await ses.esperar('!document.getElementById("ia").hidden');
  }],
  ['/chat', 'o modo de estudo ligado', async (ses) => {
    await ses.esperar('!document.getElementById("btn-estudo").disabled && !document.getElementById("texto").disabled');
    await ses.js(clicar('#btn-estudo'));
    await ses.esperar('Boolean(document.querySelector("#dlg-estudo[open]"))');
    await ses.js(`(() => { document.getElementById('estudo-nivel').value = 'medio'; document.getElementById('estudo-materia').value = 'Física'; document.querySelector('#dlg-estudo button[value="ligar"]').click(); })()`);
    await ses.esperar('!document.getElementById("estudo-faixa").hidden');
  }],
  // v0.89.0: o Conselho — o diálogo com o motivo embaixo da ideia curta, os conselheiros avaliando e o veredito
  ['/chat', 'o conselho com a ideia curta', async (ses) => {
    await ses.esperar('!document.getElementById("btn-conselho").disabled && !document.getElementById("texto").disabled');
    await ses.js(clicar('#btn-conselho'));
    await ses.esperar('Boolean(document.querySelector("#dlg-conselho[open]"))');
    await ses.js(`(() => { document.getElementById('conselho-ideia').value = 'curta'; document.querySelector('#dlg-conselho button[value="chamar"]').click(); })()`);
    await ses.esperar('!document.getElementById("conselho-erro").hidden');
  }],
  ['/chat', 'o conselho avaliando', async (ses) => {
    await ses.esperar('!document.getElementById("btn-conselho").disabled && !document.getElementById("texto").disabled');
    await ses.js(clicar('#btn-conselho'));
    await ses.esperar('Boolean(document.querySelector("#dlg-conselho[open]"))');
    await ses.js(`(() => { document.getElementById('conselho-ideia').value = ${JSON.stringify(`${IDEIA_CONSELHO} DEMORAR`)}; document.getElementById('conselho-objetivo').value = 'negocio'; document.querySelector('#dlg-conselho button[value="chamar"]').click(); })()`);
    await ses.esperar('document.querySelectorAll(".conselho-andamento li[data-estado=pronto]").length >= 4');
  }],
  ['/chat', 'o veredito do conselho', async (ses) => {
    const ideia = ideiaDaRodada();
    await ses.esperar('!document.getElementById("btn-conselho").disabled && !document.getElementById("texto").disabled');
    await ses.js(clicar('#btn-conselho'));
    await ses.esperar('Boolean(document.querySelector("#dlg-conselho[open]"))');
    await ses.js(`(() => { document.getElementById('conselho-ideia').value = ${JSON.stringify(ideia)}; document.getElementById('conselho-recursos').value = 'R$ 2 mil e uma bicicleta'; document.querySelector('#dlg-conselho button[value="chamar"]').click(); })()`);
    // a tabela DESTE veredito (a do estado anterior volta com o histórico e vem antes da mensagem desta rodada)
    await ses.esperar(depoisDaRodada(ideia, '.msg-agente .conteudo table'));
    await ses.js(`[...document.querySelectorAll('.msg-agente .md-tabela')].pop().scrollIntoView({ block: 'center' })`);
  }],
  // v0.90.0: "Avaliar de novo com as mudanças": o diálogo com as mudanças na ideia e as perguntas, cada uma com o seu campo
  ['/chat', 'avaliar de novo com as mudanças', async (ses) => {
    await ses.esperar('!document.getElementById("btn-conselho").disabled && !document.getElementById("texto").disabled');
    await ses.js(clicar('#btn-conselho'));
    await ses.esperar('Boolean(document.querySelector("#dlg-conselho[open]"))');
    const ideia = ideiaDaRodada();
    await ses.js(`(() => { document.getElementById('conselho-ideia').value = ${JSON.stringify(ideia)}; document.querySelector('#dlg-conselho button[value="chamar"]').click(); })()`);
    // o botão DESTE veredito, com a resposta terminada (o do estado anterior volta com o histórico e fica antes)
    await ses.esperar(depoisDaRodada(ideia, '.conselho-de-novo button', { habilitado: true }));
    await ses.js(clicar('.conselho-de-novo button'));
    await ses.esperar('Boolean(document.querySelector("#dlg-conselho[open] #conselho-resposta-0"))');
    await ses.js("document.getElementById('conselho-resposta-0').value = 'R$ 25 a marmita'");
  }],
  // v0.99.0: as figurinhas do Tuim — a grade aberta (cada uma desenhada) e a reação embaixo de uma resposta
  ['/chat', 'a grade das figurinhas', async (ses) => {
    await ses.esperar('!document.getElementById("btn-figurinhas").hidden');
    await ses.js(clicar('#btn-figurinhas'));
    await ses.esperar('document.getElementById("dlg-figurinhas").open && document.querySelectorAll("#figurinhas-grade .fig-item svg").length > 10');
  }],
  ['/chat', 'uma reação numa resposta', async (ses) => {
    await ses.esperar('!document.getElementById("texto").disabled');
    await ses.js(`(() => { document.getElementById('texto').value = 'me dá uma ideia'; document.getElementById('form').requestSubmit(); })()`);
    await ses.esperar('Boolean(document.querySelector(".msg-agente .acao-reagir")) && !document.getElementById("app").dataset.ocupado');
    await ses.js(clicar('.msg-agente .acao-reagir'));
    await ses.esperar('document.getElementById("dlg-reacao").open && document.querySelectorAll("#reacoes-grade .reacao-item").length > 3');
    await ses.js(clicar('#reacoes-grade .reacao-item'));
    await ses.esperar('Boolean(document.querySelector(".msg-agente .reacao"))');
    await ses.js(`document.querySelector('.msg-agente .reacao').scrollIntoView({ block: 'center' })`);
  }],
  // v0.114.0: a janela que procura uma cidade para a previsão do tempo, com as achadas
  ['/dia', 'procurar uma cidade', async (ses) => {
    await ses.esperar('document.querySelectorAll("#cidade option").length === 28');
    await ses.js(clicar('#btn-outra-cidade'));
    await ses.esperar('document.getElementById("dlg-cidade").open');
    await ses.js(`(() => { const c = document.querySelector('#dlg-cidade input'); c.value = 'santa cruz'; c.form.requestSubmit(); })()`);
    await ses.esperar('document.querySelectorAll("#dlg-cidade li button").length === 3');
  }],
  ['/automacoes', 'os modelos', async (ses) => { await ses.js(clicar('#btn-nova')); await ses.esperar('Boolean(document.querySelector("#dlg-nova[open]"))'); }],
  ['/automacoes', 'um modelo aberto com um nó escolhido', async (ses) => {
    await ses.js(clicar('#btn-nova'));
    await ses.esperar('Boolean(document.querySelector("#dlg-nova[open] #lista-modelos button"))');
    await ses.js(clicar('#lista-modelos button'));
    await ses.esperar('Boolean(document.querySelector("#nos .no"))');
    await ses.js(clicar('#nos .no .no-principal'));
    await ses.esperar('!document.getElementById("painel").hidden');
  }],
  ['/treino', 'o treino montado', async (ses) => { await ses.js(clicar('#btn-ac-montar')); await ses.esperar('!document.getElementById("vista-plano").hidden'); }],
  ['/treino', 'o treino rodando', async (ses) => {
    await ses.js(clicar('#btn-ac-montar'));
    await ses.esperar('!document.getElementById("vista-plano").hidden');
    await ses.js(clicar('#btn-comecar'));
    await ses.esperar('!document.getElementById("vista-academia").hidden || !document.getElementById("vista-aovivo").hidden');
  }],
  ['/treino', 'o treino de futebol', async (ses) => {
    await ses.js(clicar('#aba-treinador'));
    await ses.js(clicar('#btn-montar'));
    await ses.esperar('!document.getElementById("vista-plano").hidden');
  }],
];
/** Os estados todos numa tela, nos dois temas. Cada tela tem o seu arquivo de teste: os dois rodam ao mesmo tempo. */
module.exports = (tela) => { for (const tema of ['light', 'dark']) test(`estados das páginas num navegador de verdade (${tela.nome}, ${tema === 'light' ? 'claro' : 'escuro'}): diálogos, resultados, seleção, lance, notas, nós e treino`, { skip: pular, timeout: 420000 }, async (t) => {
  const s = await subirSite(t);
  // uma conversa guardada, para o menu da conversa
  {
    const nav = new Navegador({ executavel: CHROME, permitirLocal: true, navegacaoBarrada: () => null });
    await nav.iniciar();
    try {
      const ses = A.criarSessao(nav);
      await ses.abrir(s.endereco('/chat'));
      await ses.esperar('!document.getElementById("texto").disabled');
      await ses.js(`(() => { document.getElementById('texto').value = 'põe a loja no ar'; document.getElementById('form').requestSubmit(); })()`);
      await ses.esperar('document.body.innerText.includes("a loja responde")');
    } finally {
      await nav.fechar();
    }
  }
  const origem = `http://127.0.0.1:${s.servidor.address().port}`;
  const nav = new Navegador({ executavel: CHROME, permitirLocal: true, navegacaoBarrada: () => null });
  await nav.iniciar();
  try {
    const ses = A.criarSessao(nav);
    ses.mouse = (type, x, y, buttons) => nav.enviar('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', buttons, clickCount: type === 'mouseMoved' ? 0 : 1, pointerType: 'mouse' });
    await ses.emular(tela, tema);
    for (const [pagina, nome, fazer] of ESTADOS) {
      // cada estado começa limpo: o treino, a música e o design guardam o que a pessoa fez (a chave da sessão volta
      // pelo fragmento do endereço)
      await ses.abrir('about:blank', { espera: 0 });
      await nav.enviar('Storage.clearDataForOrigin', { origin: origem, storageTypes: 'all' });
      await ses.abrir(s.endereco(pagina));
      await fazer(ses, tela);
      await A.dormir(300);
      const achados = await ses.problemas();
      assert.deepEqual(achados, [], `${tela.nome}/${tema} ${pagina} (${nome}):\n  - ${achados.join('\n  - ')}`);
    }
  } finally {
    await nav.fechar();
  }
}); };

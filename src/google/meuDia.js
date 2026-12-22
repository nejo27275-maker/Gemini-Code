// src/google/meuDia.js (v0.105.0) — a página "Meu dia" lendo o Google, num lugar só: o servidor do aparelho
// (src/site/servidor.js) e a versão web (empacotado no servicos-web.js, com o acesso que a pessoa deu ao Google no
// navegador) usam as mesmas funções. Nada disto vai para a IA. Os textos de fora já chegam limpos de servicos.js.
//  - dia: a agenda de hoje e de amanhã, as tarefas, os e-mails não lidos (a Principal primeiro) e os arquivos do Drive
//    mexidos por último; cada parte com o seu erro (uma que falha não derruba as outras).
//  - procurar: e-mails, arquivos e compromissos (de 30 dias atrás a 11 meses à frente).
//  - lerEmail / lerArquivo: o leitor da página (abrir aqui não marca o e-mail como lido: o acesso é só de leitura).
'use strict';

const S = require('./servicos');

const isoOuNada = (d) => (d instanceof Date && !Number.isNaN(d.getTime()) ? d.toISOString() : null);
const LEGIVEIS = new Set(['documento', 'planilha', 'apresentação', 'texto']);
// numa linha: sem os controles C0 (o termo da busca vem da página)
const semControlesC0 = (t) => Array.from(String(t), (c) => { const cp = c.codePointAt(0); return cp < 0x20 || cp === 0x7f ? ' ' : c; }).join('');
const limpo = (t) => require('../ui/textoSeguro').semControlesInvisiveis(String(t ?? ''));

/** Um compromisso para a página (o mesmo formato no dia e na busca). */
const eventoParaPagina = (agora) => (x) => ({
  titulo: x.titulo, inicio: isoOuNada(x.inicio), fim: isoOuNada(x.fim), diaTodo: x.diaTodo, local: x.local, agenda: x.agenda,
  quando: S.quandoDoEvento(x), passou: S.passou(x, agora), ...(x.link ? { link: x.link } : {}),
});
const arquivoParaPagina = (a) => ({ id: a.id, nome: a.nome, tipo: a.tipo, modificado: isoOuNada(a.modificado), legivel: LEGIVEIS.has(a.tipo), ...(a.link ? { link: a.link } : {}) });
const emailParaPagina = (m) => ({ id: m.id, de: m.de, assunto: m.assunto, trecho: m.trecho, data: isoOuNada(m.data), naoLido: Boolean(m.naoLido), link: S.linkDoEmail(m.id) });

/** O termo de uma busca da página (de 2 a 120 letras, numa linha) ou '' se não serve. */
function termoDaBusca(t) {
  const termo = typeof t === 'string' ? semControlesC0(limpo(t)).replace(/\s+/g, ' ').trim() : '';
  return termo.length < 2 || termo.length > 120 ? '' : termo;
}

/**
 * O dia: { conectado, agora, servicos, conta, erros, hoje?, amanha?, tarefas?, emails?, drive? }.
 * `textoDeErro` limpa o erro de uma parte para a página.
 */
async function lerDia({ api, servicos, conta = '', agora = new Date(), textoDeErro = (e) => limpo((e && e.message) || e).slice(0, 300) }) {
  const tem = (x) => servicos.includes(x);
  const momento = agora;
  const d0 = new Date(momento.getFullYear(), momento.getMonth(), momento.getDate());
  const d1 = new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() + 1);
  const d2 = new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() + 2);
  const out = { conectado: true, agora: momento.toISOString(), servicos, conta: limpo(conta), erros: {} };
  const parte = async (nome, fn) => { try { await fn(); } catch (err) { out.erros[nome] = textoDeErro(err); } };
  await Promise.all([
    tem('agenda') && parte('agenda', async () => {
      const r = await S.eventos(api, { intervalo: { ini: d0, fim: d2, rotulo: 'hoje e amanhã' }, max: S.MAX_EVENTOS, agora: momento });
      const doDia = (a, b) => r.eventos.filter((x) => x.inicio < b && (Number.isNaN(x.fim.getTime()) ? x.inicio >= a : x.fim > a));
      const paraPagina = eventoParaPagina(momento);
      out.hoje = doDia(d0, d1).map(paraPagina);
      out.amanha = doDia(d1, d2).map(paraPagina);
      if (r.falhas.length) out.erros.agendas = `não consegui ler: ${r.falhas.join(', ')}`;
    }),
    tem('tarefas') && parte('tarefas', async () => {
      const itens = [];
      for (const l of await S.tarefas(api)) for (const t of l.itens) itens.push({ titulo: t.titulo, notas: t.notas, prazo: t.prazo, lista: l.lista, situacao: S.situacaoDaTarefa(t, momento) });
      itens.sort((a, b) => (a.prazo || '9999').localeCompare(b.prazo || '9999'));
      out.tarefas = itens.slice(0, 50);
    }),
    tem('gmail') && parte('emails', async () => {
      // a Principal primeiro (sem promoções e redes sociais); sem nada nela (ou sem as categorias do Gmail), a caixa toda
      const [contagem, principal] = await Promise.all([S.naoLidos(api), S.buscarEmails(api, { busca: 'in:inbox category:primary', naoLidos: true, max: 10 })]);
      let busca = principal;
      let onde = 'principal';
      if (!principal.emails.length && contagem.naoLidos > 0) { busca = await S.buscarEmails(api, { busca: 'in:inbox', naoLidos: true, max: 10 }); onde = 'entrada'; }
      out.emails = { naoLidos: contagem.naoLidos, total: contagem.total, onde, lista: busca.emails.map(emailParaPagina) };
    }),
    tem('drive') && parte('drive', async () => {
      const lista = await S.arquivos(api, { max: 5 });
      out.drive = lista.map(arquivoParaPagina);
    }),
  ]);
  return out;
}

/** A busca: { termo, servicos, erros, emails?, arquivos?, compromissos? }. */
async function procurar({ api, servicos, termo, agora = new Date(), textoDeErro = (e) => limpo((e && e.message) || e).slice(0, 300) }) {
  const tem = (x) => servicos.includes(x);
  const out = { termo, servicos, erros: {} };
  const parte = async (nome, fn) => { try { await fn(); } catch (err) { out.erros[nome] = textoDeErro(err); } };
  await Promise.all([
    tem('gmail') && parte('emails', async () => { out.emails = (await S.buscarEmails(api, { busca: termo, max: 10 })).emails.map(emailParaPagina); }),
    tem('drive') && parte('arquivos', async () => { out.arquivos = (await S.arquivos(api, { busca: termo, max: 10 })).map(arquivoParaPagina); }),
    tem('agenda') && parte('compromissos', async () => {
      const ini = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() - 30);
      const fim = new Date(ini.getFullYear(), ini.getMonth(), ini.getDate() + 365);
      const r = await S.eventos(api, { intervalo: { ini, fim, rotulo: 'de 30 dias atrás a 11 meses à frente' }, busca: termo, max: 10, agora });
      out.compromissos = r.eventos.map(eventoParaPagina(agora));
      if (r.falhas.length) out.erros.agendas = `não consegui ler: ${r.falhas.join(', ')}`;
    }),
  ]);
  return out;
}

/** Um e-mail para o leitor da página. */
async function lerEmail(api, id) {
  const m = await S.lerEmail(api, id);
  return {
    id: m.id, de: m.de, para: m.para, assunto: m.assunto, data: isoOuNada(m.data), texto: m.texto, naoLido: Boolean(m.naoLido),
    anexos: m.anexos.map((a) => ({ nome: a.nome, tamanho: a.tamanho })), link: S.linkDoEmail(m.id),
  };
}

/** Um arquivo do Drive para o leitor da página. */
async function lerArquivo(api, id) {
  const a = await S.lerArquivo(api, id);
  return { ...arquivoParaPagina(a), texto: a.texto || '', cortado: Boolean(a.cortado), ...(a.motivo ? { motivo: a.motivo } : {}) };
}

/** O link do Google Agenda preenchido (quem salva é a pessoa): { url, resumo }. */
function linkDoEvento(corpo) {
  const txt = (v, max) => (typeof v === 'string' ? v.slice(0, max) : undefined);
  const minutos = Number.isInteger(corpo.minutos) ? corpo.minutos : undefined;
  const { url, resumo } = S.linkNovoEvento({ titulo: txt(corpo.titulo, 300), inicio: txt(corpo.inicio, 60), fim: txt(corpo.fim, 60), minutos, local: txt(corpo.local, 300), detalhes: txt(corpo.detalhes, 2000) });
  return { url, resumo: limpo(resumo) };
}

module.exports = { lerDia, procurar, lerEmail, lerArquivo, linkDoEvento, termoDaBusca, eventoParaPagina, arquivoParaPagina, emailParaPagina, isoOuNada, LEGIVEIS };

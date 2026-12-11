// src/protecaoCommands.js (v0.58.0) — "gemini-code protecao ...": a proteção do celular pelo terminal, sem IA.
// O que só lê roda direto; o que muda o celular (neutralizar, remover, reativar, socorro, DNS, vigiar --agir)
// pergunta antes, aqui mesmo. A senha é digitada sem aparecer e nunca sai deste processo inteira.
'use strict';

const L = (nivel, texto) => ({ nivel, texto });

const AJUDA_COMANDOS = [
  'Proteção do celular (sem IA; o que muda alguma coisa sempre pergunta antes):',
  '  gemini-code protecao                          o relatório: aparelho, apps, Wi-Fi e DNS, com uma nota de 0 a 100',
  '  gemini-code protecao apps [--todos]           os apps com poderes perigosos (cobrir a tela, controlar, bloquear)',
  '  gemini-code protecao app PACOTE               um app em detalhe: de onde veio, permissões, o que pode fazer',
  '  gemini-code protecao apk PACOTE               o APK do app por dentro (engenharia reversa, só leitura)',
  '  gemini-code protecao neutralizar PACOTE       tira os poderes e para o app NA HORA (dá para desfazer)',
  '  gemini-code protecao remover PACOTE           neutraliza e desinstala (se for administrador, abre a tela para tirar)',
  '  gemini-code protecao reativar PACOTE          liga de novo um app neutralizado (os poderes não voltam sozinhos)',
  '  gemini-code protecao socorro                  tela preta, celular controlado ou bloqueado: neutraliza os apps em PERIGO',
  '  gemini-code protecao vigiar [--agir] [--intervalo 30]   avisa (com --agir, para sozinho) quem ganhar poderes perigosos',
  '  gemini-code protecao confiar PACOTE | desconfiar PACOTE | confiaveis',
  '  gemini-code protecao dns [familia|anuncios|adulto|rigoroso|seguranca|quad9|privado|desligar] [--host NOME] [--forcar]',
  '                                                bloqueia anúncios, +18 e golpes no celular inteiro (DNS privado)',
  '  gemini-code protecao rede [--aparelhos] [--sem-testes]   o Wi-Fi: senha, alguém no meio, portal, VPN e DNS',
  '  gemini-code protecao vpn [--abrir]            se há VPN, e como ligar uma de confiança',
  '  gemini-code protecao link URL [--sem-consulta]   isto é golpe? (o link não é aberto)',
  '  gemini-code protecao mensagem "TEXTO"         os sinais de golpe numa mensagem (ou cole pelo stdin)',
  '  gemini-code protecao senha                    a sua senha é forte? já vazou? (digitada sem aparecer)',
  '  gemini-code protecao senha gerar [--tamanho 16] [--copiar]',
  '  gemini-code protecao dicas                    para não cair em golpe (e o que fazer se caiu)',
  '  gemini-code protecao aliado                   cria o aliado "guardiao" (pelo chat, pela voz e pelo site)',
  'Em todos: --alvo IP:PORTA (ou o serial) escolhe o aparelho do adb.',
];

const SUBCOMANDOS = new Set(['verificar', 'apps', 'app', 'apk', 'neutralizar', 'remover', 'reativar', 'socorro', 'vigiar', 'confiar', 'desconfiar', 'confiaveis',
  'dns', 'rede', 'vpn', 'link', 'mensagem', 'senha', 'dicas', 'aliado', 'ajuda']);
const APELIDOS = { relatorio: 'verificar', 'relatório': 'verificar', checar: 'verificar', 'confiáveis': 'confiaveis', help: 'ajuda', '--help': 'ajuda', sos: 'socorro', wifi: 'rede', 'wi-fi': 'rede', golpe: 'mensagem' };
const COM_VALOR = new Set(['alvo', 'intervalo', 'tamanho', 'host']);
const SEM_VALOR = new Set(['todos', 'agir', 'forcar', 'aparelhos', 'sem-testes', 'sem-consulta', 'copiar', 'abrir']);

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

const sim = (r) => ['s', 'sim', 'y', 'yes'].includes(String(r || '').trim().toLowerCase());
const NIVEL_DA_MARCA = { '✖': 'erro', '!': 'aviso', '✓': 'ok' };
/** Linhas de texto (dos módulos) com cor: a marca do começo diz o nível; o detalhe recuado fica apagado. */
const colorir = (linhas) => linhas.map((t) => L(/^ {4}/.test(t) ? 'dim' : NIVEL_DA_MARCA[t[0]] || 'texto', t));

/**
 * @param {string[]} args depois de "protecao"
 * @param {{ protecao?, conectar?, ask?, perguntarSegredos?, imprimir?, lerStdin?, notificar?, aliados?, termux?, fetchFn?, sinal? }} deps
 */
async function executar(args, deps = {}) {
  const p = deps.protecao || require('./protecao');
  const ask = deps.ask || ((q) => require('./ui/prompt').ask(q));
  const imprimir = deps.imprimir || ((l) => console.log(l.texto));
  const out = [];
  const falha = (texto, extra = []) => ({ linhas: [...out, L('erro', `Erro: ${texto}`), ...extra], codigo: 1 });
  const [bruto, ...resto] = args;
  const pedidoSub = String(bruto || '').toLowerCase();
  const sub = (Object.prototype.hasOwnProperty.call(APELIDOS, pedidoSub) ? APELIDOS[pedidoSub] : '') || pedidoSub || 'verificar';
  if (sub === 'ajuda') return { linhas: [...AJUDA_COMANDOS, '', ...p.COMO_LIGAR_ADB].map((t) => L('texto', t)), codigo: 0 };
  if (!SUBCOMANDOS.has(sub)) return falha(`não conheço "${bruto}". Veja: gemini-code protecao ajuda`);
  let f;
  try { f = lerFlags(bruto ? resto : []); } catch (e) { return falha(e.message); }
  const pacote = f._[0];
  const conectar = deps.conectar || ((alvo) => p.conectarAparelho({ alvo }));
  /** A conexão com o celular, ou o erro com a ajuda de como ligar. */
  const precisaAdb = async () => {
    const c = await conectar(f.alvo);
    if (c.erro) return { erro: falha(c.erro, (c.ajuda || []).map((t) => L('dim', t))) };
    return { c };
  };
  const confirmar = async (texto) => sim(await ask(`${texto} (s/N) `));

  try {
    switch (sub) {
      case 'verificar': {
        const c = await conectar(f.alvo);
        if (c.erro) out.push(L('dim', `(sem o adb: ${c.erro} — os apps ficam de fora)`));
        const r = await p.verificarTudo({
          conexao: c.erro ? null : c, testesDeRede: !f['sem-testes'], semAdb: c.erro ? 'Sem o adb, o Android não deixa um app ver os poderes dos outros.' : '',
          coletarRedeFn: (o) => p.rede.coletarRede({ ...o, ...(deps.redeOpcoes || {}) }),
        });
        out.push(...colorir(p.linhasDoRelatorio(r)));
        if (c.erro) out.push(L('dim', 'Para olhar os apps: gemini-code protecao ajuda (ligar a depuração por Wi-Fi uma vez).'));
        return { linhas: out, codigo: 0 };
      }

      case 'apps': {
        const { c, erro } = await precisaAdb();
        if (erro) return erro;
        const r = await p.apps.coletarApps(c.executar, { confiaveis: p.lerConfiaveis() });
        if (r.erro) return falha(r.erro);
        out.push(...colorir(p.linhasDosApps(r.apps, { todos: Boolean(f.todos) })));
        const perigo = r.apps.filter((a) => a.nivel === 'perigo' && a.terceiro && !a.protegido);
        if (perigo.length) out.push(L('aviso', `Se não reconhece: gemini-code protecao neutralizar PACOTE (ou, para todos de uma vez: gemini-code protecao socorro)`));
        if (!f.todos) out.push(L('dim', 'Todos os apps instalados por você: --todos'));
        return { linhas: out, codigo: 0 };
      }

      case 'app': {
        if (!pacote) return falha('informe o pacote: gemini-code protecao app com.exemplo.app');
        const { c, erro } = await precisaAdb();
        if (erro) return erro;
        const d = await p.apps.detalharApp(c.executar, pacote);
        if (d.erro) return falha(d.erro);
        const r = await p.apps.coletarApps(c.executar, { confiaveis: p.lerConfiaveis() });
        const app = r.apps ? r.apps.find((a) => a.pacote === pacote) : null;
        out.push(L('texto', `${pacote}${d.versao ? ` — versão ${d.versao}` : ''}`));
        if (app) {
          out.push(L(app.nivel === 'perigo' ? 'erro' : app.nivel === 'atencao' ? 'aviso' : 'ok', `Nível: ${p.ROTULO[app.nivel]}${app.motivos.length ? ` — ${app.motivos.join('; ')}` : ''}`));
          out.push(L('texto', `Origem: ${app.nomeOrigem}${d.iniciador && d.iniciador !== d.instalador && d.iniciador !== 'null' ? ` (a instalação foi aberta por ${d.iniciador})` : ''}`));
          if (app.poderes.length) out.push(L('texto', `Poderes: ${app.poderes.map((x) => p.apps.PODERES[x] || x).join('; ')}`));
        }
        if (d.instalado) out.push(L('texto', `Instalado em ${d.instalado}${d.atualizado && d.atualizado !== d.instalado ? `, atualizado em ${d.atualizado}` : ''}`));
        if (d.concedidas.length) out.push(L('texto', `Permissões sensíveis liberadas: ${d.concedidas.map((x) => p.apps.PERMISSOES_PERIGOSAS[x]).join(', ')}`));
        if (d.operacoes.length) out.push(L('texto', `Também liberado: ${d.operacoes.map((x) => p.apps.OPERACOES[x]).join(', ')}`));
        out.push(L('dim', `Por dentro (sem executar): gemini-code protecao apk ${pacote}`));
        return { linhas: out, codigo: 0 };
      }

      case 'apk': {
        if (!pacote) return falha('informe o pacote: gemini-code protecao apk com.exemplo.app');
        const { c, erro } = await precisaAdb();
        if (erro) return erro;
        out.push(L('dim', 'Lendo o APK (pode levar alguns segundos)...'));
        const r = await p.apps.analisarApk(c, pacote);
        if (r.erro) return falha(r.erro);
        out.push(...String(r.texto).split('\n').map((t) => L('texto', t)));
        if (r.partes > 1) out.push(L('dim', `(o app tem ${r.partes} partes; esta é a principal)`));
        return { linhas: out, codigo: 0 };
      }

      case 'neutralizar':
      case 'remover':
      case 'reativar': {
        if (!pacote) return falha(`informe o pacote: gemini-code protecao ${sub} com.exemplo.app (a lista: gemini-code protecao apps)`);
        const { c, erro } = await precisaAdb();
        if (erro) return erro;
        if (sub === 'reativar') {
          if (!(await confirmar(`Ligar de novo o app ${pacote}? (os poderes que ele tinha NÃO voltam sozinhos)`))) return { linhas: [L('dim', 'Nada foi feito.')], codigo: 0 };
          const r = await p.reativar(c, pacote);
          if (r.erro) return falha(r.erro);
          out.push(...colorir(p.linhasDosPassos(r.feitos)));
          return { linhas: out, codigo: 0 };
        }
        const r0 = await p.apps.coletarApps(c.executar, { confiaveis: p.lerConfiaveis() });
        if (r0.erro) return falha(r0.erro);
        const proibido = p.apps.podeMexer(pacote, r0.estado);
        if (proibido) return falha(proibido);
        const app = r0.apps.find((a) => a.pacote === pacote);
        const plano = p.apps.planoNeutralizar(pacote, r0.estado);
        out.push(L('texto', `${pacote}${app ? ` — ${p.ROTULO[app.nivel]}${app.motivos[0] ? `: ${app.motivos[0]}` : ''}` : ''}`));
        if (app && app.confiavel) out.push(L('aviso', 'Você marcou este app como confiável.'));
        out.push(L('texto', 'Vou fazer:'), ...plano.map((x) => L('texto', `  - ${x.titulo}`)));
        if (sub === 'remover') out.push(L('texto', '  - desinstalar'));
        for (const l of out.splice(0)) imprimir(l);
        const pergunta = sub === 'remover' ? `DESINSTALAR ${pacote}?` : `Neutralizar ${pacote} agora? (dá para desfazer com: gemini-code protecao reativar ${pacote})`;
        if (!(await confirmar(pergunta))) return { linhas: [L('dim', 'Nada foi feito.')], codigo: 0 };
        if (sub === 'neutralizar') {
          const n = await p.neutralizar(c, pacote, { estado: r0.estado });
          if (n.erro) return falha(n.erro);
          out.push(...colorir(p.linhasDosPassos(n.feitos)));
          if (n.administrador) out.push(L('aviso', `Ele continua administrador do aparelho. Para tirar de vez: gemini-code protecao remover ${pacote}`));
          out.push(L('dim', `Para desfazer: gemini-code protecao reativar ${pacote}`));
          return { linhas: out, codigo: 0 };
        }
        const r = await p.remover(c, pacote, { estado: r0.estado });
        if (r.erro) return falha(r.erro);
        out.push(...colorir(p.linhasDosPassos(r.feitos)));
        if (r.removido) out.push(L('ok', `✓ ${pacote} foi desinstalado.`));
        else if (r.precisaTirarAdministrador) {
          out.push(L('aviso', `O Android não deixou desinstalar: ${pacote} é administrador do aparelho.${r.telaAberta ? ' Abri a tela dos administradores no celular.' : ''}`));
          out.push(...p.apps.COMO_TIRAR_ADMINISTRADOR.map((t) => L('texto', t.replace('PACOTE', pacote))), ...p.apps.MODO_SEGURANCA.map((t) => L('dim', t)));
        } else out.push(L('erro', `Não desinstalou: ${r.saida || 'sem resposta'}. Ele ficou neutralizado (parado e sem poderes).`));
        return { linhas: out, codigo: r.removido ? 0 : 1 };
      }

      case 'socorro': {
        const c = await conectar(f.alvo);
        if (c.erro) {
          out.push(L('erro', `Sem o adb (${c.erro}). Faça assim, pelo próprio celular:`));
          out.push(...p.apps.MODO_SEGURANCA.map((t) => L('texto', t)), ...p.apps.COMO_TIRAR_ADMINISTRADOR.slice(0, 2).map((t) => L('texto', t)));
          out.push(L('texto', ''), ...p.DEPOIS_DO_GOLPE.map((t) => L('aviso', t)), L('texto', ''), ...p.COMO_LIGAR_ADB.map((t) => L('dim', t)));
          return { linhas: out, codigo: 1 };
        }
        const r = await p.apps.coletarApps(c.executar, { confiaveis: p.lerConfiaveis() });
        if (r.erro) return falha(r.erro);
        const alvos = p.paraSocorro(r.apps);
        if (!alvos.length) {
          out.push(L('ok', '✓ Nenhum app em PERIGO agora.'));
          const atencao = r.apps.filter((a) => a.nivel === 'atencao' && a.terceiro && !a.protegido);
          if (atencao.length) out.push(L('aviso', 'Merecem uma olhada:'), ...colorir(p.linhasDosApps(atencao)));
          out.push(L('dim', 'Se a tela continua estranha: reinicie o celular; se voltar, use o modo de segurança:'), ...p.apps.MODO_SEGURANCA.map((t) => L('dim', t)));
          out.push(...p.DEPOIS_DO_GOLPE.map((t) => L('aviso', t)));
          return { linhas: out, codigo: 0 };
        }
        imprimir(L('erro', `${alvos.length} app(s) em PERIGO:`));
        for (const l of colorir(p.linhasDosApps(alvos))) imprimir(l);
        if (!(await confirmar(`Neutralizar ${alvos.length === 1 ? 'este app' : `estes ${alvos.length} apps`} agora (tirar os poderes e parar)?`))) return { linhas: [L('dim', 'Nada foi feito.')], codigo: 0 };
        let admin = false;
        for (const a of alvos) {
          const n = await p.neutralizar(c, a.pacote, { estado: r.estado });
          out.push(L('texto', a.pacote), ...colorir((n.erro ? [`✖ ${n.erro}`] : p.linhasDosPassos(n.feitos)).map((t) => `  ${t}`)));
          if (n.administrador) admin = true;
        }
        if (admin) {
          const aberta = await p.apps.abrirAdministradores(c.executar);
          out.push(L('aviso', `Pelo menos um deles é administrador do aparelho${aberta ? ': abri a tela dos administradores no celular' : ''}.`), ...p.apps.COMO_TIRAR_ADMINISTRADOR.map((t) => L('texto', t)));
        }
        out.push(L('texto', 'Depois de tirar o administrador (se houver), desinstale: gemini-code protecao remover PACOTE'));
        out.push(L('texto', ''), ...p.DEPOIS_DO_GOLPE.map((t) => L('aviso', t)));
        return { linhas: out, codigo: 0 };
      }

      case 'vigiar': {
        const segundos = f.intervalo === undefined ? 30 : Number(f.intervalo);
        if (!Number.isFinite(segundos) || segundos < 10 || segundos > 3600) return falha('--intervalo vai de 10 a 3600 segundos.');
        if (f.agir) {
          imprimir(L('aviso', 'Com --agir, a vigilância NEUTRALIZA SOZINHA (sem perguntar na hora) um app de fora de uma loja que ganhar'));
          imprimir(L('aviso', 'poderes perigosos enquanto ela roda (os apps de agora não: só o que mudar). Nada é desinstalado, e dá para'));
          imprimir(L('aviso', 'desfazer com: gemini-code protecao reativar PACOTE. Apps da loja e os que você marcou como confiáveis só geram aviso.'));
          if (!(await confirmar('Ligar a vigilância que age sozinha?'))) return { linhas: [L('dim', 'Nada foi feito.')], codigo: 0 };
        }
        imprimir(L('texto', `Vigiando a cada ${segundos} s${f.agir ? ', agindo sozinha' : ''}. Deixe o Termux aberto (rode termux-wake-lock antes, para o Android não parar). Ctrl+C para.`));
        const hora = () => new Date().toTimeString().slice(0, 8);
        await p.vigiar({
          conectar: () => conectar(f.alvo), intervaloMs: segundos * 1000, agir: Boolean(f.agir), sinal: deps.sinal, ciclos: deps.ciclos,
          ...(deps.notificar ? { notificar: deps.notificar } : {}), ...(deps.dormir ? { dormir: deps.dormir } : {}),
          aoEvento: (ev) => {
            if (ev.tipo === 'inicio') {
              const ruins = ev.apps.filter((a) => (a.nivel === 'perigo' || a.nivel === 'atencao') && a.terceiro && !a.protegido);
              imprimir(L('ok', `${hora()} ${ev.apps.length} apps lidos. ${ruins.length ? `${ruins.length} já merecem atenção:` : 'Nenhum em perigo agora.'}`));
              for (const l of colorir(p.linhasDosApps(ruins))) imprimir(l);
              if (ruins.some((a) => a.nivel === 'perigo')) imprimir(L('aviso', 'Para parar os que estão em PERIGO agora: gemini-code protecao socorro (em outra aba do Termux)'));
            } else if (ev.tipo === 'neutralizado') {
              imprimir(L('erro', `${hora()} ✖ ${ev.app.pacote} ${ev.oQue} — NEUTRALIZADO (${ev.app.motivos[0] || ''})`));
              for (const l of colorir(p.linhasDosPassos(ev.resultado.feitos || []).map((t) => `    ${t}`))) imprimir(l);
            } else if (ev.tipo === 'aviso') {
              imprimir(L(ev.app.nivel === 'perigo' ? 'erro' : 'aviso', `${hora()} ${p.MARCA[ev.app.nivel]} ${ev.app.pacote} ${ev.oQue} — ${ev.app.motivos[0] || ''}`));
              imprimir(L('dim', `    Se não foi você: gemini-code protecao neutralizar ${ev.app.pacote}`));
            } else if (ev.tipo === 'mudanca') imprimir(L('dim', `${hora()} ${ev.app.pacote}: ${ev.oQue}`));
            else if (ev.tipo === 'sem-adb') imprimir(L('aviso', `${hora()} Perdi o adb (${ev.erro}). Continuo tentando; para reconectar: gemini-code adb conectar 127.0.0.1:PORTA`));
            else if (ev.tipo === 'adb-voltou') imprimir(L('ok', `${hora()} O adb voltou.`));
            else if (ev.tipo === 'erro') imprimir(L('dim', `${hora()} ${ev.erro}`));
          },
        });
        return { linhas: [L('dim', 'Vigilância parada.')], codigo: 0 };
      }

      case 'confiar':
      case 'desconfiar': {
        if (!pacote) return falha(`informe o pacote: gemini-code protecao ${sub} com.exemplo.app`);
        const mudou = sub === 'confiar' ? p.confiar(pacote) : p.desconfiar(pacote);
        if (sub === 'confiar') return { linhas: [L(mudou ? 'ok' : 'dim', mudou ? `${pacote} marcado como confiável: não aparece mais como perigo e a vigilância não age nele.` : `${pacote} já era confiável.`)], codigo: 0 };
        return { linhas: [L(mudou ? 'ok' : 'dim', mudou ? `${pacote} voltou a ser avaliado normalmente.` : `${pacote} não estava na lista.`)], codigo: 0 };
      }
      case 'confiaveis': {
        const lista = p.lerConfiaveis();
        return { linhas: lista.length ? lista.map((x) => L('texto', x)) : [L('dim', 'Nenhum app marcado como confiável. Para marcar: gemini-code protecao confiar PACOTE')], codigo: 0 };
      }

      case 'dns': {
        const pedido = String(f._[0] || '').toLowerCase();
        const perfil = f.host ? null : (pedido ? p.dns.escolherPerfil(pedido) : null);
        if (pedido && pedido !== 'desligar' && pedido !== 'estado' && !perfil && !f.host) return falha(`não conheço o filtro "${pedido}". Os filtros:`, p.dns.listaDePerfis().map((t) => L('texto', t)));
        if (f.host && !p.dns.validarHost(f.host)) return falha(`"${f.host}" não é um nome de servidor válido.`);
        const host = f.host ? f.host.toLowerCase() : perfil && perfil.host;
        const c = await conectar(f.alvo);
        if ((!pedido && !f.host) || pedido === 'estado') {
          if (!c.erro) out.push(...colorir(p.linhasDosAchados(p.dns.avaliarDns(await p.dns.lerEstadoDns(c.executar)))), L('texto', ''));
          out.push(L('texto', 'Os filtros (gemini-code protecao dns NOME):'), ...p.dns.listaDePerfis().map((t) => L('texto', t)));
          out.push(L('texto', '  desligar   volta ao automático do Android (sem filtro)'), L('texto', ''), ...p.dns.LIMITES_DNS.map((t) => L('dim', t)));
          if (c.erro) out.push(L('texto', ''), ...p.dns.comoFazerAMao(p.dns.PERFIS.familia.host).map((t) => L('dim', t)));
          return { linhas: out, codigo: 0 };
        }
        if (c.erro) {
          if (pedido === 'desligar') return falha(`${c.erro}. À mão: Configurações > Rede e internet > DNS privado > Automático.`);
          out.push(L('aviso', `Sem o adb (${c.erro}), não consigo mudar sozinho.`));
          const t = await ((deps.dnsOpcoes && deps.dnsOpcoes.testar) || p.dns.testarTls)(host);
          out.push(L(t.ok ? 'ok' : 'aviso', t.ok ? `✓ Esta rede deixa usar ${host} (testei agora).` : p.dns.textoDoTeste(t, host)));
          out.push(...p.dns.comoFazerAMao(host).map((x) => L('texto', x)));
          return { linhas: out, codigo: 0 };
        }
        if (pedido === 'desligar') {
          if (!(await confirmar('Voltar o DNS privado ao automático (sem filtro)?'))) return { linhas: [L('dim', 'Nada foi feito.')], codigo: 0 };
          const r = await p.dns.desligarDns(c.executar);
          return r.ok ? { linhas: [L('ok', '✓ DNS privado no automático (sem filtro).')], codigo: 0 } : falha(r.erro);
        }
        const descricao = perfil ? `${perfil.nome} (${host}): bloqueia ${perfil.bloqueia}` : `o servidor ${host}`;
        if (!(await confirmar(`Ligar o DNS privado em ${descricao}? Eu testo antes e, se o celular ficar sem internet, volto sozinho.`))) return { linhas: [L('dim', 'Nada foi feito.')], codigo: 0 };
        imprimir(L('dim', 'Testando esta rede e ligando (até uns 20 segundos)...'));
        const r = await p.dns.aplicarDns(c.executar, host, { ...(deps.dnsOpcoes || {}), forcar: Boolean(f.forcar) });
        if (r.teste) return falha(p.dns.textoDoTeste(r.teste, host));
        if (!r.ok) {
          if (r.motivo === 'nao-validou') return falha(`o celular não conseguiu usar ${host} nesta rede${r.revertido ? ', então voltei ao que era' : ` e NÃO consegui voltar (${r.erroVolta}): vá em Configurações > Rede e internet > DNS privado > Automático`}.`);
          return falha(`${r.erro}${r.revertido ? ' (voltei ao que era)' : ''}`);
        }
        out.push(L('ok', `✓ DNS privado ligado: ${perfil ? perfil.nome : host}${r.depois && r.depois.validado ? ' — funcionando' : ''}.`));
        if (r.anuncioBloqueado === true) out.push(L('ok', '✓ Conferi: um endereço de anúncio conhecido já não abre.'));
        else if (r.anuncioBloqueado === false) out.push(L('dim', 'Um endereço de anúncio ainda respondeu (pode ser a memória do celular: some em alguns minutos).'));
        if (r.semPing) out.push(L('dim', '(este celular não tem o "ping" para eu conferir um site; o Android disse que o servidor responde)'));
        out.push(...p.dns.LIMITES_DNS.map((t) => L('dim', t)), L('dim', 'Para voltar: gemini-code protecao dns desligar'));
        return { linhas: out, codigo: 0 };
      }

      case 'rede': {
        const c = await conectar(f.alvo);
        const d = await p.rede.coletarRede({ conexao: c.erro ? null : c, testes: !f['sem-testes'], ...(deps.redeOpcoes || {}) });
        if (c.erro) out.push(L('dim', `(sem o adb: ${c.erro} — vejo menos da rede)`));
        out.push(...colorir(p.linhasDosAchados(p.rede.avaliarRede(d))));
        if (f.aparelhos) {
          if (!d.vizinhos.length) out.push(L('dim', c.erro ? 'A lista de aparelhos da rede precisa do adb.' : 'Nenhum aparelho conversou com o celular há pouco.'));
          else {
            out.push(L('texto', ''), L('texto', 'Aparelhos vistos na rede há pouco (só os que conversaram com o celular):'));
            for (const v of d.vizinhos) out.push(L('texto', `  ${v.ip.padEnd(15)} ${v.mac}${v.ip === d.gateway ? '  (roteador)' : ''}`));
          }
        }
        return { linhas: out, codigo: 0 };
      }

      case 'vpn': {
        const c = await conectar(f.alvo);
        const d = await p.rede.coletarRede({ conexao: c.erro ? null : c, testes: false, ...(deps.redeOpcoes || {}) });
        const sobreVpn = p.rede.avaliarRede(d).filter((a) => /VPN/.test(a.titulo));
        out.push(...colorir(p.linhasDosAchados(sobreVpn)), L('texto', ''), ...p.rede.COMO_VPN.map((t) => L('texto', t)));
        if (f.abrir) {
          if (c.erro) out.push(L('aviso', `Para abrir a tela de VPN daqui, preciso do adb (${c.erro}).`));
          else {
            const r = await c.executar(['am', 'start', '-a', 'android.settings.VPN_SETTINGS']);
            out.push(r.erro ? L('erro', `Não abri: ${r.erro}`) : L('ok', '✓ Abri a tela de VPN no celular.'));
          }
        } else if (!c.erro) out.push(L('dim', 'Para abrir a tela de VPN do celular: gemini-code protecao vpn --abrir'));
        return { linhas: out, codigo: 0 };
      }

      case 'link': {
        const link = f._.join(' ').trim();
        if (!link) return falha('informe o link: gemini-code protecao link https://site.com/pagina');
        const r = await p.golpes.verificarLink(link, { consultar: !f['sem-consulta'], fetchFn: deps.fetchFn });
        if (r.erro) return falha(r.erro);
        out.push(L('texto', `Link: ${r.link}`));
        if (r.host) out.push(L('texto', `Site de verdade: ${r.dominio}${r.hostUnicode && r.hostUnicode !== r.host ? ` (aparece como ${r.hostUnicode})` : ''}`));
        out.push(...colorir(p.linhasDosAchados(r.sinais)));
        out.push(L(r.nivel === 'perigo' ? 'erro' : r.nivel === 'atencao' ? 'aviso' : 'ok', p.golpes.conclusaoDoLink(r)));
        if (r.consulta && !r.consulta.erro) out.push(L('dim', 'Consultei a lista de sites perigosos da Cloudflare (só o nome do site foi; o link não foi aberto).'));
        else if (r.consulta && r.consulta.erro) out.push(L('dim', `A lista da Cloudflare não respondeu (${r.consulta.erro}): valem só os sinais acima.`));
        return { linhas: out, codigo: 0 };
      }

      case 'mensagem': {
        let texto = f._.join(' ').trim();
        if (!texto && deps.lerStdin) texto = String(await deps.lerStdin() || '').trim();
        if (!texto) return falha('mande o texto: gemini-code protecao mensagem "o texto" (ou: termux-clipboard-get | gemini-code protecao mensagem)');
        const r = await p.golpes.verificarMensagem(texto, { consultar: !f['sem-consulta'], fetchFn: deps.fetchFn });
        if (r.erro) return falha(r.erro);
        out.push(...colorir(p.linhasDosAchados(r.sinais)));
        for (const l of r.links) out.push(L('dim', `Link na mensagem: ${l.dominio || l.link} — ${p.ROTULO[l.nivel] || 'ok'}`));
        out.push(L(r.nivel === 'perigo' ? 'erro' : r.nivel === 'atencao' ? 'aviso' : 'ok', r.conclusao));
        return { linhas: out, codigo: 0 };
      }

      case 'senha': {
        if (f._[0] === 'gerar') {
          const nova = p.senha.gerarSenha({ tamanho: f.tamanho });
          out.push(L('ok', nova));
          if (f.copiar) {
            const termux = deps.termux || require('./termuxApi');
            const r = await termux.rodar('termux-clipboard-set', [], { entrada: nova });
            out.push(r.ok ? L('dim', 'Copiada para a área de transferência (cole onde for usar e depois copie outra coisa por cima).') : L('aviso', termux.explicar(r.motivo, { oQue: 'copiar' })));
          }
          out.push(L('dim', 'Guarde num gerenciador de senhas (o do Google já vem no Android). Ela não fica salva em lugar nenhum por aqui.'));
          return { linhas: out, codigo: 0 };
        }
        if (f._.length) return falha('não escreva a senha no comando (ela ficaria no histórico). Rode só: gemini-code protecao senha');
        const perguntar = deps.perguntarSegredos || ((q) => require('./ui/prompt').perguntarSegredos(q));
        const [valor] = await perguntar(['Digite a senha (não aparece na tela; ela não sai daqui): ']);
        if (!valor) return falha('nenhuma senha digitada.');
        const forca = p.senha.forcaDaSenha(valor);
        out.push(L(forca.nivel === 'muito fraca' || forca.nivel === 'fraca' ? 'erro' : forca.nivel === 'razoável' ? 'aviso' : 'ok', `Força: ${forca.nivel} — um computador adivinharia em: ${forca.tempo}`));
        for (const d of forca.dicas) out.push(L('dim', `  ${d}`));
        const v = await p.senha.vezesVazada(valor, { fetchFn: deps.fetchFn });
        if (v.erro) out.push(L('dim', `Vazamentos: ${v.erro}.`));
        else if (v.vezes > 0) out.push(L('erro', `✖ Esta senha apareceu ${v.vezes.toLocaleString('pt-BR')} vez(es) em vazamentos: troque onde ela é usada.`));
        else out.push(L('ok', '✓ Esta senha não aparece nos vazamentos conhecidos (só os 5 primeiros caracteres do código dela foram consultados).'));
        out.push(...p.senha.DICAS_SENHA.map((t) => L('dim', t)));
        return { linhas: out, codigo: 0 };
      }

      case 'dicas': {
        out.push(L('texto', 'Para não cair:'), ...p.golpes.DICAS.map((t) => L('texto', `  - ${t}`)));
        out.push(L('texto', 'Senhas:'), ...p.senha.DICAS_SENHA.map((t) => L('texto', `  - ${t}`)));
        out.push(L('texto', 'Se já caiu:'), ...p.DEPOIS_DO_GOLPE.map((t) => L('aviso', `  ${t}`)));
        return { linhas: out, codigo: 0 };
      }

      case 'aliado': {
        const aliados = deps.aliados || require('./personalAgents').defaultStore;
        const g = require('./protecao/guardiao');
        if (aliados.existe('guardiao')) return { linhas: [L('dim', 'O aliado "guardiao" já existe. Pelo site: gemini-code site --aliado guardiao --abrir (ou: gemini-code aliados chat guardiao).')], codigo: 0 };
        aliados.criar({
          name: 'guardiao', description: 'protege o celular: apps perigosos, tela preta, golpes, links, Wi-Fi e anúncios/+18',
          instructions: g.INSTRUCOES_GUARDIAO, tools: 'protecao', memory: 'confirmar', starters: [...g.INICIADORES_GUARDIAO],
        });
        return { linhas: [L('ok', 'Aliado "guardiao" criado.'), L('dim', 'Pelo site: gemini-code site --aliado guardiao --abrir. No terminal: gemini-code aliados chat guardiao')], codigo: 0 };
      }
      default:
        return falha(`não conheço "${bruto}". Veja: gemini-code protecao ajuda`);
    }
  } catch (e) {
    return falha(String((e && e.message) || e));
  }
}

module.exports = { executar, lerFlags, AJUDA_COMANDOS, SUBCOMANDOS };

'use strict';

// "gemini-code camera ip ..." (v0.103.0): o mesmo serviço do painel (/cameras) e da ferramenta camera_ip, pelo terminal.
// A senha nunca é argumento: o cadastro recebe os NOMES dos segredos do cofre (gemini-code segredos guardar NOME).
const USO = [
  'Uso: gemini-code camera ip listar',
  '     gemini-code camera ip descobrir                              (câmeras ONVIF na rede local)',
  '     gemini-code camera ip perfis <endpoint> [--usuario-cofre NOME --senha-cofre NOME]',
  '     gemini-code camera ip adicionar --id portao --host 192.168.1.50 [--porta 554] --caminho /stream1',
  '                [--nome "Portão"] [--usuario-cofre CAMERA_PORTAO_USUARIO --senha-cofre CAMERA_PORTAO_SENHA]',
  '                [--modo movimento|intervalo|so-movimento|desligada] [--intervalo 10] [--modelo auto|local|nuvem]',
  '     gemini-code camera ip configurar <id> [as mesmas opções de adicionar]',
  '     gemini-code camera ip testar <id>                            (uma imagem: confere endereço, caminho e senha)',
  '     gemini-code camera ip ligar <id> [<id>...]                   (acompanha até Ctrl+C, mostrando os eventos)',
  '     gemini-code camera ip eventos [<id>] [--ultimos 20]',
  '     gemini-code camera ip remover <id>',
  'A senha da câmera fica no cofre: gemini-code segredos guardar CAMERA_PORTAO_SENHA (digitada sem aparecer).',
].join('\n');

function lerOpcoes(args) {
  const o = { _: [] };
  for (let i = 0; i < args.length; i++) {
    const a = String(args[i]);
    if (a.startsWith('--') && i + 1 < args.length) o[a.slice(2)] = String(args[++i]);
    else o._.push(a);
  }
  return o;
}

function dadosDe(o) {
  const d = {};
  for (const [campo, chave] of [['id', 'id'], ['nome', 'nome'], ['host', 'host'], ['porta', 'porta'], ['caminho', 'caminho'], ['url', 'url'], ['usuarioSecret', 'usuario-cofre'], ['senhaSecret', 'senha-cofre'], ['onvifEndpoint', 'onvif']]) {
    if (o[chave] !== undefined) d[campo] = o[chave];
  }
  const analise = {};
  if (o.modo !== undefined) analise.modo = o.modo;
  if (o.intervalo !== undefined) analise.intervaloSeg = Number(o.intervalo);
  if (o.modelo !== undefined) analise.modelo = o.modelo;
  if (o.sensibilidade !== undefined) analise.sensibilidade = Number(o.sensibilidade);
  if (o.fps !== undefined) analise.fps = Number(o.fps);
  if (Object.keys(analise).length) d.analise = analise;
  if (o.alertas !== undefined) d.alertas = { categorias: o.alertas.split(',').map((s) => s.trim()).filter(Boolean) };
  return d;
}

function linhaDeStatus(c) {
  const partes = [`${c.id} (${c.nome})`, `${c.host}:${c.porta}${c.caminho}`, c.estado];
  if (c.autenticada) partes.push(`senha: cofre ${c.segredos.senha}`);
  partes.push(`análise: ${c.analise.modo}`);
  if (c.ultimaFalha) partes.push(`último erro: ${c.ultimaFalha}`);
  return partes.join(' · ');
}

async function camerasIp(args, { log = console.log, sistema, aoParar = (fn) => process.once('SIGINT', fn), esperarFim } = {}) {
  const [acao, ...resto] = args;
  const o = lerOpcoes(resto);
  const s = sistema || require('./agent').obterSistema();
  const { paraTerminal } = require('../ui/textoSeguro');
  const mostrar = (t) => log(paraTerminal(String(t)));
  if (acao === 'listar') {
    const lista = s.listar();
    if (!lista.length) { mostrar('Nenhuma câmera cadastrada. Adicione com: gemini-code camera ip adicionar --id portao --host 192.168.1.50 --caminho /stream1'); return 0; }
    for (const c of lista) mostrar(linhaDeStatus(c));
    return 0;
  }
  if (acao === 'descobrir') {
    const r = await s.descobrirONVIF();
    if (!r.length) mostrar('Nenhuma câmera ONVIF respondeu na rede local (algumas desligam a descoberta: cadastre pelo IP).');
    for (const d of r) mostrar(d.endpoint);
    return 0;
  }
  if (acao === 'perfis') {
    const endpoint = o._[0];
    if (!endpoint) { mostrar(USO); return 1; }
    const r = await s.consultarPerfisONVIF(endpoint, { ...(o['usuario-cofre'] ? { usuarioSecret: o['usuario-cofre'], senhaSecret: o['senha-cofre'] } : {}) });
    for (const p of r.perfis) mostrar(`${p.nome} (${p.token}): ${p.url || 'sem URL RTSP utilizável'}${p.autenticacaoNecessaria ? ' · pede senha' : ''}`);
    return 0;
  }
  if (acao === 'adicionar') {
    const c = s.cadastrar(dadosDe(o), { padraoAnalise: 'painel' });
    mostrar(`Câmera cadastrada (parada): ${linhaDeStatus(c)}\nTeste com: gemini-code camera ip testar ${c.id}`);
    return 0;
  }
  if (acao === 'configurar') {
    const id = o._[0];
    if (!id) { mostrar(USO); return 1; }
    mostrar(linhaDeStatus(await s.atualizar(id, dadosDe(o))));
    return 0;
  }
  if (acao === 'testar') {
    const id = o._[0];
    if (!id) { mostrar(USO); return 1; }
    const r = await s.testar(id);
    mostrar(r.ok ? `OK: imagem recebida em ${r.ms} ms (${r.quadro.length} bytes; autenticação: ${r.autenticacao || 'nenhuma'})` : `Falhou: ${r.erro}`);
    return r.ok ? 0 : 1;
  }
  if (acao === 'remover') {
    const id = o._[0];
    if (!id) { mostrar(USO); return 1; }
    const r = await s.remover(id);
    mostrar(`Câmera ${r.removida} removida.${r.segredos.length ? ` Os segredos ${r.segredos.join(' e ')} continuam no cofre (apague com: gemini-code segredos apagar NOME).` : ''}`);
    return 0;
  }
  if (acao === 'eventos') {
    const limite = Number(o.ultimos) || 20;
    const lista = s.eventos({ cameraId: o._[0], limite });
    if (!lista.length) mostrar('Nenhum evento no histórico.');
    for (const e of lista) mostrar(`${new Date(e.timestamp).toLocaleString('pt-BR')} · ${e.cameraId} · ${e.tipo}${e.quantidade > 1 ? ` (${e.quantidade})` : ''}${e.descricao ? ` · ${e.descricao}` : ''}`);
    return 0;
  }
  if (acao === 'ligar') {
    if (!o._.length) { mostrar(USO); return 1; }
    mostrar('Ligando as câmeras pedidas. As imagens vão ao modelo configurado conforme o modo de análise de cada uma; nada é gravado além dos eventos. Ctrl+C para parar.');
    for (const id of o._) { await s.iniciar(id, { consentimento: true }); mostrar(`${id}: ligada`); }
    let visto = Date.now();
    const timer = setInterval(() => {
      for (const e of s.eventos({ desde: visto + 1 })) {
        if (o._.includes(e.cameraId)) mostrar(`${new Date(e.timestamp).toLocaleTimeString('pt-BR')} · ${e.cameraId} · ${e.tipo}${e.descricao ? ` · ${e.descricao}` : ''}`);
        visto = Math.max(visto, e.timestamp);
      }
    }, 1000);
    await new Promise((resolve) => {
      aoParar(resolve);
      if (esperarFim) esperarFim.then(resolve);
    });
    clearInterval(timer);
    for (const id of o._) await s.parar(id);
    mostrar('Câmeras paradas.');
    return 0;
  }
  mostrar(USO);
  return acao && !['ajuda', 'help', '--help'].includes(acao) ? 1 : 0;
}

module.exports = { camerasIp, dadosDe, USO };

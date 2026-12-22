/* aparelho.js (v0.105.0) — liga o site da versão web ao gemini-code instalado no aparelho da pessoa, pela ponte segura
 * (src/ponte.js, "gemini-code ponte --origem ESTE-SITE"). A porta e o código vão para o cofre deste navegador (as rotas
 * /api/aparelho/* do web-servicos.js); cada pedido só roda depois do "s" no terminal do aparelho. Tudo com textContent. */
(function () {
  'use strict';

  const G = window.GeminiSite;
  const $ = (id) => document.getElementById(id);
  const WEB = G && G.modo === 'web';
  const api = G ? G.criarApi(G.lerToken()) : null;
  if (G) G.registrarApp();

  const SUBS = Object.freeze({
    adb: ['dispositivos', 'info', 'apps', 'estado', 'tela', 'abrir_app', 'abrir_link', 'fechar_app', 'tecla', 'digitar', 'tocar', 'deslizar', 'logcat', 'conectar', 'desconectar', 'parear', 'instalar', 'desinstalar', 'reiniciar', 'shell'],
    usb: ['listar', 'arquivos', 'copiar_para', 'copiar_do', 'ejetar'],
    telefone: ['ligar', 'sms', 'whatsapp', 'email', 'contatos'],
  });
  const EXEMPLOS = Object.freeze({ adb: '{"app": "com.whatsapp"}', usb: '{"id": "sda1", "pasta": "/"}', telefone: '{"numero": "+55 81 99999-9999", "texto": "Oi"}' });

  function status(texto, erro = false) {
    $('status').textContent = texto || '';
    $('status').classList.toggle('erro', Boolean(erro));
  }
  async function pedir(rota, corpo) {
    const r = await api(rota, corpo || {});
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(d.erro || `HTTP ${r.status}`), { status: r.status, recusado: Boolean(d.recusado) });
    return d;
  }

  $('comando-ponte').textContent = `gemini-code ponte --origem ${location.origin}`;
  $('btn-copiar').addEventListener('click', async () => {
    const ok = G && G.copiarTexto ? await G.copiarTexto($('comando-ponte').textContent) : false;
    status(ok ? 'Comando copiado.' : 'Não consegui copiar: selecione o comando e copie.', !ok);
  });

  if (!WEB) {
    status('Esta página é da versão web. No celular, peça direto no chat.', true);
    for (const el of document.querySelectorAll('input, select, textarea, button[type="submit"]')) el.disabled = true;
    return;
  }

  function mostrarPareado(d) {
    $('btn-esquecer').hidden = !d.pareado;
    $('secao-acao').hidden = !d.pareado;
    if (!d.pareado) status('Ainda sem aparelho: siga os 2 passos abaixo.');
    else if (d.ligado) status(`Pareado com o aparelho (porta ${d.porta}). Cada pedido pede o seu "s" lá.`);
    else status(d.erro ? `Pareado, mas: ${d.erro}.` : `Pareado, mas a ponte está desligada. Rode no aparelho: ${d.ligar}`, true);
  }
  async function carregar() {
    try { mostrarPareado(await pedir('/api/aparelho/estado')); } catch (e) { status(`Não consegui conferir: ${e.message}`, true); }
  }

  $('form-parear').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    $('btn-parear').disabled = true;
    status('Falando com o aparelho…');
    try {
      const d = await pedir('/api/aparelho/parear', { porta: Number($('porta').value.trim()), codigo: $('codigo').value.trim() });
      $('codigo').value = '';
      mostrarPareado(d);
    } catch (e) { status(`Não pareei: ${e.message}.`, true); } finally { $('btn-parear').disabled = false; }
  });
  $('btn-esquecer').addEventListener('click', async () => {
    try { mostrarPareado(await pedir('/api/aparelho/esquecer')); } catch (e) { status(`Não consegui: ${e.message}`, true); }
  });

  function ajustarCampos() {
    const a = $('acao').value;
    $('caixa-comando').hidden = a !== 'shell';
    $('caixa-caminho').hidden = !['ler', 'escrever', 'listar'].includes(a);
    $('caixa-conteudo').hidden = a !== 'escrever';
    const temSub = Object.prototype.hasOwnProperty.call(SUBS, a);
    $('caixa-sub').hidden = !temSub;
    $('caixa-detalhes').hidden = !temSub;
    if (temSub) {
      $('sub').replaceChildren(...SUBS[a].map((s) => { const o = document.createElement('option'); o.value = s; o.textContent = s.replace(/_/g, ' '); return o; }));
      $('detalhes').placeholder = EXEMPLOS[a];
    }
  }
  $('acao').addEventListener('change', ajustarCampos);
  ajustarCampos();

  function argumentos() {
    const a = $('acao').value;
    if (a === 'shell') return { command: $('comando').value };
    if (a === 'ler' || a === 'listar') return { path: $('caminho').value.trim() || '.' };
    if (a === 'escrever') return { path: $('caminho').value.trim(), content: $('conteudo').value };
    let extra = {};
    const t = $('detalhes').value.trim();
    if (t) {
      try { extra = JSON.parse(t); } catch { throw new Error('os detalhes não estão em JSON (veja o exemplo)'); }
      if (!extra || typeof extra !== 'object' || Array.isArray(extra)) throw new Error('os detalhes são um objeto JSON, entre { }');
    }
    return { ...extra, acao: $('sub').value };
  }

  $('form-acao').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    let args;
    try { args = argumentos(); } catch (e) { status(e.message, true); return; }
    if ($('acao').value === 'shell' && !args.command.trim()) { status('Escreva o comando.', true); return; }
    if ($('acao').value === 'escrever' && !args.path) { status('Diga o caminho do arquivo.', true); return; }
    $('btn-pedir').disabled = true;
    status('Esperando o seu "s" no terminal do aparelho (até 90 segundos)…');
    try {
      const d = await pedir('/api/aparelho/acao', { acao: $('acao').value, args });
      $('resultado').textContent = d.resultado || '(sem saída)';
      $('resultado').hidden = false;
      status(d.cortado ? 'Pronto (a saída era grande e veio cortada).' : 'Pronto.');
    } catch (e) {
      status(e.recusado ? 'Recusado no aparelho: nada rodou.' : `Não rodou: ${e.message}.`, true);
    } finally { $('btn-pedir').disabled = false; }
  });

  carregar();
})();

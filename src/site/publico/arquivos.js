/* arquivos.js (v0.106.0) — a página Arquivos da versão web: procurar segredos numa pasta e olhar por dentro de um
 * arquivo (engenharia reversa), com o mesmo código do celular (src/securityScan.js e src/reversa, no pacote
 * arquivos-web.js, com o pouco do Node do node-web.js). O arquivo escolhido é lido só na memória desta página: nada é
 * executado, instalado nem enviado (nem para a IA). Dos segredos, só onde estão e o tipo, nunca o valor. Tudo com
 * textContent. */
(function () {
  'use strict';

  const G = window.GeminiSite;
  const M = window.GeminiModulos;
  const $ = (id) => document.getElementById(id);
  const WEB = G && G.modo === 'web';
  if (G) G.registrarApp();

  const MAX_ARQUIVOS = 20000; // como o securityScan do celular
  const MAX_BYTES_TEXTO = 2 * 1024 * 1024;
  const MAX_ACHADOS = 1000;
  const MAX_AVISOS = 200;
  const MAX_REVERSA = 256 * 1024 * 1024; // o arquivo inteiro vai para a memória da página
  const PULAR = new Set(['.git', 'node_modules', '.next', 'dist', 'build', 'coverage', '.gemini-code', 'vendor']);

  function status(texto, erro = false) {
    $('status').textContent = texto || '';
    $('status').classList.toggle('erro', Boolean(erro));
  }
  const li = (classe, ...partes) => {
    const e = document.createElement('li');
    if (classe) e.className = classe;
    for (const p of partes) e.append(p);
    return e;
  };
  const span = (classe, texto) => { const e = document.createElement('span'); e.className = classe; e.textContent = texto; return e; };
  const tamanho = (n) => (G && G.tamanhoLegivel ? G.tamanhoLegivel(n) : `${n} bytes`);

  if (!WEB || !M || !window.GeminiNode) {
    status(WEB ? 'As ferramentas desta página não carregaram: recarregue a página.' : 'Esta página é da versão web. No celular, peça no chat.', true);
    for (const el of document.querySelectorAll('input, select, button')) el.disabled = true;
    return;
  }
  const carregar = (nome) => M.carregar(nome);

  // ---------------------------------------------------------------------------
  // Procurar segredos: as mesmas regras do celular (acharNoTexto), arquivo por arquivo
  // ---------------------------------------------------------------------------
  let procurando = false;
  async function procurar(lista) {
    if (procurando) return;
    const arquivos = [...lista];
    if (!arquivos.length) return;
    procurando = true;
    const S = carregar('securityScan.js');
    const achados = [];
    const avisos = [];
    const avisar = (t) => { if (avisos.length < MAX_AVISOS) avisos.push(t); };
    let lidos = 0;
    let cortado = false;
    $('seg-lista').replaceChildren();
    $('seg-avisos').replaceChildren();
    try {
      const nome = (f) => f.webkitRelativePath || f.name;
      const validos = arquivos.filter((f) => !nome(f).split('/').slice(0, -1).some((p) => PULAR.has(p)));
      if (validos.length > MAX_ARQUIVOS) avisar(`São ${validos.length} arquivos: olhei os ${MAX_ARQUIVOS} primeiros.`);
      const fila = validos.slice(0, MAX_ARQUIVOS);
      for (let i = 0; i < fila.length; i++) {
        const f = fila[i];
        if (i % 25 === 0) $('seg-resumo').textContent = `Lendo ${i + 1} de ${fila.length}…`;
        if (f.size > MAX_BYTES_TEXTO) { avisar(`${nome(f)}: maior que ${tamanho(MAX_BYTES_TEXTO)}, não li.`); continue; }
        let texto;
        try { texto = await f.text(); } catch { avisar(`${nome(f)}: o navegador não deixou ler.`); continue; }
        lidos++;
        const r = S.acharNoTexto(texto, nome(f), { max: MAX_ACHADOS - achados.length });
        achados.push(...r.findings);
        if (r.truncated) cortado = true;
      }
      if (cortado) avisar(`Mais de ${MAX_ACHADOS} ocorrências: mostrei as primeiras.`);
      const completo = !avisos.length && !cortado;
      $('seg-resumo').textContent = `${lidos} arquivo(s) lido(s) aqui no navegador. ` + (achados.length
        ? `${achados.length} ocorrência(s) possível(is): confira cada uma à mão e, se for uma chave de verdade, troque-a no serviço dela (apagar do código não basta).`
        : completo ? 'Nenhum padrão conhecido encontrado. Isso não garante que não há segredos.' : 'Nenhum padrão conhecido nos arquivos lidos, mas nem tudo foi lido (veja os avisos).');
      for (const a of achados) $('seg-lista').append(li('', span('onde', `${a.file}:${a.line}`), document.createTextNode(' '), span('tipo', a.type)));
      for (const a of avisos) $('seg-avisos').append(li('', a));
      status('');
    } catch (e) {
      status(`Não consegui procurar: ${e.message}`, true);
    } finally {
      procurando = false;
    }
  }
  for (const id of ['seg-pasta', 'seg-arquivos']) {
    $(id).addEventListener('change', (ev) => { procurar(ev.target.files || []); ev.target.value = ''; });
  }

  // ---------------------------------------------------------------------------
  // Olhar por dentro: a reversa do celular, com o arquivo só na memória (ArquivoNaMemoria)
  // ---------------------------------------------------------------------------
  let arquivo = null; // { nome, buf }
  let outro = null;
  async function lerArquivo(f) {
    if (f.size > MAX_REVERSA) throw new Error(`o arquivo tem ${tamanho(f.size)}; aqui no navegador vai até ${tamanho(MAX_REVERSA)}`);
    const ab = await f.arrayBuffer();
    return { nome: f.name, buf: window.GeminiNode.Buffer.from(ab) };
  }
  const naMemoria = (a) => new (carregar('reversa/arquivo.js').ArquivoNaMemoria)(a.nome, a.buf);

  function ajustarCampos() {
    const acao = $('rev-acao').value;
    const comFiltro = ['textos', 'arquivos', 'codigo', 'simbolos', 'buscar'].includes(acao);
    $('rev-caixa-filtro').hidden = !comFiltro;
    $('rev-rotulo-filtro').textContent = acao === 'buscar' ? 'Texto para buscar' : 'Filtro (opcional)';
    $('rev-filtro').required = acao === 'buscar';
    $('rev-caixa-dentro').hidden = acao === 'comparar';
    $('rev-caixa-outro').hidden = acao !== 'comparar';
  }
  $('rev-acao').addEventListener('change', ajustarCampos);

  $('rev-arquivo').addEventListener('change', (ev) => { const f = ev.target.files && ev.target.files[0]; ev.target.value = ''; olhar(f); });
  G.soltarArquivos($('rev-soltar'), ([f]) => olhar(f));
  async function olhar(f) {
    if (!f) return;
    arquivo = null;
    $('rev-form').hidden = true;
    $('rev-resultado').hidden = true;
    $('btn-rev-copiar').hidden = true;
    status(`Lendo ${f.name}…`);
    try {
      arquivo = await lerArquivo(f);
      $('rev-nome').textContent = `${f.name} (${tamanho(f.size)}), só na memória desta página.`;
      $('rev-form').hidden = false;
      ajustarCampos();
      status('');
      ver(); // o resumo logo de cara
    } catch (e) {
      status(`Não consegui ler: ${e.message}.`, true);
    }
  }
  $('rev-outro').addEventListener('change', async (ev) => {
    const f = ev.target.files && ev.target.files[0];
    ev.target.value = '';
    if (!f) return;
    try {
      outro = await lerArquivo(f);
      $('rev-outro-nome').textContent = `${f.name} (${tamanho(f.size)})`;
    } catch (e) {
      outro = null;
      status(`Não consegui ler: ${e.message}.`, true);
    }
  });

  let vendo = false;
  async function ver() {
    if (!arquivo || vendo) return;
    const acao = $('rev-acao').value;
    const filtro = $('rev-filtro').value.trim();
    const dentro = $('rev-dentro').value.trim() || undefined;
    if (acao === 'buscar' && !filtro) { status('Escreva o texto para buscar.', true); return; }
    if (acao === 'comparar' && !outro) { status('Escolha o outro arquivo para comparar.', true); return; }
    vendo = true;
    $('btn-rev').disabled = true;
    status('Lendo por dentro…');
    try {
      const R = carregar('reversa/index.js');
      const a = naMemoria(arquivo);
      const opcoes = acao === 'buscar' ? { texto: filtro, dentro } : { ...(filtro ? { filtro } : {}), dentro };
      const texto = acao === 'comparar' ? await R.comparar(a, naMemoria(outro)) : await R[acao](a, opcoes);
      $('rev-resultado').textContent = String(texto);
      $('rev-resultado').hidden = false;
      $('btn-rev-copiar').hidden = false;
      status('');
    } catch (e) {
      $('rev-resultado').textContent = `Erro: ${e.message}`;
      $('rev-resultado').hidden = false;
      status('');
    } finally {
      vendo = false;
      $('btn-rev').disabled = false;
    }
  }
  $('rev-form').addEventListener('submit', (ev) => { ev.preventDefault(); ver(); });
  $('btn-rev-copiar').addEventListener('click', () => G.copiarTexto($('rev-resultado').textContent, $('btn-rev-copiar')));
})();

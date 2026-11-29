# Entrega v0.59.0 — criador de design, app no celular e economia de crédito

## Criador de design (como o Figma)

- **`src/site/publico/design-nucleo.js`** (puro, UMD: `window.DesignNucleo` e `require`):
  - o modelo: `novaCena`, `padroes` por tipo (quadro, retângulo, elipse, linha, seta, texto, caminho, imagem);
  - **o validador:**
    - `validarElemento`, `validarRecurso`, `validarFonte`, `validarCena`;
    - os limites (`LIMITES`): elementos, pontos no total, bytes de imagem e fonte;
    - o `pai` só aponta para um quadro que existe, e um ciclo de quadros vira solto;
  - **a geometria:** `caixa`, `caixaGirada`, `tocaElemento`, `elementoEm`, `selecionarArea`, `quadroPara`,
    `encaixar` (guias), `alinhar`, `distribuir`, `redimensionar` (proporcional, do centro), `comCaixa`;
  - **os traços:** `simplificar`, `suavizar`, `contornoDoPincel` (largura pela pressão), `dDosNos` (caneta de curvas),
    `caminhoDoTraco`, `caminhoDosNos`;
  - **o texto:** `fonteCss`, `linhasDoTexto` (quebra pela largura), `caixaDoTexto`, com o medidor de verdade da página
    ou o aproximado no Node;
  - **o resto:** `criarHistorico` (150 passos), `elementoSvg`, `paraSVG` (com `@font-face` das fontes usadas),
    `paraHTML` (o site: seções por quadro em `cqw`) e `resumoParaIA` (com `quadro`: coordenadas relativas).
- **`src/site/publico/design.html` / `design.css` / `design.js`:**
  - **a tela:** desenhada com um cache por elemento (só o que mudou é refeito); os quadros recortam o que mora neles;
    as alças, as guias e a seleção vão por cima, em pixels da tela;
  - **o ponteiro:** mouse, dedo e caneta (`getCoalescedEvents`, `pressure`); pinça com dois dedos para o zoom; roda e
    Ctrl+roda;
  - **as ferramentas:** mover (alças, girar, pontas da linha, encaixe, Alt duplica, Shift trava), mão, quadro,
    retângulo, elipse, linha, seta, texto (editor no lugar), caneta de curvas, lápis, pincel, marca-texto, borracha,
    imagem;
  - **o painel:** propriedades (posição, tamanho, giro, letras, cores, borda, sombra, opacidade, travar) e camadas
    (árvore por quadro, esconder, travar);
  - **as fontes:** a lista avisa a que o aparelho não tem; uma fonte enviada entra por `FontFace` e vai no design;
  - **salvar e exportar:** salva sozinho com a versão; conflito traz a versão do servidor (desfazer volta);
    exporta PNG (SVG desenhado num canvas), SVG, site e JSON;
  - **a IA:** a imagem do quadro e o pedido em `/api/conversa`, os eventos (`design` recarrega), as perguntas de
    permissão no painel; no modo sozinho, o Gemini direto com a chave da pessoa e a resposta em JSON por esquema.
- **`src/design/arquivos.js`:** `nomeDoArquivo`, `slug`, `criarArquivos({ pasta })`.
  - `listar`: lê só o começo de cada arquivo;
  - `abrir`: `O_NOFOLLOW`, arquivo comum, até 48 MB;
  - `salvar`: valida, nome livre, conflito por `versao`, tmp + rename, `.bak`;
  - `nomeDoCaminho`.
- **`src/design/eventos.js`:** `avisar`/`observar`.
- **`src/tools/criadorTools.js`:** a ferramenta `design` (`listar`, `ver`, `criar`, `adicionar`, `mudar`, `remover`,
  `exportar`).
  - `quadro` deixa as coordenadas relativas ao quadro;
  - ids pedidos são remapeados se já existirem;
  - a imagem vem de um arquivo do projeto (`src/png.js` `lerImagem`);
  - o texto é medido;
  - mover um quadro leva quem mora nele;
  - exportar nunca sobrescreve.
- **`src/tools/index.js`:** `design` em `SOB_DEMANDA` e em `LIGAVEIS_NA_SESSAO`.
- **`src/stepApproval.js`:** as mudanças do `design` passam pelo `/passo`, com prévia.
- **`src/permissions.js`:** o texto do `design` para as regras é `"<acao> <arquivo>"`.
- **`src/personalAgents.js`:** o preset `design` (`design`, `imagem`, `read_file`, `list_dir`, `web_fetch`).
- **`src/designCommands.js`:** `gemini-code design lista|exportar|app|aliado` (o aliado "designer").
- **`bin/gemini-code.js`:** `design [NOME]` abre o criador; `site --design`; os antigos `design slides|doc|image`
  continuam.

## O site como app

- **`src/site/servidor.js`:**
  - **as rotas:** `/design`, `/design.js`, `/design.css`, `/design-nucleo.js`, `/manifest.webmanifest`, `/sw.js` e
    os ícones (`ICONES`, desenhados na hora);
  - **a CSP:** mais `font-src 'self' data:`, `manifest-src 'self'` e `worker-src 'self'`;
  - **a API dos designs:** `/api/design/lista|abrir|salvar`, com o corpo de até 48 MB só no salvar;
  - **a conversa** (até 6 MB):
    - com `design: { arquivo, quadro, previa }`: a prévia é um PNG conferido, só na memória;
    - o estado do quadro vai em texto marcado como conteúdo;
    - `ligarFerramenta('design')`;
    - o evento `design`;
    - `paraExibicao` corta o contexto do design.
- **`src/site/publico/comum.js`:** `lerToken` guarda a chave também no `localStorage`; `registrarApp` registra o
  service worker.
- **`chat.html`/`index.html`:** o manifesto e os ícones; o botão **Design** no chat.
- **`sw.js`:** guarda só as nossas páginas (rede primeiro); a API nunca passa por ele.
- **`src/site/icones.js`:** a esfera com anel, amostrada 4x4 só nas bordas; versão comum (cantos transparentes) e
  "mascarável" (fundo inteiro).
- **`src/png.js`:** `pngRgba` e `lerImagem` (PNG, GIF, JPEG pelo SOF, WebP VP8/VP8L/VP8X).
- **`src/siteComando.js`:**
  - `abrirSite`: o servidor, as linhas do terminal e o navegador;
  - com a porta em uso pelo nosso site e o registro válido, abre a página nele;
  - `anotarSite`/`siteAnotado` (`SITE_ABERTO_PATH`, 0600, em `PROTECTED_PATHS` e `SECRET_PATHS`) e `enderecoDe`.
- **`src/appCommands.js`:**
  - `app atalho`: `~/.shortcuts` com a marca e os ícones; não sobrescreve atalho alheio; pasta-link recusada;
  - `app android [preparar]`: só a linha `allow-external-apps`, depois de perguntar;
  - `app iphone`.
- **`app/android/`:**
  - `AndroidManifest.xml`: só `com.termux.permission.RUN_COMMAND`, sem internet, `<queries>` do Termux;
  - `Abrir.java` / `AbrirDesign.java`: o comando fixo, o pedido da permissão, `startForegroundService`;
  - `gerar-icones.js` (os mipmaps e o ícone adaptável);
  - `construir.sh` (aapt2, javac, d8, zipalign, apksigner; senha só pelo ambiente);
  - `LEIA-ME.md`.
- **`.github/workflows/apk.yml`:** constrói e guarda o artefato `gemini-code-android`.

## Economia de crédito

- **`src/economia.js`:** `configDoPensamento` (modo e família), `recusouPensamento` e `criarMemoriaDeLeituras`.
- **`src/gemini.js`:** `generationConfig.thinkingConfig` quando o modo pede; de novo sem ele se a API recusar.
- **`src/agent.js`:** passa o `passo` ao provedor e troca uma leitura repetida igual por um aviso; esquece quando o
  histórico é enxugado.
- **`src/usage.js`:** o cache (`cachedContentTokenCount`) e o pensamento (`thoughtsTokenCount`) no `/custo`.
- **`src/configCommands.js`:** `config set-pensamento auto|economico|baixo|alto`.

## Corrigido

- **`design.css`:** `[hidden] { display: none !important; }`. O painel da IA escondido seguia por cima do painel de
  propriedades, pegando os cliques (achado pelo teste no Chromium).

## Testes

- **`tests/design.test.js`** (24): arquivos, núcleo hostil, limites, a ferramenta, as rotas do site, o site já aberto,
  os comandos, o PNG e os ícones, e o app de Android (com o `javac` contra os stubs de `tests/fixtures/android-stubs`).
- **`tests/designNavegador.test.js`** (3): num Chromium de verdade, pelo `src/navegador.js`: o editor inteiro, o celular
  e o app sozinho.
- **`tests/economia.test.js`** (6).
- **Ajustados:**
  - `cli.test.js`: `design ajuda` mostra o uso; `design` abre o criador;
  - `protectedPaths.test.js`: o registro do site;
  - `site.test.js`: 6 MB na conversa, 64 KB nas outras;
  - `siteMidia.test.js`: `LIGAVEIS_NA_SESSAO`;
  - `siteUnico.test.js`: o segundo `site` abre no que já está rodando.

## Não feito ou não testado

- **O APK não foi construído:** este ambiente não tem o Android SDK (os mirrors e o Google Maven são bloqueados). O
  código compila contra stubs da API; o APK sai do workflow do GitHub, que não roda enquanto o pagamento da conta do
  GitHub estiver pendente.
- **iPhone:** só o app da web. Um app nativo precisa de um Mac com o Xcode.
- **A economia** foi conferida no pedido, com uma API falsa. Não foi medida em reais com o Gemini de verdade.

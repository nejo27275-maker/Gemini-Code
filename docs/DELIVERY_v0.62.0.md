# Entrega v0.62.0 — a Bíblia

## O núcleo (`src/biblia/`)

- **`livros.js`** (puro):
  - `LIVROS`: os 73, na ordem católica, com o id USFM, o nome, a abreviação, os capítulos, o testamento e se é
    deuterocanônico;
  - `CANON_66`/`CANON_73`; `normalizar` (acentos, "I"/"primeira", "1ª");
  - `livroDe` e `lerReferencia`: vírgula, ponto ou dois-pontos; "capítulo/versículo"; o livro de um capítulo só;
    "Jó" com acento; erros com uma frase clara;
  - `formatarReferencia`, `VERSICULOS_DO_DIA` (130 referências, sem texto), `versiculoDoDia(data)`;
  - `PLANOS`, `leiturasDoPlano` (os capítulos divididos por igual) e `textoDaLeitura`.
- **`formatos.js`:**
  - `lerUsfm` tira as notas (`\f`, `\x`), a palavra com atributos (`\w`), as linhas de título e de introdução e as
    marcações; junta o versículo que atravessa linhas;
  - `lerVpl`, `ehUsfm`, `ehVpl`, `paraGuardar` e `limparTexto` (controles e bidi fora);
  - os limites: 160 capítulos, 200 versículos, 3000 letras.
- **`textos.js`:**
  - `traducoes`, `traducao(id)` (sem nenhuma: a frase de como instalar), `ler` (capítulo ou trecho, `anterior` e
    `proximo` pulando o que falta), `buscar` (começo de palavra, sem acento);
  - `importar`: ZIP lido na memória pelo leitor da engenharia reversa, pasta sem seguir links, ou arquivo; grava
    numa pasta temporária e só depois troca o nome; recusa o id repetido sem `substituir`;
  - `remover`;
  - `baixarBibliaLivre`: o endereço fixo, `redirect: 'manual'` com até 4 saltos só para `ebible.org` por https,
    `content-length` e o total com teto de 60 MB, prazo, `signal`, e "não é ZIP" recusado.
- **`pessoal.js`:**
  - o plano: `iniciarPlano`, `estadoDoPlano` (o dia pela data local, atrasos, sequência, porcentagem, terminou),
    `marcar`, `pararPlano`;
  - os favoritos: `favoritos`, `favoritar`, `desfavoritar`;
  - JSON 0600, gravação atômica.
- **`index.js`:** junta os três; `versiculoDoDia` com o texto e `textoDoTrecho`.
- **`src/config.js`:** `BIBLIA_DIR` (em `PROTECTED_DIRS`) e `BIBLIA_PESSOAL_DIR` (também em `SECRET_DIRS`).

## As ferramentas e o comando

- **`src/tools/bibliaTools.js`:**
  - `biblia`: `ler`, `buscar`, `versiculo_do_dia`, `livros`, `traducoes`;
  - `biblia_plano`: `plano`, `planos`, `iniciar`, `marcar`, `desmarcar`, `parar`, `favoritos`, `favoritar`,
    `desfavoritar`. Convidado bloqueado, rotina só lê, trocar e parar perguntam.
  - Registro: `src/tools/index.js` (as duas em `SOB_DEMANDA`; só `biblia` em `LIGAVEIS_NA_SESSAO`),
    `src/personalAgents.js` (o preset `biblia`) e `src/permissions.js` (`"<acao> <referencia|termo|plano>"`).
- **`src/bibliaCommands.js`:**
  - a referência direto ou `ler`; `dia`, `buscar`, `livros`, `traducoes`, `baixar` (com o progresso),
    `importar`, `remover` (pergunta);
  - `plano` (`planos`, `iniciar` com `--inicio` por `lerDataHora`, `marcar`, `desmarcar`, `parar`), `favoritos`,
    `favoritar`, `desfavoritar`;
  - `lembrete` (a rotina "lembrete", o id guardado no pessoal) e `aliado`.
- **`bin/gemini-code.js`:**
  - `biblia`/`bíblia`/`bible` sem subcomando abre a página;
  - os subcomandos não pedem a chave de segurança;
  - Ctrl+C para o `baixar`.

## O site

- **`src/site/servidor.js`:**
  - as rotas `/biblia`, `/biblia.js` e `/biblia.css`;
  - a API `/api/biblia/estado|ler|buscar|plano|favoritos|baixar` (um download por vez; o módulo trocável nos
    testes);
  - `contextoDaBiblia`: só números da página; o texto, do disco; até 6000 letras;
  - `MARCA_BIBLIA` fora do histórico; `ligarFerramenta('biblia')`; `endereco('/biblia')`.
- **`src/site/publico/biblia.{html,css,js}`:**
  - o cartão de baixar, o versículo do dia, o plano (chips da leitura de hoje, progresso, atrasos), os favoritos;
  - o leitor: livro, capítulo, setas, letra, ouvir versículo por versículo, marcar com toque ou teclado;
  - a busca num `<dialog>`, a IA e a confirmação própria;
  - onde a pessoa parou e o tamanho da letra ficam no `localStorage`.
- **Também:** `chat.html`/`chat.js` (o botão "Bíblia"), `sw.js` (as páginas no cache), `manifest.webmanifest` (o
  atalho), e `xadrez.css`/`biblia.css` (`a.botao` sem a cor de link).

## Testes

- `tests/biblia.test.js` (16) e `tests/bibliaNavegador.test.js` (1, num Chromium de verdade), com texto inventado.

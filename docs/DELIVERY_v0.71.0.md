# Entrega v0.71.0 — o Google Drive, só para ler

## A conta (`src/google/conta.js`)

- **O escopo novo:** `drive: 'https://www.googleapis.com/auth/drive.readonly'`, com o nome "Drive".
- **Nunca no padrão:** `PADRAO` continua `gmail`, `agenda`, `tarefas`. `lerServicos` sem valor devolve o `PADRAO`.
- **A escolha lembrada (`pedidos` no arquivo da conta):**
  - um `entrar` que deu certo guarda a lista pedida;
  - `entrar` sem lista repete a última (os 7 dias do modo de teste não derrubam o Drive);
  - a renovação recusada (`invalid_grant`) tira os tokens e deixa a escolha;
  - `sair` e trocar de cliente esquecem;
  - uma lista estragada no arquivo vira o `PADRAO`;
  - `estado()` devolve `pedidos` (a página marca a caixa do Drive com ele).

## O Drive (`src/google/servicos.js`)

- **`criarApi`:** agora `pedir` (o pedido conferido, com a renovação no 401), `ler` (JSON) e `lerTexto` (até
  `MAX_BAIXAR`, 512 KB, e se cortou). O 403 leva `status`, como o 404.
- **`arquivos(api, { busca, max })`:**
  - `q`: `trashed = false and mimeType != pasta`, e com a busca `(name contains X or fullText contains X)`;
  - o termo só como literal (`literalDoDrive`: as aspas e as barras escapadas);
  - sem a busca, `orderBy=modifiedTime desc`; com ela, nenhuma ordem (o Drive recusa ordenar com `fullText`);
  - `pageSize` de 1 a 25 (`MAX_ARQUIVOS`), `spaces=drive`, só os campos usados;
  - os ids fora de `ID_OK` ficam de fora.
- **`arquivoDoGoogle`:** o nome limpo (`linha`), o tipo em palavras (`tipoDoArquivo`), a data, o dono e o link só se
  passar `LINK_DRIVE_OK` (`docs.google.com` ou `drive.google.com`).
- **`lerArquivo(api, id)`:**
  - `ID_OK` antes de qualquer pedido;
  - os dados do arquivo primeiro;
  - documento e apresentação: `export` em `text/plain`; planilha: `export` em `text/csv` (a primeira aba);
  - `text/*`, JSON e XML: `alt=media`;
  - o resto (PDF, imagem, vídeo, áudio, formulário, pasta): só o `motivo`, nada baixado;
  - um 403 na exportação vira um texto fixo (o limite de 10 MB ou o download bloqueado), nunca o corpo do Google;
  - o texto limpo (`texto`: sem controles, BOM nem direção) e cortado em `MAX_TEXTO_ARQUIVO` (8000), com `cortado`.
- **`textoDosArquivos` e `textoDoArquivo`:** entre `AVISO_DRIVE` e `[fim dos arquivos]`/`[fim do arquivo]`.
- **`semMarcas`:** um `[` que abre uma das nossas marcas ("fim d...", "CONTEÚDO DE E-MAILS", "ARQUIVOS DO GOOGLE
  DRIVE"...) no texto de fora vira `(`. Vale para o nome e o texto dos arquivos e o texto do e-mail.

## A ferramenta, o terminal e o site

- **A ferramenta `google`:** as ações `arquivos` (`busca`, `max`) e `arquivo` (`id`), do serviço `drive`.
  - Pergunta antes ("procurar no seu Google Drive (...)", "ver os arquivos recentes...", "ler um arquivo...").
  - O "sempre" vale só para o Drive.
  - Sem o Drive na entrada, diz como incluir (`entrar --drive` ou "Conectar também o Drive"), sem perguntar.
  - O arquivo lido termina com o link do Drive, quando há.
- **`gemini-code google`:**
  - `entrar --drive` (soma o Drive aos de sempre, ou aos do `--so`); sem nada, os da última vez;
  - `arquivos [BUSCA] [--max N]` e `arquivo ID`, sem as marcas do modelo no terminal.
- **O site (`/api/google/*`):**
  - `dia`: com o Drive, `drive` traz os 5 recentes (`nome`, `tipo`, `modificado`, `link`); sem ele, nenhum pedido
    ao Drive; um erro vira `erros.drive`;
  - `entrar`: `drive: true` pede o Drive, `drive: false` não, e sem a escolha (ou com outro valor) valem os da
    última vez;
  - `estado`: também `pedidos`.
- **A página "Meu dia":**
  - a caixa "Também o Google Drive" no Conectar (marcada se a última escolha tinha o Drive);
  - a seção "Recentes no Drive", ou, sem o Drive, o convite "Conectar também o Drive" com "Agora não" (guardado no
    `localStorage`);
  - a espera do Google serve para os dois botões e, quando a conta já estava conectada, só o resultado desta
    entrada diz se deu certo (recusar no Google mostra "Não conectou", e a conta antiga continua);
  - `linkGoogle` aceita `docs.google.com` e `drive.google.com`;
  - os não lidos que não aparecem na busca têm um texto honesto.
- **A secretaria:** as instruções falam do Drive (`arquivos`, `arquivo`) e tratam os documentos como informação.

## Robustez: o microfone pelo Termux (`/api/ouvir`)

- **O problema:** a rota confere primeiro se o Termux:API existe (um `await`). Se a página fechava o pedido nesse
  meio-tempo (a pessoa tocou no microfone e logo de novo), o `res.on('close')` era ligado depois do "close" e nunca
  disparava. O `termux-speech-to-text` ficava ligado até `PRAZO_OUVIR_MS`, e o próximo toque recebia 409 ("já estou
  ouvindo").
- **Conferido no Node 22 e no 24:** um "close" ligado depois de o cliente sair não dispara, e `res.destroyed` já é
  `true`.
- **A correção:** depois da conferência, `if (res.destroyed) return` (o microfone nem liga).
- **Como apareceu:** o teste do microfone num Chromium (`tests/siteUnico.test.js`) falhou uma vez na suíte inteira
  e passou 3 de 3 sozinho. A página mostra "ouvindo" antes de o pedido chegar ao servidor; com a máquina carregada,
  o "parar" chegava antes, e o teste esperava um microfone que nem tinha ligado. O teste agora espera o servidor
  começar a ouvir antes de tocar em parar.

## Testes

- **`tests/googleDrive.test.js` (8):**
  - a conta: o Drive só quando pedido, a escolha lembrada depois do `invalid_grant`, esquecida no `sair` e na troca
    de cliente, e a lista estragada;
  - a busca: o literal com aspas e barras, a consulta exata, sem `orderBy` com o termo, os limites, os ids, os
    links, o cabeçalho com o acesso e o texto marcado;
  - a leitura: documento (BOM, ESC e o "[fim do arquivo]" de dentro), planilha em CSV, apresentação cortada, texto
    por `alt=media`, PDF sem baixar, ids estranhos sem pedido nenhum;
  - os erros: a exportação negada (sem o corpo do Google), o arquivo enorme e a API desligada;
  - a ferramenta: sem o Drive, com "n", "s" e "sempre", numa rotina e para um convidado, e o status;
  - o comando: `entrar`, `entrar --drive`, `entrar` de novo, `--so` com `--drive`, `arquivos` e `arquivo`;
  - o site: o dia com e sem o Drive, e o `entrar` com a caixa marcada, desmarcada e sem escolha.
- **`tests/diaNavegador.test.js` (+1, num Chromium):** a caixa no Conectar, os recentes (o nome como texto, só os
  links do Google), o convite com o "Agora não" guardado, somar o Drive e recusar no Google.
- **`tests/siteUnico.test.js` (+1):** o pedido que fecha durante a conferência não liga o microfone, e o próximo
  toque funciona (sem a correção, o teste falha).
- **Ajustados:** `tests/google.test.js` e `tests/meuDia.test.js` (o `estado` tem `pedidos`, a ferramenta tem as
  duas ações novas), `tests/design.test.js` (a versão do APK) e o teste do microfone no navegador (espera o
  servidor começar a ouvir).
- **As suítes inteiras:** 1559 testes no Node 22, no Node 24 e no fuso de São Paulo: 1558 passam, 1 pulado (o da
  pasta sem permissão, que só vale fora do root), nenhuma falha.

## O ambiente desta entrega

- **A sandbox:** os testes dela rodaram com um bubblewrap compilado do código-fonte oficial
  (github.com/containers/bubblewrap), em `/opt/sbxbin`.
- **O `ws` dos testes do cowork:** veio do que o Playwright traz embutido.
- **O Node 20 não estava disponível.** As suítes rodaram no Node 22, no Node 24 e no fuso de São Paulo.

## Limites

- **O Google Drive de verdade não foi testado** (a rede deste ambiente não chega ao Google). Os fatos usados vêm da
  documentação do Google: o limite de 10 MB da exportação, o CSV só da primeira aba e a recusa de ordenar com
  `fullText`.
- **O `drive.readonly` é um escopo restrito:** com o app em teste, para a própria pessoa, funciona; publicar o app
  pediria a verificação do Google.
- **Quem já entrou antes desta versão** precisa entrar de novo com `--drive` (ou pela página) para usar o Drive.

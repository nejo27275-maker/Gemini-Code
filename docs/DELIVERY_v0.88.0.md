# Entrega v0.88.0 — a versão web é o site do celular

Pedido: o site da Vercel tinha trocado a página principal e perdido muita função; a escolha foi "Web igual ao do
celular". Depois: "Continua da aonde parou e deixa perfeito em tudo".

- **De onde partiu:** o commit `5986b5c`. O CI do GitHub não roda desde os commits de 4/12 por causa da cobrança da
  conta (explicado no PR); tudo abaixo foi rodado aqui.
- **O que mudou:**
  - a versão web passa a ser o próprio site do celular, rodando inteiro no navegador: o chat é a página principal, e
    Estudo, Xadrez, Música, Treino e Design funcionam com a chave do Gemini da pessoa;
  - o app de antes vira `/web` (Criar site, Chave e senha, Ajustes);
  - a senha do app vale para o site todo;
  - no celular: a barra do editor de música não passa mais da tela, e a auditoria das páginas agora pega esse tipo de
    erro.

## O "servidor" dentro do navegador (`src/web/publico/web-api.js`)

As páginas do celular chamam `/api/...`. No modo web, `comum.js` manda essas chamadas para
`window.GeminiWebApi.pedir`, que responde dentro do próprio navegador, com os mesmos eventos do site:

- **As rotas:** `/api/conversa` (NDJSON, como no celular), `/api/historico`, `/api/parar`, `/api/limpar`, `/api/chave`,
  `/api/conversas/*` (lista, abrir, renomear, fixar, apagar, exportar), `/api/design/*` e `/api/treino/*`. As outras
  respondem `SO_NO_CELULAR` (404), e uma página trancada recebe 423.
- **O que cada página manda é conferido** com os mesmos núcleos do celular (`contexto-nucleo.js`,
  `conversas-nucleo.js` e o núcleo de cada página), antes de qualquer pedido ao Gemini.
- **A rede:** só `generativelanguage.googleapis.com`, com a chave no cabeçalho `x-goog-api-key`. A CSP de cada página
  (`connect-src`) só permite esse endereço.
- **A conversa é por aba:** o número dela fica no `sessionStorage`, então uma aba nova começa outra conversa, e as
  antigas ficam na lista.

## A IA de cada página, sem as ferramentas do celular

- **O tutor do estudo:** os cartões vêm num bloco ```` ```cartoes ````, que passa pelo núcleo do estudo e vira o
  quadro "Guardar N cartões" da página (o texto do bloco sai da tela; a conversa guarda tudo).
- **O xadrez:** a análise do motor roda num Worker (`/xadrez-motor.js`, profundidade 5, até 1,5 s) e vai junto da
  posição. Sem ela, o professor não afirma qual é o melhor lance.
- **O treino:** `treino-web.js` é o código do celular (`src/treino`, `src/futebol.js`, `src/academia.js`) montado
  para o navegador, com os lembretes fixos (hidratação, "na dúvida, fora") em todo treino. O registro fica cifrado.
- **O design:** a resposta vem em JSON pelo esquema (`resposta`, `remover`, `elementos`), cada elemento passa por
  `validarElemento`, e a gravação usa a `versao` (um design mudado no meio é recusado).
- **A música:** o estúdio inteiro; a IA explica e sugere em texto.

## A senha em todas as páginas (`src/web/publico/web-trava.js`)

- **Trancado:** a página fica coberta e inerte, e a API responde 423.
- **Destrancar uma vez por aba:** a chave dos dados é embrulhada por uma chave HKDF. Ela nasce de uma base não
  exportável no IndexedDB e de um sal no `sessionStorage` da aba. Trocar de página na mesma aba não pede a senha de
  novo.
- **Tranca sozinha** depois de 15 minutos sem uso (nunca no meio de uma resposta), e "Trancar" apaga as sessões de
  todas as abas.
- **Dentro de outro site** (`window.top !== window.self`), cada página fica coberta, só com o link "Abrir direto". Isso
  vale também no GitHub Pages, que não manda `frame-ancestors`.

## Hospedar (`src/webCommands.js`, `vercel.json`)

- **O que é exportado:** `gemini-code webapp exportar` monta as páginas com os endereços sem `.html` (`/estudo`,
  `/xadrez`...), a CSP na meta de cada página e o service worker.
- **A Vercel:** o `vercel.json` é gerado pelo `configDaVercel` (`npm run build:vercel`, `cleanUrls`, os cabeçalhos por
  endereço). Um teste confere que o arquivo do repositório é igual ao gerado.
- **O endereço:** o site precisa ficar na raiz de um domínio.
- **O service worker** (`web-sw.js`, com a versão do `package.json`) guarda só os nossos arquivos, por endereço limpo,
  com a rede primeiro. Ele nunca toca em `/api/` nem em outro endereço. Sem internet, todas as páginas abrem; só a IA
  precisa da rede.

## O que é só do celular

Meu dia, Chaves (a página), Bíblia, Automações, Plugins, o modo voz, o "até terminar" e os anexos ficam escondidos
(`data-so-celular`): eles precisam do gemini-code no Termux.

## Medido

- **O site inteiro num Chromium de verdade** (`tests/webNavegador.test.js`, 4 testes):
  - **a chave:** pelo cartão do chat. O campo esvazia na hora, a chave não fica em lugar nenhum da página e vai só no
    cabeçalho, nunca na URL;
  - **a conversa:**
    - o 503 repetido sozinho, e a resposta cortada que continua de onde parou;
    - o palavrão filtrado na tela;
    - o Ultra caindo para o modelo de sempre, e o modo contínuo trocando de modelo e desligado;
    - o "Continuar de onde parou" e recarregar a página;
  - **o resto do app:** o criador de site isolado no `iframe`, a segurança "família" nos Ajustes e apagar a chave;
  - **a senha:** o pedido melhorado, a conversa encerrada (também depois de recarregar) e a senha:
    - a sessão por aba e a tela da trava;
    - a senha errada que espera, destrancar e "Trancar";
    - "Esqueci a senha";
  - **a IA de cada página:**
    - os cartões do tutor;
    - o FEN e a análise do motor ("Melhores lances para quem joga agora: 1) ...");
    - o treino montado e anotado (a carga aguda de 360, cifrada);
    - os elementos do design no quadro;
  - **o celular (390 px):** nenhuma página nem aba do `/web` rola para o lado. Dentro de outro site, cada página fica
    coberta com "Abrir direto".
- **A auditoria das páginas:** cada página web, cada aba do `/web` e a tela da senha, a 390 px, a 320 px e no
  computador, no tema claro e no escuro. O Tab dá a volta em todas, e nenhuma animação sem fim fica rodando com "menos
  movimento".
- **A largura de verdade:** um script à parte conferiu as páginas do site e da web a 390 e a 320 px. Só a Música
  passava (21 px, a barra do editor) e foi corrigida; a auditoria agora mede pela largura do layout (`clientWidth`).

## Os testes

- **Novos e reescritos:**
  - `tests/webNavegador.test.js`: reescrito; 4 testes, um novo;
  - `tests/web.test.js`: 5 novos (as páginas do celular no modo web, o `vercel.json` igual ao gerado, o treino da web,
    o service worker e o que ele guarda);
  - `tests/paginasAuditoria.test.js`, `tests/paginasTeclado.test.js` e `tests/cofreNavegador.test.js`: as páginas da
    web, a tela da senha e o cofre no chat web.
- **As suítes, no Node 22:**
  - **a suíte inteira:** 2031 testes.
    - Na primeira rodada, 2 falharam: um ainda lia o `index.html` antigo do app (agora `web.html`) e o outro conferia o
      HTML exato do link "Modo voz", que ganhou `data-so-celular`. Os dois foram corrigidos;
    - no commit enviado (`5c46f13`), a suíte inteira de novo: passaram 2030 e 1 foi pulado (o da pasta sem permissão,
      que só vale fora do root). Nenhum falhou;
  - **a segurança:**
    - o `test:security`: 218 de 218;
    - o `security:scan` e o `security:audit`: 0 achados;
    - o `npm audit`: 0 vulnerabilidades;
    - o auditor defensivo: 636 avisos médios (eram 626). Os novos das páginas web e do `webCommands.js` são `.exec(` de
      expressão regular, o mesmo falso positivo de sempre;
    - o Gitleaks no que foi para o commit: nada;
    - a varredura de nomes repetidos: 0;
    - o `codigoLimpo` e o ESLint (sem aviso) passam.

## Limites

- **A IA da web não tem as ferramentas do celular:** ela não mexe em arquivos, não roda comandos e não lê o Google.
- **O que as páginas guardam no navegador não é cifrado:** os cartões do estudo, a partida de xadrez e as músicas. O
  cofre cifra a chave, as conversas, os ajustes, os designs e os treinos.
- **O site da Vercel em produção** só muda quando o `main` receber esta versão (o merge do PR), ou quando o ramo de
  produção for trocado lá. A prévia de cada commit deste ramo fica pronta na Vercel desde esta versão (nos commits
  anteriores, o deploy da prévia falhava).
- **O site precisa ficar na raiz de um domínio** (os endereços são `/estudo`, `/xadrez`...).
- **Nenhum modelo de verdade rodou nos testes:** o Gemini foi simulado. O quanto cada IA segue as instruções não foi
  medido.
- **O Safari e o celular de verdade não foram testados:** o celular foi emulado no Chromium daqui (390 px, toque).

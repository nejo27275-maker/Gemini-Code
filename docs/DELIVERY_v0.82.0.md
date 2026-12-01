# Entrega v0.82.0 — o site fora do ar ou aberto de novo: um aviso claro em todas as páginas

Pedido: "continua de onde parou e melhora ainda mais". O Android fecha o Termux para poupar bateria, e a página do site
(ou o app instalado, que abre do cache) continua aberta. Antes, cada botão dava "Failed to fetch" (em inglês) ou
"HTTP 401" depois de o gemini-code ser aberto de novo, e só o Design avisava.

## O que mudou

- **A faixa em todas as páginas (`comum.js` `criarApi` e `avisoDoServidor`):**
  - **Sem o servidor:** "O gemini-code não está rodando neste aparelho. Abra o Termux e rode:", com o comando daquela
    página:
    - o chat, a voz e os plugins: `gemini-code site --abrir`;
    - as outras páginas: `gemini-code chaves`, `dia`, `design`, `biblia`, `treino` e `automacao`.
  - **Com a chave de antes** (401): "Esta página é de uma vez anterior do site (o gemini-code foi aberto de novo)", com
    o comando que abre o endereço novo.
  - **Os botões:** "Abrir o Termux" (só no Android, o link fixo `intent:#Intent;package=com.termux;end`), "Tentar de
    novo" e "✕" ("Fechar o aviso").
  - **Uma faixa só por vez,** anunciada pelo leitor de tela (`role="alert"`). Ela é montada com `textContent` e o estilo
    pelo CSSOM (a CSP barra `style="..."`).
  - **As cores:** escura no tema claro e clara no tema escuro, como um aviso do sistema. Escura no tema escuro, ela
    sumia no fundo (visto no print). Ela acompanha a troca de tema enquanto está na tela.
  - **O texto do servidor** para a chave que não vale mais (o que a página mostra no lugar dela): "a chave desta página
    não vale mais (o gemini-code foi aberto de novo): abra o endereço que o terminal mostrou". Antes era "token
    inválido".
  - **O site de volta:** o próximo pedido que dá certo tira a faixa de "não está rodando".
  - **Quem chamou** recebe o erro em português (`SEM_SERVIDOR`). O "Parar" (`AbortError`) passa como antes.
  - **No meio de uma resposta** (`eventos`): a conexão que cai vira "a conexão com o gemini-code caiu no meio da
    resposta (o Termux foi fechado?)", com a mesma faixa, em vez do "network error" do navegador. Vale para o chat, a
    voz e os painéis da IA das outras páginas.
  - **O xadrez e a música** funcionam sem o servidor e não mostram nada.
- **Design (`design.js`):** o aviso próprio dele foi tirado; agora é a mesma faixa. O aviso de quando a página abre sem
  chave nenhuma continua.
- **O proxy do navegador do gemini-code (`src/navegador.js` `criarProxy`):**
  - **O que a regra barra** (a rede local, outro site no print): 403, "Bloqueado", como antes.
  - **Um destino que não responde** (recusou, não existe, sem internet) agora é um erro de rede, como sem proxy: no HTTP
    a conexão cai, e o túnel do HTTPS recebe 502. Antes era a página "Bloqueado pelo gemini-code: connect
    ECONNREFUSED". Isso causava três problemas:
    - o `print_site` de um servidor parado fotografava essa página;
    - a ferramenta `browser` dizia "bloqueado" a quem só estava fora do ar;
    - no navegador do gemini-code, o service worker não usava o cache, porque ele só usa quando o pedido falha.
- **O motivo em português (`motivoDeRede`):** o proxy passa o código do erro (`aoFalhar`), e o Navegador devolve o
  `motivo` de cada destino:
  - "127.0.0.1:3000 recusou a conexão: nada está rodando nesse endereço (o servidor está parado?)";
  - "o endereço loja.invalid não existe (confira se está escrito certo)";
  - "não deu para achar ... agora (sem internet?)", "... não respondeu (sem internet, ou o site está fora do ar)".

  O texto do sistema nunca entra. Do endereço, que vem da página, ficam só letras, números e `. - : [ ] _`.
- **A ferramenta `browser`:** mostra o motivo em vez de `net::ERR_EMPTY_RESPONSE`. Na página de erro do próprio Chrome
  (em inglês, "didn't send any data"), ela diz que não há nada do site para ler. Vale também para o clique num link de
  um servidor parado.
- **O `print_site`:** "Parou: a página não carregou (... nada está rodando nesse endereço ...)", e nenhum print.

## A chave do Gemini de outro tamanho (o seu commit `879ca5f`)

- **A sua correção** (`src/web/publico/web-nucleo.js`): a versão web aceitava só "AIza" e mais 35 (39 no total). Agora
  aceita "AIza" e de 20 a 100 de `[0-9A-Za-z_-]`, com a mensagem "formato de chave inválido: confira se você copiou a
  chave completa do Google AI Studio (começa com AIza), sem espaços ou texto extra".
- **O que faltava em volta dela:**
  - **a página da versão web** (`web.js`) ainda mostrava "tem 39 letras e números": agora é a mesma mensagem;
  - **a chave colada no chat** (`segredos-nucleo.js`, `acharSegredos` e `tipoDoValor`): o padrão era só "AIza" e mais
    35. Uma chave de outro tamanho colada no chat do site, no terminal ou na versão web passava sem ser achada, direto
    para a IA e para a conversa guardada. Agora vale de 20 a 100;
  - **`npm run security:scan`:** pega "AIza" e mais 20 ou mais (era 30). Duas chaves de mentira dos testes
    (`designNavegador`, `globTools`) passaram a ser montadas em partes, como as outras do projeto;
  - **o site do Termux** já aceitava qualquer tamanho de 20 a 200 (`/api/chave`), e a redação do `testar` já pegava
    "AIza" e mais 10 ou mais.
- **Os testes:**
  - `tests/web.test.js` esperava a mensagem antiga e falhava depois do commit: foi ajustado, e agora confere chaves de
    20, 30, 45 e 100 (aceitas) e de 19, 101, com espaço, com texto antes e com um caractere invisível (recusadas);
  - `tests/cofre.test.js`: a chave colada de 20, 30, 35, 45 e 100 é achada; "AIzaCurto" e "AIza123" não.

## Os testes

- **`tests/siteForaDoAr.test.js` (novo, num Chromium de verdade):**
  - **o app instalado:** o site é parado e cada uma das 11 páginas abre do cache, sem erro no console e sem
    "Failed to fetch";
  - **a faixa:** o tipo, o texto com o comando da página, os botões e uma só. A página passa na auditoria inteira com
    ela (contraste, toques, nomes, nada saindo da tela);
  - **no Android:** o "Abrir o Termux";
  - **no tema escuro:** a faixa clara passa na auditoria e acompanha a volta ao tema claro;
  - **o mesmo site de volta (a mesma chave):** o "Tentar de novo" e um pedido que dá certo tiram a faixa, e o ✕ fecha;
  - **um site novo na mesma porta (outra chave):** a faixa "de uma vez anterior" em cada página. Pelo endereço novo,
    nenhuma, e a conversa anda;
  - **o Termux fechado no meio de uma resposta:** o chat diz que a conexão caiu, em português, com a faixa e sem
    exceção no console.
- **`tests/navegador.test.js`:**
  - **o proxy:** um destino fora do ar dá erro de rede (e 502 no túnel) e vai para `aoFalhar`; o que a regra barra
    continua 403 e vai só para `aoBloquear`;
  - **`motivoDeRede`:** cada código, o endereço limpo e a chave `host:porta` (IPv6 entre colchetes);
  - **o navegador real:**
    - um servidor parado (http e https) e um nome que não existe dão o motivo, sem a página de erro do Chrome;
    - o clique num link para um servidor parado também.
- **`tests/pedirSegredoPrint.test.js`:** o `print_site` de um servidor parado diz o motivo, não tira print e não chama
  o modelo.
- **Conferido que pegam:**
  - com o proxy antigo (403 para tudo), o teste do app falha logo na primeira página, porque ela não vem do cache;
  - com o leitor antigo da resposta, ele falha no "caiu no meio da resposta".
- **Ajustado:** `tests/design.test.js`, com a versão do APK.
- **As suítes inteiras:** 1686 testes no Node 22, no Node 24 e no fuso de São Paulo, já com o seu commit `879ca5f`.
  - 1685 passam e nenhum falha.
  - 1 é pulado: o da pasta sem permissão, que só vale fora do root.
  - Os testes de navegador rodaram de verdade nas três, não foram pulados (o do app sem o servidor, o do navegador com
    um site parado, o do print e a auditoria das páginas).
  - O Node 20 não estava disponível neste ambiente.
- **Os prints** no celular Android: a faixa no chat com o site parado (claro e escuro) e no "Meu dia" depois de o site
  ser aberto de novo.
- **As checagens:** ESLint sem nenhum problema, a varredura de segredos limpa, o autoteste das avaliações 7/7 e o teste
  de higiene do código.

## Limites

- **O celular de verdade não foi testado.** O Chrome do Android sem o servidor foi simulado com o Chromium daqui: o
  site parado e o service worker servindo do cache.
- **No celular, o Chrome não passa pelo proxy do gemini-code.** O app instalado já abria do cache sem o servidor; o
  que mudou lá é a faixa em todas as páginas. A correção do proxy vale para o navegador do agente, o `print_site` e os
  testes.
- **"Abrir o Termux"** usa o link de intent do Chrome do Android. Outro navegador pode não abrir o app.
- **A chave do Gemini:** nenhuma chave de verdade foi usada nos testes. O intervalo de 20 a 100 é o da sua correção.
  Quem diz se a chave vale é o Google: a versão web e o site perguntam a ele antes de guardar.
- **O motivo** vem do que o proxy viu ao conectar. Um site que responde com erro (500, 404) não é "fora do ar" e
  aparece como a página dele.
- **O Node 20** não estava disponível neste ambiente, e o CI do GitHub não roda (cobrança da conta).

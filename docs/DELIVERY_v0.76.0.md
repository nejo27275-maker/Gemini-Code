# Entrega v0.76.0 — a IA pede a chave quando precisa, e o gemini-code manda print

Guias para a pessoa: `docs/SEGREDOS.md` (a parte 3.1) e `docs/PRINT.md`.

## A IA pede a chave (`pedir_segredo`, `src/tools/segredosTools.js`)

- **O pedido:** o nome passa por `problemaNoNome` (`NOME_OK`, nunca um nome do sistema); o motivo vem sem controles nem
  bidi, com até 200 caracteres. Sem motivo, nada é pedido.
- **Antes de perguntar:**
  - **convidado:** recusa;
  - **rotina** (`perguntasSuspensas`): recusa, e diz como guardar depois;
  - **cofre danificado ou fechado** (a chave de segurança não foi digitada nesta execução): diz o que fazer;
  - **um nome que já está no cofre:** não é pedido; a IA recebe o tipo e os endereços e usa.
- **O valor vai da pessoa direto para `cofre.guardar`:**
  - a IA recebe "Guardado no cofre: NOME (tipo · endereços)", nunca o valor;
  - os espaços das pontas (do copiar e colar) saem;
  - vazio ou só espaço é "agora não", e a IA é orientada a não insistir.
- **No terminal (`prompt.pedirSegredo`):**
  - usa a MESMA interface do chat (o `perguntarSegredos` fecharia a interface, e o chat acaba no `close`), com a saída
    muda enquanto a pessoa digita;
  - a resposta sai do histórico da seta para cima;
  - o Ctrl+C cancela como as outras perguntas.
- **No site:** `definirPedidorDeSegredo` manda o evento `segredo-pedido` (id, nome, motivo, aviso) e espera
  `POST /api/segredo`.
  - **As respostas da rota:**
    - id desconhecido: 404;
    - valor que não é texto, maior que `MAX_VALOR` ou com byte nulo: 400, e o cartão continua aberto;
    - '': "agora não".
  - **O valor nunca volta** numa resposta, num evento, no `/api/historico` ou no log (o log diz só o nome).
  - **O prazo** é de 10 minutos (`PRAZO_SEGREDO_MS`: a pessoa pode ir buscar a chave no Atlas). O "Parar" e a página
    fechada contam como "agora não".
  - **Recarregar no meio:** o `/api/historico` lista os pedidos abertos (`pedidosDeSegredo`, sem valor), e o cartão
    volta.
- **As páginas:**
  - o chat mostra um cartão com campo de senha ("Guardar no cofre" ou "Agora não"), o motivo e o aviso;
  - a página de voz mostra um painel no meio da tela;
  - o campo esvazia na hora do envio, e tudo é montado com `textContent`.
- **O prompt do agente:** quando faltar uma chave, usar `pedir_segredo`, nunca pedir para colar no chat.

## O print (`print_site`, `src/printSite.js` e `src/tools/printTools.js`)

- **O alvo:**
  - **uma página `.html` do projeto:** o caminho real dentro do projeto, arquivo comum, até 10 MB, nunca protegido nem
    secreto, sem ponto no nome. Ela é servida por `criador.servidor` em 127.0.0.1, numa porta sorteada, só aquela pasta.
    Sem "arquivo", vale o `index.html`, se existir;
  - **ou um servidor de desenvolvimento local** (`enderecoLocal`: http(s) em 127.0.0.1, localhost ou ::1, sem usuário e
    senha), que sempre pergunta antes e nunca roda numa rotina.
- **O navegador do print só chega no site:**
  - o proxy ganhou `apenas` (a lista de "host:porta"); qualquer outro destino é recusado antes de conectar
    (`ERR_FORA_DA_LISTA`);
  - a navegação da página principal fica na mesma origem.
- **As telas:**
  - celular 390×844 em 2x (com toque) e/ou computador 1280×800;
  - tema claro e/ou escuro (`prefers-color-scheme`);
  - a primeira tela ou a página inteira (até 8000 px).
- **Os arquivos:**
  - ficam em `<projeto>/prints/` (nunca um link nem uma pasta protegida), com `wx` e "-2", "-3";
  - são anunciados por `midiaGerada`, e por isso aparecem no chat do site.
- **Os erros da página:**
  - exceções, `console.error`/`assert` e os recursos que não carregaram (`Log.entryAdded`) voltam para a IA como
    conteúdo da página (limpos, até 15);
  - a recusa do próprio proxy, o favicon e os endereços do próprio Chrome ficam de fora;
  - o que vinha de fora (uma fonte do Google) aparece em "Ficou de fora".
- **O navegador:** o mesmo da ferramenta `browser` (o caminho do `gemini-code config set-navegador-path`, ou o que estiver
  instalado). Sem nenhum, a ferramenta diz como instalar no Termux (`pkg install x11-repo && pkg install chromium`); com
  um caminho configurado que não existe, diz qual é e como corrigir.
- **O print do `browser`** também é anunciado e aparece no chat.
- **O prompt do agente:** depois de criar ou mudar um site, usar `print_site` e corrigir os erros do console antes de
  dizer que terminou.

## Testes

- **`tests/pedirSegredoPrint.test.js` (7):**
  - **o `pedir_segredo`:** guardar, não pedir o que já existe, "agora não", só espaço, os espaços das pontas, o nome do
    sistema, sem motivo, a rotina, o motivo limpo e curto;
  - **o site:**
    - o cartão sem o valor;
    - a rota (404, 400 no grande e no nulo, vazio = "agora não");
    - a IA recebe só "guardado";
    - o histórico, os eventos e o log sem o valor;
    - o "Parar" com o pedido aberto: a ferramenta recebe vazio, nenhum pedido fica aberto, o id velho dá 404 e nada é
      guardado;
  - **os caminhos do `print_site`:** fora do projeto, link para fora, não `.html`, com ponto, a pasta `prints/` que é
    link, e nunca por cima;
  - **o navegador do config:** o caminho do `set-navegador-path` chega no print; um caminho configurado que não existe
    dá o erro com o caminho e o conserto, e nada é criado; sem navegador nenhum, a dica do Termux;
  - **num Chromium de verdade:**
    - o celular com 780 px de largura (2x) e o computador com 1280;
    - o pixel do canto branco no tema claro e preto no escuro;
    - outra porta local com 0 pedidos;
    - os erros do console, sem o favicon;
    - a fonte do Google em "Ficou de fora";
    - os 4 prints anunciados para o chat;
    - a página inteira com mais de 2000 px de altura;
  - **um servidor local:** "n" não tira nada, "s" tira, e um endereço de fora nem pergunta;
  - **o prompt** fala das duas ferramentas.
- **`tests/chatTerminal.test.js` (+1, num pseudo-terminal):** a IA pede a chave no meio do chat; a chave digitada não
  aparece na tela, vai para o cofre, e o chat continua.
- **`tests/cofreNavegador.test.js` (+1, num Chromium):** o cartão do chat. Vazio pede a chave, o valor vai para o cofre,
  e a página não guarda o valor.
- **Ajustado:** `tests/design.test.js` (a versão do APK).
- **As suítes inteiras:** 1654 testes no Node 22, no Node 24 e no fuso de São Paulo: 1653 passam, 1 pulado (o da pasta
  sem permissão, que só vale fora do root), nenhuma falha. O Node 20 não estava disponível neste ambiente.
- **As checagens:** ESLint sem nenhum problema, a varredura de segredos limpa, o autoteste das avaliações 7/7 e o teste
  de higiene do código.
- **Prints conferidos:** o chat com o print de um site, o cartão da chave antes e depois de guardar, e os prints do
  celular (claro) e do computador (escuro), sem erro no console e sem a chave na página.

## O que os testes acharam durante o trabalho

- **O fim da conversa escrevia "contou como não" por cima do cartão da chave** que já tinha ido para o cofre: a resposta
  da rota chegava depois do fim. Agora o cartão enviado sai da lista antes de esperar a resposta.
- **Os erros do print vinham com barulho:** o favicon que o navegador pede sozinho e os endereços do próprio Chrome.
- **A dica do Chromium no Termux** não falava do `x11-repo`.
- **O print não usava o navegador configurado** (`gemini-code config set-navegador-path`), embora o erro mandasse usar
  esse comando. Agora usa o mesmo da ferramenta `browser`.
- **O "Parar" com o pedido da chave aberto** não tinha teste (o comentário dizia que tinha). Agora tem, e passa.

## Limites

- **O Chromium no Termux não foi testado num celular de verdade:** aqui o teste usou um Chromium de computador. Relatos
  da comunidade dizem que ele roda no Termux; se lá ele precisar de uma tela virtual, o print falha e o gemini-code mostra
  o erro.
- **A IA não vê a imagem do print:** recebe o título e os erros. Quem confere o visual é a pessoa.
- **Nem o Gemini nem um MongoDB de verdade:** a chave pedida não foi testada com eles (a rede deste ambiente não chega
  lá); o modelo dos testes é simulado.
- **O Node 20** não estava disponível neste ambiente, e o CI do GitHub não roda (cobrança da conta).

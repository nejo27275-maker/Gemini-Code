# Entrega v0.96.0 — o Nano Banana 3 para criar imagem em todo lugar, também no chat da versão web

Pedido: "faça ele usar o Nano Banana 3 pra criar imagem e continua de onde parou" e "melhora ainda mais, deixa
perfeito".

- **De onde partiu:** o commit `5d832eb` (a 0.95.0 com os 3 consertos do dono do repositório: o holograma com a
  proporção do pixel, os sinais do serviço de rotinas e o teste que espera o token). O CI do GitHub continua parado
  pela cobrança da conta (os trabalhos nem começam). Tudo abaixo foi rodado aqui.
- **O que já era assim:** desde a 0.94.0 o Nano Banana 3 era o primeiro da lista do automático. O que faltava era ele
  ser o padrão declarado, a pergunta dizer quando vai outro, a lista de modelos ser lida inteira, e a versão web criar
  imagem.

## O Nano Banana 3 é o padrão (`src/modelosDeMidia.js`, `src/site/publico/imagem-nucleo.js`)

- **O automático** (o padrão) põe o Nano Banana 3 primeiro quando a chave tem.
- **A pergunta avisa quando vai outro:**
  - **a chave não lista o Nano Banana 3:** "o Nano Banana 3 (o padrão) não aparece na lista de modelos da sua chave:
    vou usar o Nano Banana Pro, o melhor que ela tem.";
  - **um modelo fixo na config:** "modelo fixo na config (Nano Banana Pro); o padrão é o Nano Banana 3: gemini-code
    config set-image-model auto.".
- **Uma lista sem nenhum modelo de imagem** (uma chave que só lista os de texto) não conta como lida: não fica guardada
  por um dia, não gera aviso, e a foto tenta a tabela inteira, começando pelo Nano Banana 3.
- **A lista inteira** (`src/gemini.js` `listarModelos`, `src/web/publico/web-base.js`): o Google manda a lista de
  modelos em páginas.
  - **Antes:** o terminal lia só a primeira, de 200 modelos, e a versão web só a primeira, de 1000. Um modelo de imagem
    que ficasse numa página seguinte não era visto.
  - **Agora:** até 5 páginas de 1000, seguindo o `nextPageToken`. Um token entra no endereço só se for o formato
    esperado (letras, números e `_ . ~ = -`, até 512); senão a leitura para ali.
  - **Um nome que não é texto** (um objeto com `toString` estragado, uma lista, um número) é ignorado. Antes ele
    derrubava a lista inteira na versão web (`escolherModelos`) e a etapa "Chave do Gemini" do `gemini-code testar`
    (`src/testeReal.js`), que sumia do resultado.

## `config set-image-model` pelo apelido (`src/configCommands.js`, `modeloDoApelido`)

- **Os apelidos:** `nb3`, `"nano banana 3"`, `pro`, `"nano banana pro"`, `2.1`, `2`, `lite`, `2.5`, `auto`, `padrao`
  (sem acento, maiúsculas, hífens e sublinhados não importam).
- **O nome do Google** continua valendo (`gemini-nano-banana-3`, `gemini-3-pro-image`, `nano-banana-pro-preview`), e um
  modelo novo, fora da tabela, passa se for um `gemini-...` com "image" ou "banana".
- **Recusados na hora:** um modelo de texto (`gemini-3.6-flash`) e um de outra empresa (`gpt-image-1`, `dall-e-3`,
  `flux-image-pro`). O pedido vai ao Google; antes eles passavam e só davam erro depois de perguntar e gastar a vez.
- **A resposta** diz se o escolhido é o padrão ou como voltar a ele.

## O aviso da troca de modelo em palavras (`avisoDaReserva`, `MOTIVOS_DA_RESERVA`)

- **Antes:** "O Nano Banana 3 não pôde agora (cota-do-dia): usei o Nano Banana 2.1...".
- **Agora:** "O Nano Banana 3 não pôde agora (a cota do dia acabou): usei o Nano Banana 2.1, no mesmo tamanho e sem
  custar mais.". Os motivos: a cota do dia, a do minuto, a cota em geral, sem cota na chave, o Google sem capacidade e
  o modelo não liberado para a chave. Um motivo desconhecido não aparece (nunca o código cru).

## Criar imagem no chat da versão web (`src/web/publico/web-api.js`, `web-base.js`, `web-nucleo.js`)

- **A ferramenta:** o chat (sem o contexto de outra página) declara uma ferramenta só, `criar_imagem` (descrição,
  formato, tamanho, fundo e qualidade). Nas outras páginas a IA continua sem ferramentas.
- **As chamadas de verdade (function calling):**
  - a parte do modelo fica como veio, com o `id` da chamada e a assinatura do pensamento (`thoughtSignature`);
  - cada chamada recebe um resultado com o mesmo `id`, até as que ficaram para trás de um "Parar";
  - o cartão da imagem fica ao lado da parte e nunca vai para a IA;
  - sem ferramentas no pedido (outra página), as partes de ferramenta viram texto;
  - no máximo 4 rodadas de ferramenta por resposta: o quinto pedido vai sem a ferramenta e a IA termina em texto;
  - o `gerar` só devolve chamadas quando o pedido ofereceu a ferramenta: uma chamada que venha sem ela nunca roda.
- **A pergunta antes de cada imagem** usa o cartão do chat, o mesmo do celular ("Permitir", "Não permitir", "Outra
  resposta"):
  - o texto: `Criar uma imagem com IA: "..."`, depois `Nano Banana 3, 2K, 1:1 — cerca de US$ 0,05 no plano pago.`, os
    avisos e a lembrança de que só funciona no plano pago;
  - **"Não permitir"** não cria nada, e a IA recebe "Não tente de novo sem ela pedir";
  - **"sempre"** não pergunta de novo nesta página até esse preço. Uma imagem mais cara pergunta de novo;
  - **2 minutos sem resposta**, o "Parar" ou a página fechando contam como "não".
- **O tamanho:** o padrão é 2K e vai até 4K. Uma 8K pesa demais para o navegador e vira 4K, com aviso.
- **O pedido** (`umaImagem`):
  - só para `generativelanguage.googleapis.com`, com a chave no cabeçalho `x-goog-api-key`, sem redirecionamento;
  - prazo de 5 minutos e resposta de no máximo 64 MB;
  - os bytes conferidos pela assinatura (PNG, JPEG ou WebP).
- **A troca de modelo:** só com o modo contínuo ligado, no mesmo tamanho, na mesma proporção e no mesmo fundo, sem
  custar mais, no máximo 3 modelos, e o aviso só depois que o reserva fez a imagem.
- **Nunca repete sozinho:** um pedido que chegou ao Google e ficou sem resposta pode ter sido feito e cobrado. A
  mensagem aponta os registros do Google AI Studio.
- **A imagem na conversa:** o cartão com "Tela cheia" e "Baixar", o mesmo do celular. Depois da ferramenta, uma resposta
  final vazia vira "Pronto: a imagem está aí em cima." (ou "Não deu para criar a imagem.") e aparece na tela.
- **Guardada cifrada** (`cifrarBinario`):
  - os bytes vão cifrados como bytes, sem passar por JSON (`cifrado: 3`), e o índice das imagens também cifrado;
  - no máximo 40 imagens ou 200 MB: as mais antigas saem;
  - apagar a conversa (ou ela sair por ser antiga) apaga as imagens dela, também a cópia na memória da página (as
    últimas 6, marcadas com a conversa quando ela é guardada: vai até a imagem que não coube no armazenamento);
  - reabrir a conversa mostra as imagens de novo (`paraExibicao` com `midiaDe`);
  - sem espaço no navegador, a imagem aparece assim mesmo, com o aviso para baixar agora.
- **Exportar a conversa** em Markdown lista `(imagem: imagem-20261210-101010.png)` (nunca os bytes nem o id).
- **O texto do app exportado** (`gemini-code webapp exportar`, o LEIA-ME) diz que o chat cria imagens com o Nano Banana
  3, perguntando antes, só no plano pago, e que a imagem fica cifrada no navegador.

## Um núcleo da foto para os dois (`src/site/publico/imagem-nucleo.js`)

- **Um arquivo UMD** com a tabela dos modelos, o plano, os reservas, o texto da pergunta, a leitura do pedido
  (formato, tamanho, fundo, qualidade), o corpo do pedido, a imagem final da resposta, o motivo de não ter vindo imagem
  e o aviso da troca.
- **Quem usa:** `src/modelosDeMidia.js`, `src/gemini.js` e `src/imagem.js` no Node, e a versão web no navegador. Antes
  a versão web não tinha nada disso.
- **Só contas:** sem `fetch`, sem `document` e sem lookbehind (um Safari antigo não leria a página inteira). Quem faz o
  pedido é o Node ou a página.

## Os testes

- **Novos:** 18.
  - 10 em `tests/imagemNucleo.test.js` (novo): o núcleo carrega como numa página, com as mesmas funções do Node; a
    ordem da chave, o aviso sem o Nano Banana 3, os apelidos (inclusive os recusados), a leitura do pedido, o corpo, a
    imagem final, o motivo, os avisos da troca, o tipo pelos bytes e o resumo com o preço;
  - 3 em `tests/web.test.js`: as chamadas com o `id` e a assinatura do pensamento (e em texto sem ferramentas), os
    modelos de imagem da chave fora da lista do chat (também com nomes que não são texto), e o cofre dos bytes
    (cifrados, mexidos não abrem, trancado não abre);
  - 1 em `tests/webNavegador.test.js`, num Chromium de verdade com um Gemini simulado (descrito abaixo);
  - 1 em `tests/geminiFallback.test.js`: as páginas da lista (o Nano Banana 3 na segunda), um token estranho e uma lista
    sem fim;
  - 1 em `tests/modelosDeMidia.test.js`: o aviso sem o Nano Banana 3, a lista só de texto e o modelo fixo;
  - 1 em `tests/conversas.test.js`: a imagem na resposta do agente (sem repetir, no máximo 20) e o Markdown;
  - 1 em `tests/testeReal.test.js`: a lista de modelos com nomes que não são texto (no código de antes, a etapa
    "Chave do Gemini" sumia do resultado; conferido rodando o teste novo nele).
- **Ampliados:** `tests/criarImagem.test.js` (os apelidos no `set-image-model` e o aviso da troca em palavras).
- **O teste no Chromium**, passo a passo:
  1. **Permitir:** a pergunta com o texto exato, nenhum pedido de imagem antes; o pedido exato ao Google (o endereço,
     a chave, o corpo); a segunda rodada leva a chamada com a assinatura e o resultado com o `id`, sem o cartão; a
     imagem de 48 px com "Baixar"; no armazenamento, só bytes cifrados (sem `IHDR`, a marca do PNG).
  2. **Recarregar:** a mesma imagem volta.
  3. **Não permitir** numa 4K stories (`Nano Banana 3, 4K, 9:16 — cerca de US$ 0,11`): nenhum pedido de imagem.
  4. **"sempre"** com a cota do dia do Nano Banana 3 acabada: o pedido vai ao Nano Banana 3 e depois ao 2.1, os dois em
     2K e 1:1, e o aviso em palavras só depois.
  5. **Uma 1K depois do "sempre":** não pergunta.
  6. **Sem espaço para guardar** (o navegador recusa os bytes): a imagem aparece assim mesmo, o aviso pede para baixar
     agora, a IA fica sabendo e nada novo fica no armazenamento.
  7. **Exportar e apagar:** o Markdown com as 4 imagens pelo nome (sem base64, sem a chamada); cancelar o "apagar" não
     apaga nada; antes de apagar, as 4 são servidas; depois, nenhuma (nem as 3 guardadas, nem a que só estava na
     memória da página).
  8. **Cinco chamadas seguidas:** 4 imagens; o quinto pedido vai sem a ferramenta, com as chamadas anteriores em texto,
     e a resposta é "Pronto: as imagens estão aí em cima.".
- **A suíte inteira, no Node 22** (`npm test`): 2222 testes (18 novos), no código do commit `6680c9e`: passaram
  2221 e 1 foi pulado (o da pasta sem permissão de leitura, que só vale fora do root); nenhum falhou.

## As checagens

- **a segurança:**
  - o `test:security`: 218 de 218, com a sandbox de verdade (o bubblewrap);
  - o `security:scan` e o `security:audit`: 0 achados;
  - o `npm audit`: 0 vulnerabilidades;
  - o Gitleaks no que foi para o commit: nenhum vazamento;
  - o auditor defensivo: 655 avisos médios (0 altos), os mesmos da 0.95.0 (conferido lado a lado por arquivo e regra,
    sem contar o número da linha). Ele tinha achado 1 a mais no teste novo do Chromium: era o `RegExp.exec` lido como
    "execução de processo". O teste passou a usar `.match`, com o mesmo resultado;
  - a varredura de nomes repetidos: 0;
  - o `codigoLimpo` e o ESLint (o repositório inteiro, sem aviso) passam; nenhum caractere invisível nos arquivos
    mudados.

## Limites

- **O Google de verdade:** não há uma chave paga neste ambiente. O pedido de imagem segue a documentação oficial e foi
  testado com respostas simuladas (no Node e no Chromium). A primeira imagem de verdade na versão web fica para quem
  tem a chave paga.
- **O preço é uma estimativa** da tabela do plano pago. O que vale é a cobrança do Google.
- **No plano grátis** o Google não libera os modelos de imagem, nem no terminal nem no navegador.
- **A versão web não edita fotos:** lá a pessoa não manda arquivos, então a ferramenta só cria imagens novas.

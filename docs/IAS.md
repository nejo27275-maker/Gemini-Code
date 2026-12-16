# As outras IAs: Claude, GPT, DeepSeek e mais (v0.100.0)

Você pediu acesso a "todas as IAs do mundo: Claude, GPT, DeepSeek e etc.". O gemini-code agora conversa com sete
serviços além do Gemini, **cada um com a sua própria chave**, criada no site da empresa. O uso é cobrado pela empresa,
na sua conta. As ferramentas, as confirmações, a sandbox e as regras de segurança continuam as mesmas, qualquer que
seja a IA que responde.

> **Testado contra as APIs de verdade?** Ainda não. A rede do ambiente onde esta versão foi feita bloqueia
> `api.anthropic.com`, `api.openai.com`, `api.deepseek.com` e as outras. Os testes usam servidores falsos que seguem a
> documentação oficial de cada empresa: o formato dos pedidos, o streaming, os erros e as recusas. Na primeira vez que
> usar, rode `gemini-code ia testar` (não gasta crédito) e depois `gemini-code ia testar --gerar` (gasta um pedido
> mínimo).

## As IAs

| id | Nome | Chave começa com | Onde pegar | Modelo usado | Variável do ambiente |
|---|---|---|---|---|---|
| `claude` | Claude (Anthropic) | `sk-ant-api` | platform.claude.com, em "API keys" | `claude-opus-5-5` | `ANTHROPIC_API_KEY` |
| `gpt` | GPT (OpenAI) | `sk-` | platform.openai.com, em "API keys" | o mais novo da lista da sua chave | `OPENAI_API_KEY` |
| `deepseek` | DeepSeek | `sk-` | platform.deepseek.com, em "API keys" | `deepseek-chat` | `DEEPSEEK_API_KEY` |
| `openrouter` | OpenRouter (vários modelos com uma chave só) | `sk-or-` | openrouter.ai, em "Keys" | `openrouter/auto` | `OPENROUTER_API_KEY` |
| `groq` | Groq (modelos abertos, muito rápidos) | `gsk_` | console.groq.com, em "API Keys" | o mais novo da lista da sua chave | `GROQ_API_KEY` |
| `mistral` | Mistral (Mistral AI) | (sem prefixo) | console.mistral.ai, em "API Keys" | `mistral-large-latest` | `MISTRAL_API_KEY` |
| `xai` | Grok (xAI) | `xai-` | console.x.ai, em "API Keys" | o mais novo da lista da sua chave | `XAI_API_KEY` |

- **A conta do Claude:** a chave vem do Console da Anthropic, que é uma conta separada da assinatura do claude.ai.
- **Apelidos:** também valem `anthropic`, `chatgpt`, `openai` (só nos comandos `ia`), `deep-seek`, `open-router`,
  `grok`, `x-ai`, `le-chat` e `mistralai`.
- **"O mais novo da lista":** para o GPT, o Groq e o Grok, o gemini-code lê os modelos que a sua chave enxerga e escolhe
  o de conversa mais novo. Ficam de fora os mini, pro, de áudio, de imagem e de tempo real. Para fixar um, use
  `gemini-code ia modelo gpt NOME`.

## Guardar a chave e escolher quem responde

```bash
gemini-code ia                       # a lista: quem tem chave, o modelo de cada uma e quem responde agora
gemini-code ia chave claude          # pede a chave sem mostrar na tela e confere com a empresa antes de guardar
gemini-code ia usar claude           # o Claude passa a responder (o terminal e o site)
gemini-code ia usar voltar           # volta ao que respondia antes
gemini-code ia usar hibrido          # o automático: o modelo local no simples, a nuvem no pesado
gemini-code ia nuvem claude          # no automático, o Claude responde os pedidos pesados (gemini volta ao Gemini)
gemini-code ia modelo claude claude-sonnet-5-5   # troca o modelo (padrao volta ao de sempre)
gemini-code ia modelos gpt mini      # os modelos que a sua chave enxerga, com um filtro
gemini-code ia testar                # confere todas as chaves sem gastar crédito
gemini-code ia testar claude --gerar # pede um "ok" de verdade ao Claude (gasta um pedido mínimo)
gemini-code ia reserva off           # desliga a reserva da Anthropic (on religa; veja "O Claude" abaixo)
gemini-code ia apagar claude         # apaga a chave guardada neste aparelho (pergunta antes)
```

Como a chave é guardada e conferida:
- **Nada na tela:** a chave é pedida sem aparecer e nunca é repetida, nem um pedaço dela. Uma chave escrita no próprio
  comando (`gemini-code ia chave claude sk-ant-...`) é recusada sem guardar, porque ela ficaria no histórico do shell.
- **Conferida antes:** antes de guardar, o gemini-code lê a lista de modelos com a chave, o que não gasta crédito. O
  OpenRouter mostra a lista dele a qualquer um, então nele a conferência é feita nos dados da chave (`GET /key`).
  - Uma chave recusada (401) nunca é guardada.
  - Sem internet (ou com 403, 429 ou sem crédito), a chave é guardada com o aviso de que não deu para conferir.
    `--sem-conferir` guarda sem perguntar à empresa.
- **O que vem junto ao colar** (aspas, `export NOME=`, `Bearer `) é tirado.
- **A chave errada não passa:** uma chave de outra empresa ("isto parece uma chave do Groq"), o token de login do
  Claude (OAuth) e a chave de administrador são recusados.
- **A chave no lugar do modelo:** colada no campo do modelo, ela é recusada sem guardar e sem repetir ("isso parece uma
  chave, não o nome de um modelo"). Uma chave posta à mão no config, no lugar do modelo, nunca vai num pedido.
- **A variável do ambiente:** também vale a variável de cada empresa (`ANTHROPIC_API_KEY`...), e a chave guardada vale
  mais que ela.
- **Onde fica:** as chaves ficam no `config.json` deste aparelho (`iaChaves`). Só o seu usuário lê esse arquivo, e as
  ferramentas da IA não leem nem recebem as chaves.
- **A chave de segurança** (`config set-passphrase`) protege só a chave do Gemini, não estas.

## No chat do terminal

- `/ia` mostra a lista e quem responde nesta conversa.
- `/ia claude` usa o Claude só nesta conversa, e `/ia claude claude-haiku-5-5` também troca o modelo.
- `/ia gemini` usa o Gemini, e `/ia auto` volta ao do config.
- `/model gpt-5.2` não manda um modelo do GPT para o Gemini: ele diz para usar `/ia gpt gpt-5.2`.
- `/cloud` usa a nuvem do automático, que pode ser uma destas IAs (`gemini-code ia nuvem`).
- **Uma chave colada no `/ia`** é recusada sem ser repetida e sai do histórico da seta para cima. Guardar a chave só
  fora do chat: pedir dentro dele fecharia o chat, e uma chave colada iria para o histórico da conversa.
- **Trocar de IA no meio da conversa funciona.** O raciocínio que só uma IA entende (o do Claude, com a assinatura; o do
  DeepSeek) fica guardado para ela e não é mandado para as outras.

## No chat do site (a caixa "IA" no topo)

- **Onde fica:** na segunda linha do topo do chat, ao lado de "com" (o aliado), cada uma com metade da largura. No
  celular estreito (320 px) as duas continuam lado a lado, sem rolar para o lado.
- **O que mostra:** primeiro quem responde agora ("Automático (Gemini)", "Claude (Anthropic)"...), depois as IAs que têm
  chave (guardada ou de uma variável) e, quando uma delas está em uso, "Voltar ao de antes: ...".
- **Escolher faz o mesmo que "Usar"** na página Chaves: vale para o site e para o terminal (é o config). A página manda
  só o id da IA (`claude`, `gpt`...), nunca uma chave. Guardar uma chave continua sendo só na página Chaves ou no
  `gemini-code ia chave`.
- **Só aparece quando há o que escolher:** sem a chave de nenhuma outra IA ela fica escondida. No modo solo e na versão
  web (que só fala com o Google) ela nunca aparece.
- **Durante uma resposta ela fica travada,** como a do aliado. O servidor também recusa a troca (409), e a página mostra
  o motivo e volta a escolha de antes. Um erro do servidor (por exemplo, a chave apagada em outra aba) aparece do mesmo
  jeito.
- **Um aliado com modelo próprio** responde sempre com o modelo dele. Então a caixa mostra só "Modelo do aliado: ...",
  travada, com a explicação: a caixa nunca mostra uma IA que não é a que responde. Se o modelo do aliado parecer uma
  chave, ele aparece só como "o modelo próprio dele". Cada mensagem relê o aliado, então um `gemini-code aliados editar
  NOME --modelo ...` com o site aberto vale na hora, e a caixa mostra isso quando você volta para a aba.
- **Ela se atualiza** ao voltar para a aba (se você trocou a IA no terminal ou na página Chaves), ao trocar de aliado e
  ao abrir uma conversa guardada.

## No site (página Chaves)

O cartão **"Outras IAs (Claude, GPT, DeepSeek e mais)"** da página Chaves (`gemini-code chaves`) faz o mesmo que o
`gemini-code ia`:

- **As linhas do cartão:** cada IA mostra se tem chave e de onde ela vem (guardada ou de uma variável), o modelo e
  quem responde agora.
- **Os botões:** "Usar", "Voltar ao de antes" e "Apagar" (a chave guardada).
- **A chave:** "Conferir e guardar" confere com a empresa antes. A chave nunca volta numa resposta, num erro ou no log,
  e o campo é limpo ao enviar.
- **"Trocar o modelo de uma IA":** a lista de modelos da sua chave aparece como sugestão.
- **Durante uma resposta,** usar, apagar e trocar o modelo esperam ela terminar (409).
- **Limites:** no máximo 10 conferências de chave e 30 leituras de lista a cada 10 minutos, uma de cada vez.
- **Usar vale para o site e para o terminal** (é o config).

## "Testar tudo" e `gemini-code testar`

O teste de verdade ganhou a etapa **"Outras IAs"**. Cada chave (guardada ou da variável) é conferida sem gastar
crédito: com a lista de modelos, ou no OpenRouter com `GET /key`. O teste nunca pede uma resposta a estas IAs, porque
cada empresa cobra.

| Linha | Quando |
|---|---|
| `Chave do Claude: a chave vale (3 modelos na lista; usa o claude-opus-5-5)` | tudo certo |
| `... (responde agora)` / `(nuvem do automático)` | é a IA que a conversa usa |
| aviso: `o modelo X não aparece nela` | o modelo escolhido não está na lista da chave |
| aviso: `não achei um modelo de conversa nela` | a lista não tem um modelo de conversa |
| falhou: `sem chave (responde agora): os pedidos vão falhar` | a IA em uso está sem chave |
| falhou/aviso: `a chave foi recusada (401)` | é falha na IA em uso e aviso nas outras; com o conserto (pegar outra, ou corrigir a variável) |
| aviso: `limite de pedidos por minuto (429)` | teste de novo daqui a um minuto |

- **Sem internet,** cada IA aparece como "não testado".
- **O prazo:** a etapa inteira tem 40 s, e cada pedido tem 15 s.
- **Sem chave nenhuma,** a etapa diz que é opcional.
- **Nenhuma chave aparece na saída,** nem se a resposta da empresa repetir uma.

## Como cada uma é chamada

- **Sempre o endereço oficial fixo** de cada empresa, em https.
  - Esse endereço nunca vem do config, de uma variável, do modelo ou de uma página.
  - Todo pedido sai com `redirect: 'error'`: um redirecionamento levaria a chave para outro lugar.
  - A chave vai só no cabeçalho: `x-api-key` no Claude, `Authorization: Bearer` nas outras.
- **Sempre em streaming,** com prazo de inatividade. Um modelo que pensa por minutos não é cortado no meio, e a resposta
  inteira tem um teto de 64 MB.
- **Os erros são textos nossos em português.**
  - Exemplos: "a chave foi recusada", "a conta está sem crédito", "o modelo não existe ou a sua conta não tem
    acesso", "limite de pedidos".
  - Vêm com o que fazer e com a frase da empresa limpa: uma linha, sem controles, sem nenhuma chave.

### Claude (API direta da Anthropic)

Sem biblioteca nova: o `fetch` do Node em `POST https://api.anthropic.com/v1/messages`, com a versão da API
`2026-10-21`. Foi a sua escolha ("API direta").

- **Raciocínio:** nos modelos 5.x ele é sempre adaptativo. O esforço (`output_config.effort`) segue o modo de
  pensamento do gemini-code e fica o mesmo durante a resposta inteira, porque trocar no meio joga fora o cache:

  | Modo de pensamento | Esforço |
  |---|---|
  | `auto` | `high` |
  | `alto` (Ultra) | `xhigh` (ou `max`) |
  | `economico` | `medium` |
  | `baixo` | `low` |

- **O raciocínio volta igual:** o raciocínio do Claude (com a assinatura) volta para a API exatamente como veio,
  como a Anthropic exige.
- **Recusa:** quando o Claude recusa por uma regra de segurança da Anthropic, a parte já recebida é descartada e você lê
  o motivo.
- **A reserva da Anthropic está LIGADA** (`fallbacks: "default"`, beta `server-side-fallback-2026-07-01`). Numa recusa
  dessas, a própria Anthropic passa o pedido a outro modelo dela, escolhido pela categoria da recusa, e um aviso diz
  qual respondeu.
  - Isso só acontece nos modelos que aceitam a reserva.
  - Se a API recusar o campo, o gemini-code para de mandá-lo naquele processo.
  - **Para desligar:** `gemini-code ia reserva off`. A recusa passa a só mostrar o motivo, e nada continua no lugar.
    `gemini-code ia reserva on` religa, e `gemini-code ia reserva` mostra como está.
- **Ferramentas:**
  - A entrada de uma ferramenta chega em pedaços e só é usada se o JSON estiver inteiro.
  - Uma ferramenta cortada pelo limite de tamanho, ou de uma resposta recusada, nunca roda: um `write_file` com o
    arquivo pela metade não acontece.
- **Cache automático:** o começo igual da conversa sai mais barato no passo seguinte. O `/custo` conta o que ele
  poupou: a leitura sai 90% mais barata, e gravar no cache custa 25% a mais.
- **Tentar de novo:** só nos erros em que a API diz que não fez nada (500, 504 e 529), no máximo duas vezes, e nunca
  depois de aparecer texto ou de um "Parar". O 429 espera só se você ligou `config set-wait-quota`.
- **Imagens:** JPEG, PNG, GIF e WebP vão para o Claude.

### GPT, DeepSeek, OpenRouter, Groq, Mistral e Grok

Usam o formato da OpenAI (`/chat/completions`), cada um no endereço da empresa.

- **GPT:** manda `max_completion_tokens`, o campo que os modelos novos pedem, e recebe imagens.
- **DeepSeek:**
  - O `deepseek-chat` usa ferramentas. O `deepseek-reasoner` pensa antes de responder (`gemini-code ia modelo
    deepseek deepseek-reasoner`).
  - O raciocínio da pergunta em andamento volta para ele entre uma ferramenta e outra, como a DeepSeek pede.
  - Não recebe imagens: uma imagem enviada vira um aviso em texto.
- **OpenRouter:**
  - Com `openrouter/auto`, o roteador do OpenRouter escolhe o modelo. Um fixo: `gemini-code ia modelo openrouter
    anthropic/claude-opus-5.5`.
  - Os cabeçalhos `HTTP-Referer` e `X-Title` só dizem que é o gemini-code, nada sobre você.
- **Mistral:** sem `stream_options`, porque a API dela recusa campos que não conhece. Os apelidos da lista
  (`mistral-large-latest`) também valem.
- **Groq e Grok:** o modelo de conversa mais novo da lista da chave.

## O que continua com o Gemini

- **Mídia e "Meu dia":** fotos, vídeos e músicas com IA (Nano Banana, Omni, Lyria) e o "Meu dia" (Google) usam a chave
  do Gemini.
- **Ultra:** com outra IA, o Ultra é só o pensamento no máximo (o esforço `xhigh`/`max` no Claude). O "modelo mais
  forte" do Ultra é escolhido da lista do Gemini.
- **A versão web** (Vercel, GitHub Pages) só fala com o Google. A regra dela é não ter servidor nosso nem outro
  endereço além do Google (a CSP só permite esse). As outras IAs funcionam no terminal e no site local (o do PC, ou o
  do celular pelo Termux).
- **O modo solo** (`gemini-code solo on`) continua sem IA nenhuma além do code-ia: `ia usar` e `/ia` recusam.

## Segurança

- **Fora do alcance da IA:** as chaves ficam no `config.json`, que as ferramentas da IA não leem nem escrevem
  (`SECRET_PATHS`/`PROTECTED_PATHS`).
- **Tapadas nas saídas:** o resultado de toda ferramenta passa pela máscara do cofre (`cofre.mascararSaida`) antes de
  chegar ao modelo, ao log de ações ou a um hook. A máscara cobre as chaves destas IAs, guardadas ou da variável do
  ambiente.
- **Uma chave colada numa conversa do site** é achada antes de ir para o modelo, também as do OpenRouter (`sk-or-`), da
  Groq (`gsk_`) e da xAI (`xai-`). Você escolhe: guardar no cofre ou mandar mesmo assim.
- **O `security_scan`** também acha essas chaves em arquivos.
- **Nas saídas:** nenhum texto de erro, do `ia testar` ou do "Testar tudo" repete uma chave.

## O que ainda não foi conferido

- **Tudo contra as APIs de verdade.** Veja o aviso no começo.
- **O `GET /key` do OpenRouter:** a conferência usa só o status da resposta, não o conteúdo.
- **A xAI com uma chave inválida:** pode responder 400 em vez de 401. Nesse caso, a chave inválida aparece como "não
  deu para conferir" (é guardada com aviso), não como "recusada".
- **Os apelidos da Mistral:** se a lista traz os `-latest` como modelos próprios ou só dentro de cada modelo. O
  gemini-code lê os dois jeitos.

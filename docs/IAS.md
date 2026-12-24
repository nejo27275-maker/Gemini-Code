# Quem responde: todos os modelos e as outras IAs (v0.107.0)

Você escolhe quem responde no **Normal** e quem responde no **Ultra**, entre todos os modelos de resposta que as suas
chaves enxergam: os do Gemini (também o Gemma e o LearnLM) e os de mais **47 serviços**, cada um com a sua própria chave.
No terminal e no site do aparelho entram também os modelos que rodam nele (Ollama, llama.cpp e o code-ia). As ferramentas,
as confirmações, a sandbox e as regras de segurança são as mesmas, qualquer que seja o modelo.

> **Testado contra as APIs de verdade?** Não. A rede do ambiente onde esta versão foi feita só deixa falar com o Google e
> com os repositórios de pacotes. Os testes usam servidores falsos que seguem a documentação oficial de cada empresa: os
> pedidos, o streaming, os erros e as recusas. Os endereços foram conferidos na documentação em 22/12/2026. Na primeira
> vez, rode `gemini-code ia testar` (não gasta crédito) e depois `gemini-code ia testar --gerar` (gasta um pedido mínimo).

## Escolher quem responde

### No site e na versão web

- **O botão no topo do chat** diz quem responde agora ("Gemini 3.6 Flash", "Claude Opus 5.5"...), com um raio quando o
  Ultra está ligado. Ele abre a janela **"Quem responde"**.
- **Duas abas, duas escolhas:** a do Normal e a do Ultra não mexem uma na outra.
- **Toque num modelo** e ele passa a responder, já na próxima mensagem. "Automático" volta ao de sempre.
- **Procurar** acha pelo nome do modelo, da empresa ou pelo que ele é ("rápido", "mais forte", "grátis").
- **Cada modelo diz o que se sabe dele:** quanto texto lê ("lê 1 mi de tokens"), se é uma prévia, se é grátis, se é "só
  conversa" (não usa ferramentas). Vem do nome e da lista da empresa; o que ela não diz não aparece.
- **As IAs sem chave também aparecem** (v0.109.0), com os modelos delas e a marca "precisa da chave". Um toque diz de quem é a
  chave e onde pegar, e leva para a página Chaves já naquela IA; com a chave guardada, o modelo tocado passa a responder
  no modo em que você tocou. Ver não gasta nada, e sem a chave nada muda.
- **De onde vêm esses nomes:** do catálogo público do OpenRouter (se ele não responder, do AI Gateway da Vercel), lido quando
  a janela abre, sem chave e sem nada seu no pedido. Com a chave, a lista é a da própria empresa, e o nome pode mudar um
  pouco ("claude-opus-5.6" lá, "claude-opus-5-6" aqui). As IAs que o catálogo não lista ficam no fim da janela.
- **Uma chave só para quase todas:** com a do OpenRouter guardada, os modelos das outras empresas já respondem por ela.
- **Também escrevendo:** `/modelos claude` no chat abre a janela já com a busca.
- **Um aliado com modelo próprio** responde sempre com o dele, e a janela diz isso.

### No terminal

```bash
gemini-code modelos                  # quem responde agora e a lista, com números
gemini-code modelos flash            # procura ("grátis", "openrouter llama"...)
gemini-code modelos normal           # mostra a lista e pergunta o número
gemini-code modelos ultra gpt-5.2    # um pedaço do nome que só um tenha, o nome inteiro ou ID:NOME
gemini-code modelos ultra auto       # volta ao automático
```

No chat do terminal: `/modelos`, `/modelos PALAVRAS`, `/modelos normal N` e `/modelos ultra N` (N é o número da última lista
mostrada). Ler as listas não gasta crédito, e elas valem por uma hora (`--atualizar` lê de novo).

### O automático

- **Normal:** o Gemini Flash; na versão web, o mais novo da sua chave. No terminal, o modelo local responde os pedidos
  simples, e o Gemini, os pesados.
- **Ultra:** o "pro" mais novo da sua chave do Gemini, pensando no máximo. Se quem responde no Normal é outra IA e você não
  escolheu nada para o Ultra, é o mesmo modelo do Normal, com o raciocínio no máximo que ele aceita.
- **Só com a chave de outra IA** (sem a do Gemini), a versão web usa essa IA, sem pedir a do Google.

### Quando o modelo não aceita alguma coisa

Cada modelo aceita uma parte diferente do pedido, e a lista não diz tudo. Quando a empresa recusa e diz por quê, o
gemini-code tira só aquilo, manda de novo e lembra até você fechar:

| O modelo não aceita | O que acontece |
|---|---|
| a instrução do sistema | ela vai no começo da conversa |
| ferramentas | ele responde só conversando, e um aviso diz isso |
| fotos ou som | no Gemini e na versão web, quem responde aquela mensagem é outro modelo da chave do Gemini, com um aviso; sem outro, a mensagem vai sem a mídia, também com um aviso |
| o nível de raciocínio, o tamanho da resposta e outros detalhes | vão no valor que ele aceita, sem incomodar você |

O que um modelo "pensa" antes de responder (o rascunho do Gemma, por exemplo) não aparece na resposta.

## As IAs

**De uma empresa** (25):

| id | Nome | Onde pegar a chave | Variável do ambiente |
|---|---|---|---|
| `claude` | Claude (Anthropic) | platform.claude.com, em "API keys" | `ANTHROPIC_API_KEY` |
| `gpt` | GPT (OpenAI) | platform.openai.com, em "API keys" | `OPENAI_API_KEY` |
| `deepseek` | DeepSeek | platform.deepseek.com, em "API keys" | `DEEPSEEK_API_KEY` |
| `mistral` | Mistral (Mistral AI) | console.mistral.ai, em "API Keys" | `MISTRAL_API_KEY` |
| `xai` | Grok (xAI) | console.x.ai, em "API Keys" | `XAI_API_KEY` |
| `perplexity` | Perplexity (pesquisa na web) | perplexity.ai, nas configurações, em "API" | `PERPLEXITY_API_KEY` |
| `kimi` | Kimi (Moonshot AI) | platform.kimi.ai, em "API Keys" | `MOONSHOT_API_KEY` |
| `zai` | GLM (Z.ai) | z.ai, em "API Keys" | `ZAI_API_KEY` |
| `qwen` | Qwen (Alibaba Cloud) | Alibaba Cloud, em "Model Studio" (região internacional) | `DASHSCOPE_API_KEY` |
| `minimax` | MiniMax | platform.minimax.io, em "API Keys" | `MINIMAX_API_KEY` |
| `meta` | Meta (Muse e Llama) | ai.developer.meta.com, em "API keys" | `META_API_KEY` |
| `cohere` | Cohere | dashboard.cohere.com, em "API keys" | `COHERE_API_KEY` |
| `maritaca` | Maritaca AI (feita no Brasil) | plataforma.maritaca.ai, em "Chaves de API" | `MARITACA_API_KEY` |
| `nova` | Amazon Nova | nova.amazon.com/dev | `NOVA_API_KEY` |
| `ai21` | Jamba (AI21) | studio.ai21.com, em "API Keys" | `AI21_API_KEY` |
| `reka` | Reka | platform.reka.ai, em "API Keys" | `REKA_API_KEY` |
| `writer` | Palmyra (Writer) | app.writer.com, em "AI Studio" | `WRITER_API_KEY` |
| `upstage` | Solar (Upstage) | console.upstage.ai, em "API Keys" | `UPSTAGE_API_KEY` |
| `inception` | Mercury (Inception) | platform.inceptionlabs.ai, em "API Keys" | `INCEPTION_API_KEY` |
| `xiaomi` | MiMo (Xiaomi) | platform.xiaomimimo.com, em "API Keys" | `MIMO_API_KEY` |
| `stepfun` | Step (StepFun) | platform.stepfun.ai, em "API Keys" | `STEP_API_KEY` |
| `tencent` | Hunyuan (Tencent Cloud) | Tencent Cloud, em "TokenHub" (região internacional) | `TENCENT_TOKENHUB_API_KEY` |
| `byteplus` | Seed (BytePlus, da ByteDance) | console.byteplus.com, em "ModelArk" | `ARK_API_KEY` |
| `baidu` | ERNIE (Baidu) | console.bce.baidu.com, em "Qianfan" | `QIANFAN_API_KEY` |
| `sarvam` | Sarvam AI | dashboard.sarvam.ai, em "API Keys" | `SARVAM_API_KEY` |

**Uma chave só para os modelos de várias empresas** (22; Llama, Qwen, DeepSeek, GLM, Kimi, GPT-OSS e outros):

| id | Nome | Onde pegar a chave | Variável do ambiente |
|---|---|---|---|
| `openrouter` | OpenRouter | openrouter.ai, em "Keys" | `OPENROUTER_API_KEY` |
| `groq` | Groq | console.groq.com, em "API Keys" | `GROQ_API_KEY` |
| `huggingface` | Hugging Face | huggingface.co, em "Settings", "Access Tokens" | `HF_TOKEN` |
| `nvidia` | NVIDIA | build.nvidia.com, em "API Keys" | `NVIDIA_API_KEY` |
| `github` | GitHub Models | github.com, em "Settings", "Developer settings" (um token só com a permissão "Models") | `GITHUB_MODELS_TOKEN` |
| `vercel` | Vercel AI Gateway | vercel.com, em "AI Gateway" | `AI_GATEWAY_API_KEY` |
| `together` | Together AI | api.together.ai, em "API Keys" | `TOGETHER_API_KEY` |
| `fireworks` | Fireworks AI | app.fireworks.ai, em "API Keys" | `FIREWORKS_API_KEY` |
| `deepinfra` | DeepInfra | deepinfra.com, em "API Keys" | `DEEPINFRA_TOKEN` |
| `cerebras` | Cerebras | cloud.cerebras.ai, em "API Keys" | `CEREBRAS_API_KEY` |
| `sambanova` | SambaNova | cloud.sambanova.ai, em "API Keys" | `SAMBANOVA_API_KEY` |
| `novita` | Novita AI | novita.ai, em "Key Management" | `NOVITA_API_KEY` |
| `nebius` | Nebius Token Factory | tokenfactory.nebius.com, em "API keys" | `NEBIUS_API_KEY` |
| `hyperbolic` | Hyperbolic | app.hyperbolic.ai, em "API Keys" | `HYPERBOLIC_API_KEY` |
| `siliconflow` | SiliconFlow | cloud.siliconflow.com, em "API Keys" | `SILICONFLOW_API_KEY` |
| `baseten` | Baseten | app.baseten.co, em "API keys" | `BASETEN_API_KEY` |
| `friendli` | FriendliAI | friendli.ai, em "Friendli Suite" | `FRIENDLI_TOKEN` |
| `wandb` | W&B Inference (Weights & Biases) | wandb.ai, em "User settings" | `WANDB_API_KEY` |
| `scaleway` | Scaleway (na Europa) | console.scaleway.com, em "API keys" | `SCW_SECRET_KEY` |
| `ovhcloud` | OVHcloud AI Endpoints (na Europa) | OVHcloud, em "AI Endpoints" | `OVH_AI_ENDPOINTS_ACCESS_TOKEN` |
| `ollama-nuvem` | Ollama (nuvem) | ollama.com, em "Settings", "Keys" | `OLLAMA_API_KEY` |
| `poe` | Poe | poe.com/api_key | `POE_API_KEY` |

- **Quem cobra:** a empresa, na sua conta. O gemini-code não tem conta em nenhuma delas.
- **A conta do Claude:** a chave vem do Console da Anthropic, que é uma conta separada da assinatura do claude.ai.
- **Apelidos:** também valem `anthropic`, `chatgpt`, `openai` (só nos comandos `ia`), `grok`, `glm`, `sabia`, `hunyuan`,
  `doubao`, `ernie`, `hf` e outros.
- **O modelo "de sempre":** o do Claude, da Mistral, do Jamba e do OpenRouter (`openrouter/auto`) está na tabela. Nas
  outras é o de conversa mais novo da lista da sua chave, e ele muda sozinho quando a empresa lança outro.
- **O que fica de fora da lista:** modelos de imagem, voz, vídeo, embeddings e moderação, que não respondem conversa.

## Guardar a chave

```bash
gemini-code ia                       # a lista: quem tem chave, o modelo de cada uma e quem responde agora
gemini-code ia chave claude          # pede a chave sem mostrar na tela e confere com a empresa antes de guardar
gemini-code ia usar claude           # o Claude passa a responder (o terminal e o site)
gemini-code ia usar voltar           # volta ao que respondia antes
gemini-code ia usar hibrido          # o automático: o modelo local no simples, a nuvem no pesado
gemini-code ia nuvem claude          # no automático, o Claude responde os pedidos pesados (gemini volta ao Gemini)
gemini-code ia modelo claude NOME    # troca o modelo (padrao volta ao de sempre)
gemini-code ia modelos gpt mini      # os modelos que a sua chave enxerga, com um filtro
gemini-code ia testar                # confere todas as chaves sem gastar crédito
gemini-code ia testar claude --gerar # pede um "ok" de verdade ao Claude (gasta um pedido mínimo)
gemini-code ia reserva off           # desliga a reserva da Anthropic (on religa; veja "O Claude" abaixo)
gemini-code ia apagar claude         # apaga a chave guardada neste aparelho (pergunta antes)
```

- **Nada na tela:** a chave é pedida sem aparecer e nunca é repetida, nem um pedaço dela. Uma chave escrita no próprio
  comando (`gemini-code ia chave claude sk-ant-...`) é recusada sem guardar, porque ficaria no histórico do shell.
- **Conferida antes:** o gemini-code lê a lista de modelos com a chave, o que não gasta crédito. Onde a lista é pública
  (o OpenRouter e alguns outros), a conferência usa um endereço que exige a chave ou diz que só vai saber na primeira
  resposta.
  - Uma chave recusada (401) nunca é guardada.
  - Sem internet (ou com 403, 429 ou sem crédito), ela é guardada com o aviso de que não deu para conferir.
    `--sem-conferir` guarda sem perguntar à empresa.
- **O que vem junto ao colar** (aspas, `export NOME=`, `Bearer `) é tirado.
- **A chave errada não passa:** uma chave de outra empresa ("isto parece uma chave do Groq"), o token de login do Claude
  (OAuth) e a chave de administrador são recusados.
- **A chave no lugar do modelo** é recusada sem guardar e sem repetir.
- **A variável do ambiente** também vale, e a chave guardada vale mais que ela.
- **Onde fica:** no `config.json` deste aparelho (`iaChaves`), que só o seu usuário lê e as ferramentas da IA não leem. Na
  versão web, cifrada no cofre deste navegador.
- **A chave de segurança** (`config set-passphrase`) protege só a chave do Gemini, não estas. Na versão web, a senha do app
  protege todas.

### Na página Chaves

- **O cartão "Outras IAs"** mostra as que têm chave (guardada ou de uma variável), o modelo de cada uma e quem responde
  agora, com "Usar" e "Apagar"; embaixo, a busca acha qualquer uma das outras e põe a chave.
- **"Escolher quem responde"** abre a mesma janela do chat.
- **A chave** nunca volta numa resposta, num erro ou no log, e o campo é limpo ao enviar.
- **Durante uma resposta,** usar, apagar e trocar o modelo esperam ela terminar (409).
- **Limites:** no máximo 10 conferências de chave a cada 10 minutos, uma de cada vez.

### No chat do terminal

- `/ia` mostra a lista e quem responde nesta conversa; `/ia claude` usa o Claude só nela, e `/ia auto` volta ao do config.
- `/model gpt-5.2` não manda um modelo do GPT para o Gemini: ele diz para usar `/ia gpt gpt-5.2`.
- **Uma chave colada no `/ia`** é recusada sem ser repetida e sai do histórico da seta para cima.
- **Trocar de IA no meio da conversa funciona.** O raciocínio que só uma IA entende (o do Claude, com a assinatura; o
  cifrado do GPT; o do DeepSeek) fica guardado para ela e não é mandado para as outras.

## "Testar tudo" e `gemini-code testar`

A etapa **"Outras IAs"** confere cada chave (guardada ou da variável) sem gastar crédito. O teste nunca pede uma resposta a
estas IAs, porque cada empresa cobra.

| Linha | Quando |
|---|---|
| `Chave do Claude: a chave vale (3 modelos na lista; usa o ...)` | tudo certo |
| `... (responde agora)` / `(nuvem do automático)` | é a IA que a conversa usa |
| aviso: `o modelo X não aparece nela` | o modelo escolhido não está na lista da chave |
| aviso: `não achei um modelo de conversa nela` | a lista não tem um modelo de conversa |
| falhou: `sem chave (responde agora): os pedidos vão falhar` | a IA em uso está sem chave |
| falhou/aviso: `a chave foi recusada (401)` | é falha na IA em uso e aviso nas outras, com o conserto |
| aviso: `limite de pedidos por minuto (429)` | teste de novo daqui a um minuto |

- **Sem internet,** cada IA aparece como "não testado". A etapa inteira tem 40 s, e cada pedido, 15 s.
- **O Ultra** aparece com o modelo escolhido, também quando ele é de outra IA ou roda no aparelho.
- **Nenhuma chave aparece na saída,** nem se a resposta da empresa repetir uma.

## Como cada uma é chamada

- **Sempre o endereço oficial fixo** de cada empresa, em https (`src/ias.js`).
  - Ele nunca vem do config, de uma variável, do modelo ou de uma página.
  - Todo pedido sai com `redirect: 'error'`: um redirecionamento levaria a chave para outro lugar.
  - A chave vai só no cabeçalho: `x-api-key` no Claude, `Authorization: Bearer` nas outras.
- **Sempre em streaming,** com prazo de inatividade: um modelo que pensa por minutos não é cortado no meio, e a resposta
  inteira tem um teto de 64 MB.
- **Os erros são textos nossos em português,** com o que fazer e a frase da empresa limpa: uma linha, sem controles e sem
  nenhuma chave.
- **O mesmo código no aparelho e na versão web** (`src/providers/nucleoDasIas.js`, `formatos.js`, `formatoClaude.js`): um
  conserto vale nos dois.

### O Claude (API direta da Anthropic)

O `fetch` do Node em `POST https://api.anthropic.com/v1/messages`, com a versão da API `2026-10-21`, sem biblioteca nova. Foi a
sua escolha ("API direta").

- **Raciocínio:** o esforço (`output_config.effort`) segue o modo de pensamento do gemini-code e fica o mesmo durante a
  resposta inteira, porque trocar no meio joga fora o cache:

  | Modo de pensamento | Esforço |
  |---|---|
  | `auto` | `high`; menor num pedido simples, numa conversa curta |
  | `alto` (Ultra) | `xhigh` (ou `max`) |
  | `economico` | `medium` |
  | `baixo` | `low` |

- **O raciocínio volta igual** (com a assinatura), como a Anthropic exige.
- **Recusa:** quando o Claude recusa por uma regra de segurança da Anthropic, a parte já recebida é descartada e você lê o
  motivo.
- **A reserva da Anthropic está LIGADA** (`fallbacks: "default"`, beta `server-side-fallback-2026-07-01`). Numa recusa dessas,
  a própria Anthropic passa o pedido a outro modelo dela, e um aviso diz qual respondeu. Isso só acontece nos modelos que
  aceitam a reserva.
  - **Para desligar:** `gemini-code ia reserva off`. `gemini-code ia reserva` mostra como está.
- **Ferramentas:** a entrada chega em pedaços e só é usada se o JSON estiver inteiro. Uma ferramenta cortada pelo limite de
  tamanho, ou de uma resposta recusada, nunca roda: um `write_file` com o arquivo pela metade não acontece.
- **Cache automático:** o começo igual da conversa sai mais barato no passo seguinte. O `/custo` conta o que ele poupou.
- **Tentar de novo:** só nos erros em que a API diz que não fez nada (500, 504 e 529), no máximo duas vezes, e nunca depois
  de aparecer texto ou de um "Parar". O 429 espera só se você ligou `config set-wait-quota`.

### O GPT e a Perplexity (formato Responses)

- **GPT:** `POST /responses`, com `store: false` (a OpenAI não guarda a conversa) e o raciocínio cifrado voltando no passo
  seguinte. Os modelos de pesquisa, que só existem no formato antigo, vão pelo `/chat/completions`.
- **Perplexity:** o Sonar pesquisa na web e responde com as fontes, que aparecem embaixo da resposta.

### As outras (formato da OpenAI)

`/chat/completions`, cada uma no endereço da empresa.

- **DeepSeek:** o raciocínio volta para ele entre uma ferramenta e outra, como a DeepSeek pede. Não recebe imagens: uma
  imagem enviada vira um aviso em texto.
- **OpenRouter:** com `openrouter/auto`, o roteador dele escolhe o modelo; na lista você fixa um. Os cabeçalhos
  `HTTP-Referer` e `X-Title` só dizem que é o gemini-code, nada sobre você.
- **O raciocínio:** no Ultra vai o maior nível que o modelo aceita, e num pedido simples, um nível baixo. No resto, o modelo
  decide.

## O que continua com o Gemini

- **Mídia e "Meu dia":** fotos, vídeos e músicas com IA (Nano Banana, Omni, Lyria) e o "Meu dia" (Google).
- **A voz ao vivo** e, na versão web, o áudio de uma mensagem quando quem responde não ouve.
- **O modo solo** (`gemini-code solo on`) continua sem IA nenhuma além do code-ia.

## Na versão web

- **As chaves** se põem na página Chaves, vão direto do navegador para a empresa e ficam cifradas no cofre deste navegador.
- **Fotos e as ferramentas do site** vão para a IA escolhida; quem não aceita segue a tabela de cima.
- **Nem toda empresa aceita ser chamada de um navegador.** Quando ela recusa a ligação, a mensagem diz isso e sugere usar
  essa IA no terminal ou no site do aparelho. Não deu para conferir quais aceitam.

## Segurança

- **Fora do alcance da IA:** o `config.json` está em `SECRET_PATHS` e `PROTECTED_PATHS`.
- **Tapadas nas saídas:** o resultado de toda ferramenta passa pela máscara do cofre (`cofre.mascararSaida`) antes de chegar
  ao modelo, ao log de ações ou a um hook. Ela cobre as chaves destas IAs, guardadas ou da variável do ambiente.
- **Uma chave colada numa conversa** é achada antes de ir para o modelo, quando ela tem um começo conhecido (`sk-`,
  `sk-ant-`, `sk-or-`, `gsk_`, `xai-`, `pplx-`, `nvapi-`, `hf_`...).
- **O `security_scan`** também acha essas chaves em arquivos.

## O que ainda não foi conferido

- **Tudo contra as APIs de verdade.** Veja o aviso no começo.
- **Quais empresas aceitam ser chamadas de um navegador** (a versão web).
- **A xAI com uma chave inválida:** pode responder 400 em vez de 401. Nesse caso, a chave inválida aparece como "não deu
  para conferir" (é guardada com aviso), não como "recusada".
- **O que o Gemma aceita na API do Gemini:** a instrução do sistema e as ferramentas. O gemini-code tenta e aprende com a
  recusa.

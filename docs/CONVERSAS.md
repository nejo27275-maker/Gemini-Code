# Conversas guardadas e plugins — v0.65.0

## As conversas, como no ChatGPT

No site (`gemini-code site`), cada conversa fica guardada sozinha, no fim de cada resposta. A lista fica do lado do
chat:

- **Os grupos:** Fixadas, Hoje, Ontem, Últimos 7 dias, Últimos 30 dias e Mais antigas.
- **Abrir:** toque numa conversa para vê-la e continuar de onde parou. Se ela era com um aliado, o site troca para
  ele (se ele não existe mais, segue com o agente geral e avisa).
- **Nova conversa:** o botão no topo da lista (ou no topo do chat, e na página de voz). A de antes fica guardada.
- **Buscar:** a caixa procura no título e no que você escreveu, sem diferença de acento ou maiúscula.
- **O botão ⋯ de cada conversa:**
  - renomear;
  - fixar no topo;
  - exportar (um arquivo `.md` com as falas, sem os resultados das ferramentas);
  - apagar (pergunta antes; apagar a aberta começa uma nova).
- **No celular:** o botão ☰ no topo abre a lista por cima da conversa; tocar numa conversa, ou fora da lista, fecha.
- **O título** vem da primeira mensagem (cortado numa palavra). A aba do navegador mostra o título da conversa aberta.
- **As páginas do site** (Design, Xadrez, Bíblia, Automações) e os **Plugins** estão no fim da lista. Antes ficavam no
  topo, que no celular não cabia.

No terminal:

```bash
gemini-code conversas                         # a lista (★ = fixada)
gemini-code conversas --buscar viagem         # buscar
gemini-code conversas ver ID                  # as falas de uma conversa
gemini-code conversas exportar ID --saida conversa.md   # em Markdown (nunca por cima de outro arquivo)
gemini-code conversas renomear ID "Novo nome" | fixar ID | soltar ID | apagar ID
```

### Onde fica e quem pode mexer

- **Onde:** `~/.gemini-code/conversas`, um arquivo por conversa (com o histórico que a IA usa para continuar) e um
  índice para a lista. Os arquivos são gravados de uma vez, com permissão 0600.
- **Protegida e secreta:** as ferramentas de arquivo da IA não leem nem gravam nessa pasta.
  - **Não gravam:** uma conversa falsa voltaria inteira para o contexto ao ser reaberta.
  - **Não leem:** são as suas conversas.
- **As fotos e os vídeos:** não ficam aqui. O histórico guardado não tem as imagens (a IA já as tirou depois de ver),
  e a conversa guarda só o caminho dos arquivos em `midia-recebida/`. Ao reabrir, o site confere cada arquivo de novo
  (o tipo, que é um arquivo comum e que não é protegido); o que foi apagado fica de fora.
- **Limites:**
  - uma conversa passa de 8 MB: o começo sai, por mensagens inteiras, e fica um aviso no lugar;
  - mais de 1000 conversas: as mais antigas que não estão fixadas saem.
- **Nunca no meio de uma resposta:** abrir outra conversa espera a resposta terminar (ou o "Parar").
- **Um erro ao guardar** (disco cheio) não estraga a resposta; o terminal do site mostra o aviso.

## Os plugins

A página **Plugins** (no fim da lista de conversas) e o comando `gemini-code plugins` mostram o que dá para ligar.

- **Ferramentas extras:** o gemini-code tem ferramentas que o chat comum não carrega por padrão. Cada uma custa um
  pouco em cada pedido, e algumas tocam em dado sensível ou em aparelho. Os aliados ligam as deles; aqui você liga no
  chat comum:
  - saúde, câmera, vídeo e foto, compras do mês, redes sociais, controlar o computador, desafios;
  - treinador de futebol, telefone e WhatsApp, video game, engenharia reversa, proteção do celular;
  - criador de design, antivírus, xadrez, Bíblia, plano de leitura da Bíblia e automações.
- **As sensíveis** (saúde, câmera, redes sociais, computador, telefone, proteção do celular e plano de leitura) dizem
  o que muda e pedem um "sim" a mais para ligar.
  - Ligar não tira nenhuma confirmação: cada foto da câmera, cada publicação e cada ação no computador continuam
    perguntando.
  - Desligar não pergunta.
- **Aliados:** os assistentes com instruções, ferramentas e memória próprias (como os GPTs). "Conversar" troca o chat
  para ele. Crie com `gemini-code aliados criar`.
- **Conectores (MCP):** os servidores que dão ferramentas novas à IA. A página mostra só o nome, o tipo ("no aparelho"
  ou "na rede") e se está desligado; o comando, as variáveis e o endereço podem ter segredo e nunca aparecem. Para
  adicionar ou tirar: `gemini-code mcp`.
- **Skills:** as instruções que a IA lê quando o assunto pede (`~/.gemini-code/skills`).
- **Nunca no meio de uma resposta:** ligar ou desligar espera (a lista de ferramentas não muda no meio de uma
  execução).

```bash
gemini-code plugins                     # o que está ligado (●), em parte (◐) ou desligado (○), os conectores e as skills
gemini-code plugins ligar xadrez        # no chat comum
gemini-code plugins ligar camera        # sensível: explica e pergunta
gemini-code plugins desligar camera
```

É o mesmo `ferramentasExtras` do `config.json` (`gemini-code config ferramentas-extras`).

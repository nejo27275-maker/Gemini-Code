# Gastar menos crédito do Gemini — v0.59.0

O gemini-code faz o mesmo trabalho, no esforço máximo, gastando menos. Onde vai o dinheiro num agente:

- **A cada passo (cada ferramenta), a conversa inteira é reenviada.** Uma tarefa com 20 passos manda o começo da
  conversa 20 vezes.
- **O "pensamento" do modelo** é cobrado como texto de saída, o mais caro.
- **Cada ferramenta declarada** custa tokens em todo pedido.

## O que o gemini-code faz sozinho (sem perder qualidade)

- **Cache do Gemini:**
  - o começo de cada pedido (o prompt do sistema, as ferramentas e o histórico) fica igual de um passo para o outro,
    e o histórico só cresce no fim;
  - é isso que o cache implícito do Gemini precisa para cobrar **90% menos** nos tokens repetidos;
  - o `/custo` do chat mostra quanto veio do cache e quanto a entrada saiu mais barata.
- **Leituras repetidas não vão de novo:**
  - quando o modelo lê de novo o mesmo arquivo, a mesma pasta ou a mesma busca no mesmo pedido, e o resultado é o
    mesmo, vai um aviso curto apontando o passo em que ele já está;
  - o modelo continua vendo tudo, porque o resultado anterior segue no histórico;
  - se o arquivo mudou, o resultado é outro e vai inteiro;
  - quando o histórico é resumido para caber, a memória das leituras é esquecida e a leitura vai inteira de novo.
- **Uma pergunta é um pedido só (v0.107.0):** o "Melhorar o pedido" era um pedido a mais em toda mensagem; agora só
  entra quando você pede para criar algo.
- **Aprender sozinha (v0.107.0) quase nunca custa um pedido a mais:** só quando você ensinou, corrigiu ou disse como quer a
  resposta, e no máximo 30 por dia, com o modelo rápido. As anotações que vão com a pergunta têm teto (cerca de 3.600
  letras no total). Um estudo gasta 3 pedidos. Para desligar: `gemini-code aprender desligar`. Veja `docs/APRENDER.md`.
- **Ferramentas sob demanda:** saúde, câmera, redes, celular, video game, proteção, design e as outras só entram
  quando um aliado ou a página precisa delas.
- **O pedido leve (v0.112.0):** as ferramentas grandes e raras (fotos com IA, adb, navegador, print de site, pedir uma chave, workflows)
  só vão no pedido quando o assunto da conversa pede.
  - Um pedido de código saía com cerca de 36 mil letras de texto fixo; agora sai com cerca de 21 mil.
  - Se o agente precisar de uma que não foi, ele a liga sozinho com a `mais_ferramentas`: a lista cresce no fim, uma vez, e o começo
    do pedido continua igual (é o que o cache precisa).
  - O que uma ferramenta devolve também encurtou: o caminho do backup não vai mais em cada edição, e a explicação da sandbox só vai
    junto de um erro que pode ter vindo dela.
  - `gemini-code config set-pedido completo` manda todas sempre, como antes.
- **Uma pergunta com dado de hoje é um pedido, não dois (v0.112.0):** "quanto está o dólar?", "vai chover amanhã em Campinas?" e "qual a
  última versão do node?" são reconhecidas no aparelho; o dado vem da fonte aberta e vai junto da mensagem. Antes, o primeiro pedido
  servia só para a IA pedir a busca. Veja `docs/PESQUISA.md`.
- **Os testes antes de encerrar (v0.112.0) não gastam pedido:** quem roda é o gemini-code, e a IA só é chamada de novo se algo falhar.
  A revisão do que mudou gasta um pedido, e só quando você limitou a mudança e ela passou de um lugar. A conferência de cada regra
  também gasta um, e só num projeto sem testes, com um pedido de várias exigências.
- **Saídas repetidas chegam resumidas (v0.112.0):** centenas de linhas parecidas seguidas (os testes que passaram, um progresso) viram as
  primeiras, a última e "mais N linhas parecidas". Uma linha com cara de falha nunca entra nesse resumo. Uma saída de 80 mil letras,
  com uma falha no meio de 1.400 testes, foi para a IA com 1.162.
- **Medir:** embaixo de cada resposta do chat, o tempo e os tokens (v0.107.0); o `/custo` do terminal mostra os tokens de pensamento (cobrados como saída) e os que vieram do cache.

## O pensamento (você escolhe)

```bash
gemini-code config set-pensamento auto        # o padrão: na medida do pedido (um pedido simples pensa pouco)
gemini-code config set-pensamento economico   # pensa à vontade no começo de cada pedido e pouco nos passos de ferramenta
gemini-code config set-pensamento baixo       # pouco pensamento em tudo: o mais barato
gemini-code config set-pensamento alto        # muito pensamento em tudo: o mais caro
```

- **O "auto" (v0.107.0):** o gemini-code olha o pedido no aparelho, sem gastar nada:
  - um pedido simples ("oi", "qual é a capital da Austrália?") pensa pouco, então responde logo e custa menos;
  - conta, código, análise, saúde, lei e dinheiro ficam com o modelo, que pensa o que precisar;
  - na dúvida, o pedido conta como mais difícil do que é;
  - depois do primeiro passo (uma ferramenta), quem decide é o modelo.
- **Por que "economico" quase não perde nada:** o plano da tarefa é feito no primeiro passo, com o pensamento livre.
  Os passos seguintes (ler um arquivo, rodar um teste, editar) raramente precisam pensar muito.
- **O campo certo para cada família:**
  - Gemini 3 em diante: `thinkingLevel` `low`/`high`, os dois níveis que todos os modelos aceitam;
  - Gemini 2.5: `thinkingBudget` 1024 ou dinâmico;
  - Gemma (v0.107.0): só o `high`, no Ultra ou no `alto`;
  - as outras IAs: o esforço de cada uma (`docs/IAS.md`).
- **Se a API recusar** o campo num modelo, o pedido vai de novo sem ele, e o modelo fica anotado para não receber mais
  nesta execução.

## Não medido aqui

Os testes conferem o pedido que sai (o campo do pensamento, o aviso no lugar da leitura repetida, o começo igual do
pedido) com uma API falsa. **Quanto você economiza depende da tarefa**, e não foi medido com o Gemini de verdade:

- o cache implícito só vale a partir de um tamanho mínimo de pedido (alguns milhares de tokens);
- o Google decide quando o cache acerta.

O `/custo` mostra o que aconteceu na sua conversa.

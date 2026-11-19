# Modo treino — v0.66.0

O treino com o celular na mão. A página monta o treino, conta os tempos, anota o que você fez e mostra o progresso das
semanas.

```bash
gemini-code treino                           # abre a página no navegador (ou: o ☰ do chat › Treino)
gemini-code treino academia --objetivo hipertrofia --nivel iniciante   # o treino de academia do dia, no terminal
gemini-code treino progresso                 # as cargas de cada exercício (a última vez e a melhor série)
gemini-code treino registrar --minutos 60 --pse 7 --grupo Academia     # anotar um treino ou jogo pelo terminal
gemini-code treino carga [--grupo Sub-15] | lista | apagar ID
```

A página tem três jeitos de montar: **Academia**, **Futebol** e **Por tempo**.

## Academia

### Montar

- **O formulário:** escolha o objetivo, o nível, a divisão, o treino do dia e quanto tempo você tem.
- **O objetivo:**
  - **ganhar músculo:** 8 a 12 repetições, 1 minuto e meio de descanso;
  - **força:** 4 a 6 repetições, 2 minutos e meio de descanso (para o iniciante, 8 a 10: primeiro a técnica);
  - **resistência:** 15 a 20 repetições, 45 segundos de descanso;
  - **condicionamento (perder gordura):** 12 a 15 repetições, descanso curto e cardio no fim.
- **O nível** decide quantas séries e quais exercícios. O iniciante faz leg press antes do agachamento livre, e o
  supino com halteres antes do supino com barra.
- **A divisão:**
  - **corpo todo:** 2 ou 3 vezes por semana;
  - **AB:** superiores e inferiores;
  - **ABC:** peito, costas e pernas;
  - **em casa:** sem nenhum aparelho.
- **O tempo:** o treino cabe no tempo que você tem. Se faltar, ele tira séries. Se o seu nível pede menos tempo, ele
  avisa: mais tempo não é mais resultado.
- **Cada treino tem:**
  - o aquecimento (5 minutos de cardio leve) e a volta à calma (alongamento);
  - os exercícios, cada um com as dicas de técnica e os cuidados (barra pesada: alguém ajudando ou os pinos do rack);
  - as **linhas de segurança**, que nenhum treino tira: aquecer e começar leve; dor no peito, tontura ou falta de ar,
    pare na hora; com pressão alta, problema de coração, lesão ou gravidez, só com liberação médica; e a carga certa
    deixa 1 ou 2 repetições na reserva.
- **Do meu jeito:** o botão **Exercício por exercício, do meu jeito** (ou **Editar** num treino montado). Cada
  exercício tem séries, repetições (10, ou uma faixa como 8-12), a carga e o descanso. Para prancha ou esteira, marque
  **por tempo**.
- **Pela IA:** no botão **IA**, peça "monte um treino para mim, iniciante, 3 vezes por semana, 45 minutos". O treino
  que ela montar aparece com **Usar este treino**.

### No treino, série por série

- **Cada série** mostra o exercício, "Série 2 de 3" e o alvo ("8-12 repetições · 60 kg").
- **Fiz a série:**
  - anote as repetições e a carga (com os botões − e +, de 1 repetição e de 2,5 kg);
  - as repetições já vêm preenchidas com as da série anterior;
  - toque em **Fiz a série**.
- **O descanso** conta sozinho, com três bipes nos últimos 3 segundos e o apito no fim. Há **+30 s** e **Pular o
  descanso**.
- **A voz do aparelho** anuncia o próximo exercício e cada série. O celular vibra.
- **Prancha e esteira:** toque em **Começar**, e o tempo conta.
- **Errou?** **Desfazer a última série** volta para ela, com o que você digitou.
- **Nada se perde:** a tela fica acesa, e trocar de app ou recarregar a página não perde o lugar nem as séries.

### Depois: a carga de hoje

- **No fim:** a página mostra as séries e o volume (repetições × carga), pergunta quanto cansou (a PSE) e guarda tudo.
- **Da próxima vez,** cada exercício mostra a última vez e a **carga de hoje**, pela "dupla progressão":
  - fez o topo da faixa (12, no 8-12) em todas as séries? Suba 2,5 kg, ou 5 kg nas pernas;
  - ficou abaixo do começo da faixa? Mantenha (ou tire um pouco, se a técnica caiu);
  - no meio? Mantenha a carga e busque mais repetições.
  - A carga sugerida já vem no campo.
- **O progresso** (na página da carga e em `gemini-code treino progresso`) mostra, de cada exercício, a última vez e a
  melhor série, com o **1RM estimado**. É uma conta (Epley) para comparar pesos e repetições diferentes: ninguém
  precisa testar a carga máxima.
- **A rotação:** depois do treino A, a página já sugere o B.

## Futebol

- **Montar:** o treinador de `gemini-code futebol treino`. Escolha o tema, a categoria (sub-7 a adulto), os jogadores,
  os goleiros e os minutos.
- **Os exercícios** têm organização, regras e pontos de correção.
- **Os jogos reduzidos** viram séries com descanso: "blocos de 3 minutos com 1 de descanso" apitam a cada bloco.
- **No campo:**
  - o relógio grande conta o tempo de cada trecho;
  - a cor muda com a fase: aquecimento âmbar, principal verde, jogo azul, descanso azul-claro, volta à calma violeta;
  - o apito toca na troca, e há bipes nos 3 segundos finais e a voz anunciando o próximo exercício;
  - a água: um aviso a cada 15 minutos.
- **Os botões:** pausar, voltar, pular, **+1 min** no trecho e encerrar.
- **As linhas de segurança** do futebol: água e pausas; pancada na cabeça, **na dúvida, fora**.

## Por tempo

Cada bloco tem um nome e o tempo, ou séries (ex.: 6 vezes 30 segundos, com 30 de descanso). Serve para corrida, HIIT,
alongamento ou qualquer treino contado no relógio.

## O fim: quanto cansou (PSE)

| PSE | Quanto cansou |
|---|---|
| 0 | Repouso |
| 1 | Muito, muito fácil |
| 2 | Fácil |
| 3 | Moderado |
| 4 | Um pouco difícil |
| 5 | Difícil |
| 7 | Muito difícil |
| 10 | Máximo |

- **A carga da sessão** é a PSE vezes os minutos (a "PSE da sessão", de Foster). 60 minutos com PSE 7 dão 420 UA.
- **Os jogos também contam:** use **Anotar um treino ou jogo** na página da carga.

## A carga das semanas

- **O gráfico:** a carga de cada dia nos últimos 28 dias.
- **Os números:**
  - os **últimos 7 dias** (a aguda) e a **média semanal de 4 semanas** (a crônica);
  - o **ACWR**, a aguda dividida pela crônica: de 0,8 a 1,3 é a faixa segura; acima de 1,5, um aumento brusco;
  - com menos de 3 semanas de registros, o ACWR aparece como "—";
  - a **monotonia**: acima de 2, os dias estão todos parecidos.
- **Os grupos** (Academia, Sub-15...) ficam separados.
- **Os números orientam;** não preveem lesão.

## Onde fica e quem pode mexer

- **O registro:** `~/.gemini-code/treinos/registro.json`, com as séries da academia. Ele é gravado de uma vez, com
  permissão 0600.
- **Protegido:** a IA não grava ali pelas ferramentas de arquivo. Uma carga falsa mudaria o seu treino.
- **Secreto:** a IA também não lê ali; é dado seu (e do seu time).
  - Ela lê só pelas ferramentas `academia` (o progresso) e `futebol` (a carga).
  - Para anotar um treino contado na conversa, ela pergunta antes.
- **Um arquivo estragado** não some: fica guardado de lado quando você anota o próximo treino.
- **O treino aberto e o andamento** ficam no próprio navegador.

## Limites

- **Não é um profissional:** a página não substitui o profissional de educação física. Ela nunca indica remédio,
  suplemento ou hormônio.
- **O que você anota:** a página não mede nada sozinha (nem repetições, nem frequência cardíaca). A carga sugerida é
  uma conta sobre o que você anotou.
- **O som e a voz:** o som só toca depois de um toque na tela (regra dos navegadores), e alguns celulares não têm voz
  em português instalada.
- **Segundo plano:** com a tela apagada ou o navegador em segundo plano, o Android pode segurar o apito até você
  voltar. O tempo continua certo.

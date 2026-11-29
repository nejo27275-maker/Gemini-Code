# Entrega v0.66.0 — o modo treino (academia, futebol e por tempo)

## O núcleo (`src/site/publico/treino-nucleo.js`, o mesmo na página e no servidor)

- **`validarSessao`** confere todo treino de fora (a página, a IA, o localStorage, a API):
  - só os campos conhecidos;
  - números com limite, textos sem controles nem bidi;
  - as linhas de segurança sempre na frente.
  - Há dois tipos:
    - **por tempo** (`blocos`): cada bloco com segundos, ou séries de trabalho e descanso;
    - **academia** (`tipo: 'academia'`, `exercicios`): séries, repetições "10" ou "8-12" (ou tempo), carga de 0 a
      500 kg e descanso.
- **O ao vivo por tempo:**
  - `linhaDoTempo` monta os trechos (o "+1 min" desloca os seguintes) e `posicao` acha o trecho pelo tempo;
  - `ajustarSeries` encaixa as séries no tempo do bloco;
  - `anuncio` e `rotuloDoTrecho` dão a voz e os rótulos.
- **Academia:**
  - `passosDaAcademia` faz a sequência de séries e descansos;
  - `rmEstimado` é a fórmula de Epley;
  - `textoDoExercicio` escreve o exercício em texto.
- **`resumoParaIA`** leva o treino e o andamento para a IA, marcados como conteúdo.

## A academia (`src/academia.js`)

- **A biblioteca:** 36 exercícios, cada um com o grupo, o equipamento, o nível mínimo, as dicas de técnica e os
  cuidados. Os de casa não pedem aparelho.
- **`planejarAcademia({ objetivo, nivel, divisao, dia, minutos })`:**
  - as faixas seguem as orientações gerais (ACSM): força 4–6 (o iniciante 8–10), hipertrofia 8–12, resistência
    15–20, condicionamento 12–15 com cardio;
  - o primeiro exercício de cada vaga que cabe no nível, sem repetir;
  - cabe no tempo (tira séries se precisar) e avisa quando o nível pede menos tempo;
  - aquecimento e alongamento (encurtados num treino de até 30 minutos).
- **`sugerirCarga`:** a dupla progressão — o topo da faixa em todas as séries sobe 2,5 kg (5 nas pernas), abaixo do
  começo mantém.

## O servidor

- **`src/treino/index.js`:**
  - o registro (`TREINOS_DIR`, em `PROTECTED_DIRS` e `SECRET_DIRS`), gravado de uma vez, 0600, sem links;
  - o arquivo estragado fica de lado na próxima gravação; as entradas são conferidas de novo ao ler;
  - as séries da academia vão com cada treino;
  - `historico` dá, de cada exercício, a última vez e a melhor série;
  - `carga` traz os 28 dias e os números de `calcularCarga`;
  - `sessaoDoTreino` passa o treino do futebol para o ao vivo.
- **As rotas `/api/treino/*`:** `opcoes`, `montar` (futebol), `academia`, `sugestoes`, `progresso`, `carga`,
  `registrar` e `apagar`.
- **A pergunta à IA (`treino` em `/api/conversa`):**
  - o treino é conferido de novo, e o andamento também (o bloco e o tempo, ou o exercício e a série);
  - liga o `futebol` e a `academia` (`LIGAVEIS_NA_SESSAO`);
  - `MARCA_TREINO` tira o contexto do histórico;
  - o treino que a ferramenta monta chega no evento `treino` (`src/treino/eventos.js`), conferido.

## As ferramentas

- **`futebol`:**
  - "treino" aparece na página;
  - "carga" sem sessões lê o registro;
  - "registrar" pergunta (uma regra `futebol(registrar ...)` dispensa) e recusa na rotina e no convidado.
- **`academia` (nova, sob demanda, e o plugin "Academia"):** "treino" (com a carga sugerida e a página),
  "exercicios" e "progresso". Ela não grava nada, e o convidado não lê o registro.

## A página (`/treino`)

- **As abas:** Academia, Futebol e Por tempo, mais o editor de academia (e o "Editar").
- **O ao vivo por tempo:** o relógio pelo `Date.now` (sem contar tiques), o apito e os bipes pela Web Audio, a voz,
  a vibração, o Wake Lock e a água.
- **O ao vivo da academia:**
  - "Fiz a série" com as repetições e a carga;
  - o descanso que conta e avança em sequência depois do segundo plano;
  - "+30 s", "Pular", "Desfazer";
  - a série de tempo.
- **O fim:** a PSE e as séries no registro. Depois de um treino montado, o dia seguinte da divisão (A → B → C).
- **A carga:** o gráfico SVG de 28 dias, o ACWR ("—" sem 3 semanas), o progresso da academia, apagar com
  `abrirDialogo`.
- **A IA:** o treino e o andamento vão junto; o treino montado aparece com "Usar este treino" (pergunta se outro está
  rodando).

## O resto

- **O comando** `gemini-code treino` (academia, progresso, registrar, carga, lista, apagar).
- **Os atalhos:** o "Treino" na lista do chat, o atalho do app (PWA), o Termux:Widget e "Gemini Treino" no APK
  (0.66.0), com o ícone do cronômetro.
- **Corrigido:**
  - o treinador de futebol com minutos negativos de 20 a 29 minutos;
  - os caracteres bidi literais em três expressões (`tests/codigoLimpo.test.js` confere tudo).
- **Um teste novo** confere, em cada página, que os ids não se repetem e que todo id do script existe.

## Testes

- **`tests/treino.test.js`:** o núcleo, o futebol (todas as durações), a academia (todas as combinações), a carga
  sugerida, o registro, o site, as ferramentas e o comando.
- **`tests/treinoNavegador.test.js`** (3, num Chromium de verdade):
  - o futebol ao vivo e a carga;
  - por tempo, a IA e o celular;
  - a academia série por série, com a carga sugerida na volta.
- **`tests/codigoLimpo.test.js`** e o teste dos ids das páginas (`tests/site.test.js`).

# Xadrez — v0.61.0

Jogar contra a máquina e aprender com um professor que comenta cada lance. No navegador, no terminal ou conversando
com a IA.

```bash
gemini-code xadrez                           # abre o tabuleiro no navegador (o site do gemini-code)
gemini-code xadrez jogar --nivel 3           # uma partida aqui no terminal, contra a máquina
gemini-code xadrez analisar "FEN"            # quem está melhor e os melhores lances (ou --pgn ARQUIVO, --lances "1.e4 e5")
gemini-code xadrez problemas                 # problemas de tática (resolver: xadrez problema ID)
gemini-code xadrez licoes                    # as lições (ler: xadrez licao ID)
gemini-code xadrez aliado                    # cria o aliado "xadrez", o professor
```

## A página (`/xadrez`)

- **Jogar:** toque na peça e depois na casa, ou arraste.
  - Contra a máquina (níveis de 1, iniciante, a 8, máximo) ou contra outra pessoa no mesmo aparelho.
  - Quando o peão chega ao fim, você escolhe a peça.
  - "Virar" vira o tabuleiro.
  - A partida fica guardada: fechar e abrir a página não perde nada.
- **O professor** comenta cada lance seu:
  - a nota: ótimo, bom, imprecisão, erro ou erro grave;
  - o que o lance faz: toma, ameaça, garfo, deixa peça sem defesa, desenvolve, ocupa o centro;
  - se havia um lance melhor, qual era. "Tentar de novo" volta o lance; "Mostrar o melhor" desenha a seta verde.
  - Ele também conta o que a máquina jogou e avisa quando ela deixou uma peça sem defesa.
- **As ferramentas:**
  - **Dica**, em três toques: a peça, depois a ideia, depois o lance.
  - **Analisar:** quem está melhor (também na barra ao lado do tabuleiro) e os três melhores lances, com setas.
  - **Revisar a partida:** confere todos os seus lances. Cada erro tem um botão "Ver", que mostra a posição com o
    lance jogado (seta laranja) e o melhor (seta verde).
- **Problemas:** mates em 1, garfo, espeto e cravada. A página marca os que você resolveu. Errou? Ela volta a
  posição para você tentar de novo.
- **Lições:** como as peças andam, xeque e mate, roque/en passant/promoção, princípios da abertura, táticas, mate
  com dama, mate com torre e a oposição. As lições com posição têm "Praticar contra a máquina".
- **PGN e FEN:** "Copiar PGN" guarda a partida, e "Colar PGN/FEN" abre uma partida ou uma posição.
- **A IA ("IA" no topo):**
  - ela recebe a partida inteira, conferida lance a lance pelo servidor, e pode desenhar setas e marcar casas no
    seu tabuleiro;
  - ela usa a ferramenta `xadrez` para não inventar lances.
- **Sem internet e sem o gemini-code ligado:** o motor roda no navegador, então dá para jogar mesmo assim. Só a IA
  precisa do gemini-code rodando.
- **App instalado:** o atalho "Xadrez" aparece segurando o ícone do app.

## O motor

- **As regras inteiras:** roque, en passant, promoção, xeque, xeque-mate, afogamento, 50 lances, repetição tripla e
  material insuficiente. O gerador de lances confere com o "perft" das posições de referência.
- **A máquina:** busca alfa-beta com aprofundamento iterativo, quiescência, tabela de transposição e lances
  matadores.
  - Os níveis baixos erram de propósito: um pouco de sorteio e de ruído.
  - Na página, a máquina pensa num Web Worker e a tela nunca trava.
  - No servidor e no terminal, ela pensa num worker_thread. Esse cálculo tem prazo, e o Ctrl+C ou o "Parar" cortam
    na hora.
- **A notação:**
  - em português: R rei, D dama, T torre, B bispo, C cavalo;
  - em inglês (o PGN), em UCI (`e2e4`) e com zero no roque;
  - "Rf1" é o rei em português e a torre no PGN, e cada um lê do seu jeito.
- **As armadilhas de abertura:** o professor conhece algumas, como a de Blackburne-Shilling, em que 4.Cxe5? parece
  ganhar um peão.
  - A busca do celular não enxerga tão longe, por isso o professor avisa pelo nome.
  - Os testes jogam a refutação de cada armadilha e conferem que termina em mate ou em perda de material.

## A ferramenta `xadrez` e o aliado

- **A ferramenta é sob demanda.** Ela entra:
  - no aliado "xadrez" (`gemini-code xadrez aliado`);
  - com `ferramentasExtras`;
  - sozinha, quando você conversa pela página de xadrez.
- **Ações:**
  - analisar, avaliar um lance, dica, explicar um lance, os lances legais;
  - jogar uma sequência e ver a posição;
  - o lance da máquina;
  - abertura e PGN;
  - problemas, conferir a resposta e lições;
  - mostrar setas e casas no tabuleiro da página.
- **Só calcula:** não lê nem grava arquivos, não usa a rede e não pergunta nada.
- **O aliado** usa a ferramenta para tudo: modelos de linguagem erram muito no xadrez "de cabeça". Ele não entrega a
  solução de um problema sem você pedir. Também não ajuda a trapacear numa partida em andamento contra outra pessoa.

## Limites

- **Força:** a máquina no nível 8 é forte para quem está aprendendo, mas não é o Stockfish.
  - O celular olha uns 5 a 8 lances à frente.
  - Numa posição muito tática, a análise pode mudar quando olha mais longe.
- **O professor:** a nota vem de uma busca curta (uns 4 lances à frente). Um lance com uma ideia muito profunda pode
  levar "imprecisão" sem merecer.
- **Aberturas e armadilhas:** o livro tem as aberturas mais comuns e algumas armadilhas, não todas.

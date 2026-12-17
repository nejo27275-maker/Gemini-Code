# Bíblia — v0.62.0 (v0.101.0: também na versão web)

Ler e ouvir a Bíblia, o versículo do dia, planos de leitura, favoritos, busca e uma IA que lê com você.

```bash
gemini-code biblia baixar                    # baixa a Bíblia Livre (licença aberta) para este aparelho — uma vez
gemini-code biblia                           # abre a Bíblia no navegador (ler, ouvir, plano, favoritos e a IA)
gemini-code biblia "João 3:16"               # um trecho aqui no terminal ("Salmos 23" é o capítulo inteiro)
gemini-code biblia dia                       # o versículo do dia
gemini-code biblia buscar "bom pastor"       # onde aparece (também --livro João)
gemini-code biblia plano iniciar ano         # um plano de leitura (ano, nt90, evangelhos30, salmos30, proverbios31)
gemini-code biblia plano                     # a leitura de hoje e o progresso; marcar: biblia plano marcar
gemini-code biblia lembrete 07:00            # um aviso por dia na hora da leitura
gemini-code biblia aliado                    # cria o aliado "biblia" para estudar conversando
```

## O texto

O gemini-code **não traz o texto bíblico** dentro do programa: cada tradução tem dono e licença.

- **`biblia baixar`** instala a **Bíblia Livre**, de Diego Santos, Mario Sérgio e Marco Teles.
  - É uma tradução em português com licença aberta (Creative Commons Atribuição 4.0): pode copiar e compartilhar
    citando a fonte.
  - O arquivo vem do eBible.org (uns 2 MB) e fica no aparelho: depois disso, ler e buscar funcionam sem internet.
  - As notas de rodapé e os títulos de seção ficam de fora, e a atribuição diz isso.
- **Outra tradução:** se você tem o arquivo e pode usá-lo, rode
  `gemini-code biblia importar ARQUIVO --id nome --nome "Nome" --licenca "..."`.
  - O gemini-code lê USFM (em ZIP, numa pasta ou num arquivo) e VPL (um versículo por linha).
  - Com mais de uma tradução, todos os comandos aceitam `--traducao ID`.
- **Bíblias católicas:** os livros deuterocanônicos (Tobias, Judite, Sabedoria, Eclesiástico, Baruc e 1 e 2
  Macabeus) entram quando a tradução os tem. Os planos de leitura passam a incluí-los.

## A página (`/biblia`)

- **Ler:** escolha o livro e o capítulo, ou use as setas (← → no teclado).
  - "A−" e "A+" mudam o tamanho da letra, e a página guarda onde você parou.
- **Ouvir:** a voz do aparelho lê o capítulo versículo por versículo, marcando o que está sendo lido. Com versículos
  marcados, lê só esses.
- **Marcar versículos (toque):** "Favoritar", "Copiar" (com a referência) e "Perguntar à IA".
- **Versículo do dia:** o mesmo o dia todo, com "Ler o capítulo", "Ouvir" e "Favoritar".
- **Plano de leitura:**
  - a leitura de hoje (cada capítulo abre com um toque) e "Marquei como lido";
  - a barra de progresso, a sequência de dias seguidos e os dias atrasados, com um botão para ler o primeiro.
- **Buscar:** acha a palavra sem diferença de acento ou maiúscula, no começo de palavra ("amor" acha "amores", mas
  não "clamor").
- **A IA:** recebe o capítulo aberto e os versículos que você marcou.
  - O servidor lê o texto do disco, não o que a página manda.
  - Ela usa a ferramenta `biblia` para citar outros trechos, sempre da tradução instalada.
- **No app:** segure o ícone do app instalado para o atalho "Bíblia", ou toque no botão "Bíblia" do chat.
- **Mais de uma tradução (v0.101.0):** a página mostra a escolha da tradução (a Bíblia Livre primeiro) e lembra a
  última que você abriu; a que saiu volta para a primeira.

## Na versão web (v0.101.0)

A mesma página roda na versão web (`gemini-code webapp`, a Vercel), com o mesmo código de ler, buscar, o plano, os
favoritos e a ferramenta `biblia` (detalhes em `docs/WEB.md`, "A Bíblia"):

- **Não há download:** o navegador só fala com o Google. A página mostra o link do arquivo da Bíblia Livre no
  eBible.org; você baixa e escolhe o arquivo ("Escolher o arquivo baixado"). Ele é lido no próprio navegador (o ZIP
  aberto aqui, com os mesmos tetos do celular) e nada vai para a internet.
- **A licença vem pelo nome do arquivo:** o `porbr2018_usfm.zip` do eBible.org entra como Bíblia Livre, com a licença
  e a atribuição. Renomeado (ou outra tradução), entra com o nome do arquivo e "licença não informada".
- **Cifrado no navegador:** o texto, o plano e os favoritos ficam no cofre da versão web (com a senha do app, nada
  abre sem ela). A lista "Traduções neste navegador" mostra cada uma, com "Apagar".
- **A IA** recebe o capítulo aberto lido do cofre (nunca o que a página manda) e só a ferramenta `biblia`; a
  `biblia_plano` nunca vem para a versão web.

## O aliado "biblia" e as ferramentas

- **O aliado (`biblia aliado`):**
  - lê e explica a partir do texto instalado, nunca de memória;
  - separa o que o texto diz da interpretação e apresenta com respeito as leituras das tradições cristãs quando elas
    diferem;
  - não usa a Bíblia para atacar ninguém e não pressiona decisões de fé;
  - para uma decisão pessoal séria, sugere também o pastor, o padre ou um líder da comunidade;
  - se a pessoa falar em se machucar, acolhe e passa o CVV (188) e, em perigo agora, o SAMU (192).
- **As ferramentas são sob demanda:**
  - **`biblia`** (ler, buscar, versículo do dia, livros, traduções): só o texto. O site liga esta quando você conversa
    pela página da Bíblia.
  - **`biblia_plano`** (o plano e os favoritos): é pessoal. Só entra no aliado ou com `ferramentasExtras`; o site
    nunca liga. Trocar ou parar o plano pergunta antes, e um convidado do cowork não usa.

## Privacidade

- **O plano e os favoritos** ficam em `~/.gemini-code/biblia/pessoal`. Prática religiosa é dado sensível, então as
  ferramentas de arquivo da IA não leem nem gravam ali.
- **Os textos instalados** também não podem ser gravados pela IA. Assim ninguém planta um "versículo" falso que
  seria citado depois.

## Limites

- **O download** vem de um endereço fixo do eBible.org e não foi testado de verdade aqui: este ambiente bloqueia o
  endereço, então os testes usam um eBible.org de mentira. Na versão web, o arquivo escolhido foi testado com ZIPs de
  texto inventado (num Chromium de verdade), não com o arquivo real da Bíblia Livre.
  - Se o arquivo mudar de lugar, baixe o "USFM" da Bíblia Livre em ebible.org/porbr2018 e rode
    `gemini-code biblia importar ARQUIVO.zip --id blivre --nome "Bíblia Livre"`.
- **Salmos:** as referências do versículo do dia usam a numeração hebraica, a das Bíblias evangélicas e das católicas
  recentes. Numa tradução com a numeração grega, um salmo pode estar um número antes.
- **A busca** acha palavras e expressões, não ideias. Para "onde a Bíblia fala de ansiedade", pergunte à IA: ela
  busca e cita.

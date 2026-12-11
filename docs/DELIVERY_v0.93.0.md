# Entrega v0.93.0 — os erros do outro ambiente e o baralho que vai para o Anki e para planilha

Pedido: "Então faça coisas novas. Você vai e atualiza tudo. E eu vou passar uns erros pra tu [...] São 7 no total: 1 da
pirâmide [...] 6 deste ambiente aqui: 4 de UDP bloqueado, 1 do Git daqui e 1 por falta de espaço no /tmp."

- **De onde partiu:** o commit `e9ad522` (a 0.92.0). O CI do GitHub continua parado pela cobrança da conta (explicado
  no PR); tudo abaixo foi rodado aqui.
- **O que mudou:**
  - **os 7 erros do outro ambiente:** cada um que deu para reproduzir foi reproduzido aqui antes de ser consertado.
    O que é do código foi consertado; o que é do ambiente, o `gemini-code doctor` agora explica;
  - **o modo de estudo:** exportar o baralho para o Anki e para planilha, e importar dos dois;
  - **as dependências:** nada a atualizar (`npm outdated` vazio; o `ws` na 8.23.1, acima do piso de segurança).

## Os 7 erros

### UDP bloqueado (4)

- **A causa:** os 4 testes mandam pacotes UDP de verdade (os comandos do RetroArch e o "ligar pela rede"). Num
  ambiente que barra o UDP, eles falhavam sem nada de errado no código.
- **Como reproduzi:** um módulo carregado antes dos testes (`--require`) barra o UDP de três jeitos:
  - o `bind` falha com EPERM;
  - o envio falha com EPERM;
  - o envio "funciona" e o pacote some, como um firewall que descarta.
- **O conserto nos testes** (`tests/jogo.test.js`):
  - **os 4 que precisam de UDP de verdade** primeiro conferem se um pacote mandado para o próprio aparelho chega. Sem
    isso, eles pulam e dizem o motivo;
  - **os outros 10** não dependem da rede e rodam sempre, com o UDP simulado;
  - **o resultado:** nos três jeitos, 10 passam e os 4 pulam com o motivo. Com `GEMINI_CODE_EXIGIR_UDP=1`, os 4
    falham, como devem. O CI liga essa exigência (`.github/workflows/ci.yml`), então lá eles nunca pulam escondido.
- **O conserto na ferramenta `jogo`** (`motivoDoUdp`):
  - **o UDP barrado no próprio aparelho** (EPERM ou EACCES): a mensagem diz que um firewall, um app de VPN ou de
    proteção, ou o próprio ambiente está bloqueando o UDP. Antes, ela perguntava "o aparelho está na rede?" e
    mandava procurar o problema no lugar errado;
  - **sem caminho até o endereço** (ENETUNREACH e parecidos): ela pergunta do Wi-Fi;
  - **o "ligar pela rede"** com o `bind` barrado agora fecha o socket e diz o motivo, em vez do erro cru do sistema.
    Quando nenhum envio sai, ele diz o motivo do último erro.

  Só o código do erro entra no texto, nunca a mensagem do sistema.

### O Git (1)

- **A causa:** o cofre do branch (`criptografarBranch`, `src/criptografiaPasta.js`) usava `git branch
  --show-current`, que só existe a partir do Git 2.22.
- **O conserto:** `git symbolic-ref --short -q HEAD`, que todo Git tem. Com o HEAD solto, o cofre sai igual, com
  "(detached HEAD)" no lugar do nome do branch (teste novo).
- **Como provei:** com um Git falso que se comporta como o 2.21, o código antigo falhou ("unknown option
  'show-current'") e o novo passou.
- **Os testes que criam repositórios** (`tests/criptografiaPasta.test.js`, `tests/snapshots.test.js`) não dependem
  mais do Git da máquina:
  - não usam `init -b` (só existe a partir do Git 2.28);
  - desligam a assinatura de commit: um `commit.gpgSign` global com um gpg que não responde fazia o commit falhar.

### Falta de espaço no /tmp (1)

- **`npm test` com uma pasta temporária só da rodada** (`scripts/testes.js`):
  - **a causa:** os testes criam milhares de pastas no `/tmp`. As que um teste esquecia de apagar, e as de uma rodada
    interrompida, ficavam para trás e enchiam o `/tmp` rodada após rodada. Neste contêiner já eram 1,7 GB;
  - **o conserto:** o executor dá à rodada o próprio `TMPDIR` (`TMP` e `TEMP` também) e apaga tudo no fim, também
    com Ctrl+C ou com o CI cancelando. `npm run test:security` e `npm run security:fuzz` passam por ele também.
- **O teste do download do pendrive** (`usb/content-manager.js`):
  - **a causa:** o teste do planejamento dependia do espaço livre da máquina que roda a suíte (pedia 550 MiB);
  - **o conserto:** o teste agora informa o espaço (`makePlan(id, alvo, { espacoLivre })`). A mensagem de erro diz
    quanto o arquivo pode ocupar e quanto há livre (antes, só "insuficiente").
- **O Chrome com uma pasta temporária comprida** (`src/navegador.js`). Este apareceu quando o executor novo deu às
  rodadas uma pasta temporária mais funda:
  - **a causa:** o Chrome guarda um soquete (`SingletonSocket`) dentro da pasta temporária. O caminho desse soquete
    tem limite de 108 bytes no Linux e de 104 no macOS, e com um caminho comprido o Chrome não abria ("Socket path
    too long"). 9 testes do navegador falharam assim;
  - **o conserto** (`pastaTemporariaDoChrome`): a pasta temporária do Chrome fica dentro do perfil quando o caminho
    cabe. Se não cabe, ela vai para uma pasta curta (`/tmp`, `/var/tmp` ou `/dev/shm`), apagada ao fechar. Se mesmo
    assim falhar, o erro explica e diz o que fazer;
  - **o resultado:** os 42 testes do navegador de verdade passaram num `/tmp` de 512 MB (antes falhavam), e nada
    sobrou nele. Um teste novo abre o Chrome com um `TMPDIR` comprido e confere que fechar não deixa nada para trás.

### A pirâmide (1)

- **Não consegui reproduzir.** O teste passa aqui com o ffmpeg 6.1 e com o 4.2.2, também com um processador só (a
  pirâmide codifica 1080x1080 e o teste tem prazo de 120 s).
- **Os candidatos:**
  - **o teste de mídia** tem "pirâmide" no nome. Por isso, qualquer falha dele (até a do primeiro ffmpeg) aparece como
    "o da pirâmide";
  - **o teste do molde** esperava exatamente `molde-piramide-3.svg`, e isso dependia da ordem dos testes. Agora ele
    roda numa pasta só dele.
- **Se ainda falhar aí,** o texto do erro diz qual é.

### O `doctor` mostra o ambiente

`gemini-code doctor` ganhou o campo `ambiente` (`src/diagnosticoAmbiente.js`):

- **o UDP:** um pacote deste aparelho para ele mesmo (127.0.0.1) chega? Nada sai do aparelho;
- **a pasta temporária:** quanto há livre na pasta que ele usa de verdade;
- **o Git:** a versão.

Cada problema vem com o que fazer. Por exemplo: o UDP barrado só afeta a ferramenta `jogo`; com menos de 200 MB livres
na pasta temporária, vídeos, holograma e prints podem falhar; o Git anterior ao 2.23 não restaura as fotos automáticas.

## Modo de estudo: o Anki e as planilhas (`estudo-nucleo.js`, `estudo.js`, `estudo.html`, `estudo.css`)

- **Exportar o baralho** (um botão novo no baralho aberto) abre um diálogo com dois formatos. A página monta o arquivo
  no navegador e nada vai para o servidor.
  - **Anki (.txt)** (`paraAnki`):
    - o formato "Notas em texto simples" do Anki, com `#separator:tab`, `#html:true`, `#deck:` (o nome do baralho) e
      `#columns:`. No Anki: Arquivo › Importar, e os cartões chegam num baralho com esse nome;
    - a quebra de linha vira `<br>`, e `<`, `>`, `&` e aspas vão escapados;
    - uma pergunta que começa com `#` vai entre aspas, porque o Anki leria a linha como comentário.
  - **Planilha (.csv)** (`paraPlanilha`):
    - para o Excel, o Google Planilhas ou o LibreOffice. A 1ª coluna é a pergunta e a 2ª a resposta;
    - ";" entre as colunas, todo campo entre aspas, o fim de linha do Windows, e o BOM para o Excel ler os acentos;
    - **injeção de fórmula:** um campo que começa com `=`, `+`, `-` ou `@` ganha um `'` na frente, para a planilha
      não o ler como fórmula. Ao importar de volta, o `'` sai.
  - **Os dois** saem do validador de baralhos, nunca do estado cru. O nome do arquivo vem do baralho, só com letras sem
    acento, números e "-" (`nomeDeArquivo`), nunca um caminho.
- **Importar** (`lerArquivoDeCartoes`) agora também lê:
  - **o arquivo do Anki** (no Anki: Exportar › Notas em texto simples):
    - os cabeçalhos do Anki: o separador, o HTML, o baralho, as colunas, e as colunas de baralho, tipo de nota,
      etiquetas e guid, que ficam de fora;
    - o HTML vira texto. As entidades (`&amp;`, `&#233;`) viram o caractere, e o `[sound:...]` sai;
    - um cartão de lacuna (`{{c1::Paris}}`) vira a pergunta com `[...]` (ou a dica) e a resposta inteira, com o
      "Extra";
    - o nome do baralho vem de dentro do arquivo;
  - **uma planilha** (.csv ou .tsv): o separador vem da 1ª linha e a linha de cabeçalho sai. Aspas com quebra de linha
    dentro funcionam.
- **Os leitores passam pelo texto uma vez só,** sem expressões que voltam atrás:
  - `lerTabela` pula de aspa em aspa com `indexOf`, e `textoDoHtml` lê até 64 KB;
  - uma linha guarda no máximo 50 colunas;
  - os nomes dos cabeçalhos do Anki são consultados só na própria tabela (`hasOwnProperty`): um `#constructor:` não é
    cabeçalho.

## Medido

- **O núcleo** (`tests/estudo.test.js`, 7 testes novos):
  - as duas exportações caractere por caractere e a volta exata;
  - um arquivo do Anki de verdade, com colunas de controle, HTML, lacunas e entidades;
  - os outros separadores e os cabeçalhos estranhos;
  - a planilha e a lista, os limites e as entradas que não são texto;
  - o tempo com entradas hostis, cada uma abaixo de 2 s: 8 MB numa aspa aberta, num comentário ou num campo só,
    aspas dobradas, uma lacuna sem fechar com 100 mil `::`, e HTML com comentário, tag ou `[sound:` sem fechar.
- **A página num Chromium** (`tests/estudoNavegador.test.js`, 1 teste novo):
  - Cancelar não baixa nada; o Anki vem marcado, e o diálogo lembra a última escolha;
  - os arquivos baixados são exatamente o que o núcleo monta. O `.csv` tem o BOM nos bytes, o tipo
    `text/csv;charset=utf-8` e nenhuma célula que comece como fórmula;
  - num navegador limpo, importar o `.txt` sugere o nome que veio de dentro dele, e os cartões voltam iguais;
  - importar a planilha por cima, no mesmo baralho, não repete nada;
  - um baralho sem cartões explica em vez de baixar um arquivo vazio.
- **A auditoria das páginas** (`tests/paginasEstados.test.js`): o diálogo de exportar com a planilha marcada, no
  celular e no computador, claro e escuro. Agora são 33 estados.

## Os testes

- **Novos:**
  - 7 em `tests/estudo.test.js`;
  - 1 em `tests/estudoNavegador.test.js`;
  - 2 em `tests/navegador.test.js` (a pasta temporária do Chrome, e o Chrome de verdade com um `TMPDIR` comprido);
  - 5 em `tests/diagnosticoAmbiente.test.js`;
  - os testes de `tests/jogo.test.js` foram separados entre os que precisam de UDP de verdade e os que não precisam,
    mais o do UDP barrado simulado;
  - mais o estado novo na auditoria das páginas.
- **As suítes, no Node 22:**
  - **a suíte inteira** (`npm test`, com o executor novo): 2129 testes. Passaram 2128 e 1 foi pulado (o da pasta sem
    permissão, que só vale fora do root). Nenhum falhou. Aqui o UDP funciona, então os 4 testes de UDP de verdade
    rodaram;
  - **os testes de navegador e a auditoria das páginas, juntos:** 72 de 72. São a auditoria (estados, teclado e
    página), o estudo no navegador, o site fora do ar, o núcleo do estudo e o site;
  - **a segurança:**
    - o `test:security`: 218 de 218, com a sandbox de verdade (o bubblewrap);
    - o `security:scan` e o `security:audit`: 0 achados;
    - o `npm audit`: 0 vulnerabilidades;
    - o auditor defensivo: 652 avisos médios, os 648 da 0.92.0 mais 4 de baixo risco. Dois são falsos positivos (o
      `.exec` de uma expressão regular, no núcleo do estudo e no diagnóstico). Os outros dois rodam o Node com
      argumentos fixos: o executor de testes e o teste que roda o `doctor`;
    - o Gitleaks no que foi para o commit: nada;
    - a varredura de nomes repetidos: 0;
    - o `codigoLimpo` e o ESLint (o repositório inteiro, sem aviso) passam. O ESLint achou um BOM escrito direto no
      código; agora ele está como escape (`\ufeff`).

## Limites

- **A pirâmide** não foi reproduzida aqui (veja acima).
- **O Anki de verdade não foi aberto aqui:** o formato segue o "Notas em texto simples" que o Anki exporta e importa,
  e os testes conferem o texto e a volta. Uma planilha também não foi aberta no Excel; o arquivo segue o que o Excel
  lê (BOM, ";" e aspas).
- **O que vai para o Anki e para a planilha é só a pergunta e a resposta.** A agenda das revisões fica no navegador;
  para uma cópia com tudo, use o "Exportar" da lista de baralhos.
- **As imagens e os sons de um baralho do Anki não vêm:** só o texto.
- **O Safari e o celular de verdade não foram testados:** o celular foi emulado no Chromium daqui (390 px e 320 px,
  toque).

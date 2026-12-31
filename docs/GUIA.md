# Guia: cada função principal, com um exemplo que funciona

Cada parte diz para que serve, onde fica no site e um exemplo no terminal. Os exemplos marcados com `bash teste` rodam
de verdade na suíte (`tests/guia.test.js`): se um deles parar de funcionar, o teste avisa.

- **No site:** abra o menu (☰) e toque em **Funções**. "Todas as funções" mostra tudo, com busca.
- **No terminal:** `gemini-code help` mostra todos os comandos, e `gemini-code COMANDO --help` explica um.
- **🔑** quer dizer que precisa da chave do Gemini (grátis em <https://aistudio.google.com/apikey>).

| Quero... | Parte |
| --- | --- |
| Conversar, programar, mexer em arquivos | [Chat](#chat-) |
| Perguntar sobre um PDF, um Word ou uma planilha | [Documento](#documento-) |
| Saber de algo de hoje, com as fontes | [Pesquisar na internet](#pesquisar-na-internet) |
| Estudar para a prova | [Estudo](#estudo) |
| Ensinar uma coisa para a IA lembrar | [Aprende com você](#aprende-com-você) |
| Um ajudante só para um assunto | [Aliados](#aliados) |
| Criar um site ou um app | [Criar site e app](#criar-site-e-app) |
| Mexer numa foto ou num vídeo | [Foto](#foto) e [Vídeo](#vídeo) |
| Fazer uma música ou um som | [Música e sons](#música-e-sons) |
| Falar em vez de escrever | [Voz](#voz) |
| Mostrar algo pela câmera e conversar sobre isso | [Voz ao vivo](#voz-ao-vivo-) |
| Mandar uma resposta para o WhatsApp, ou perguntar sobre algo que recebi | [Compartilhar](#compartilhar) |
| Conferir se um arquivo é perigoso | [Antivírus](#antivírus) |
| Guardar chaves e arquivos com segredo | [Segredos e criptografia](#segredos-e-criptografia) |
| Que algo rode sozinho todo dia | [Automações](#automações) |

## Chat 🔑

Conversa, explica, escreve e roda código, lê e muda arquivos. Pergunta antes do que não dá para desfazer.

- **No site:** é a página que abre. Clipe = câmera, fotos e vídeos, documento ou áudio. ☰ = as suas conversas.
- **Atalhos:** *Até terminar* trabalha sem parar para perguntar "continuo?"; *Ultra* pensa mais antes de responder.
- **Tema claro, escuro ou automático:** ☰ › **Ajustes**. Vale em todas as páginas.

```bash
gemini-code chat
gemini-code run "explique este erro: TypeError: x is not a function"
```

## Documento 🔑

Pergunte sobre um PDF, um Word, uma planilha, slides, um livro ou um texto: "qual é a multa deste contrato?". Do comprido, ela procura a parte certa. Num PDF escaneado, o
Gemini vê as páginas.

- **No site:** clipe › **Documento**, ou arraste para a página. Se o PDF tiver senha, ela é pedida ali e só serve para abrir.
- **Num aliado:** ponha os documentos na base dele, e ele responde com o que está neles.

```bash
gemini-code run "resuma o contrato.pdf e liste os prazos"
```

Mais: [Documentos na conversa](DOCUMENTOS.md).

## Pesquisar na internet

Preço, notícia, tempo, a hora em outra cidade, a versão de um programa: a IA procura na hora e mostra as fontes embaixo da resposta.

- **No site:** pergunte no chat, ou Funções → **Pesquisar na internet**.
- **Desligar ou usar só as fontes abertas:** `gemini-code config set-pesquisa off` ou `abertas`. De onde vem cada resposta e o que sai
  do aparelho: [PESQUISA.md](PESQUISA.md).

```bash
gemini-code run "quanto está o dólar?"
```

## Outras IAs 🔑

Claude, GPT, DeepSeek, Grok e mais, cada uma com a sua própria chave. A lista mostra quais já têm chave.

- **No site:** a caixa **IA**, no topo do chat.

```bash teste
gemini-code ia
```

## Estudo

Cartões que voltam no dia certo, quiz, foco, um tutor do 6º ao 9º ano e o plano até a prova.

- **No site:** Funções → **Estudo**. No chat, o botão do chapéu liga o tutor.

```bash teste
gemini-code estudo plano --prova 10/02 --assuntos "Frações, Porcentagem" --minutos 40
gemini-code estudo topicos 7 matematica
```

## Aprende com você

Você ensina uma vez e ela usa nas próximas conversas. Tudo fica à vista, para corrigir ou apagar.

- **No site:** Funções → **O que eu aprendi**.

```bash teste
gemini-code aprender que a loja fecha às segundas
gemini-code aprender
```

## Aliados

Ajudantes com nome, instruções, memória e arquivos só deles. No chat, chame por `@nome`.

- **No site:** Funções → **Aliados**. Há 12 prontos, e a IA monta um novo a partir de uma frase.

```bash teste
gemini-code aliados criar cozinheiro --instrucoes "Dê receitas simples, com o que tem em casa"
gemini-code aliados listar
```

## Criar site e app

Uma pasta pronta para abrir e mudar. O app instala no celular e funciona sem internet.

- **No site:** Funções → **Oficina** (com a IA, 🔑), e baixe o resultado.

```bash teste
gemini-code criar site padaria --titulo "Padaria do Bairro"
gemini-code criar app gastos --titulo "Meus gastos"
```

Para ver: `gemini-code criar servir padaria --abrir`.

## Foto

Melhora, recorta no tamanho das redes, põe texto e faz holograma de pirâmide, sem IA e sem gastar crédito. Mudar o que
está na foto (trocar o fundo, tirar um objeto) é com a IA 🔑, e ela pergunta antes.

- **No site:** clipe › **Câmera** tira a foto na hora (com o botão **Virar**); **Fotos e vídeos** manda uma pronta. Depois peça: "deixe esta foto no formato dos stories".

```bash teste foto
gemini-code imagem ajustar foto.jpg --formato stories --melhorar --texto "Promoção"
gemini-code holograma foto.jpg --saida holograma.png
```

## Vídeo

Corta, junta, põe texto, música e legenda.

- **No site:** Funções → **Editar vídeo**, ou mande o vídeo pelo clipe.

```bash
gemini-code media local-edit entrada.mp4 saida.mp4 --start 2 --duration 10
```

## Música e sons

Compõe e faz efeitos sonoros no aparelho, sem IA e sem crédito. O estúdio abre a música para mudar as notas.

- **No site:** Funções → **Música**.

```bash teste
gemini-code musica compor --estilo lofi --compassos 8 --nome tarde
gemini-code media sound "chuva com trovão" sons
```

## Voz

- **Modo voz:** você fala e ela responde falando. No site, o botão **Modo voz**, no topo do chat.
- **Minha voz:** uma cópia da sua própria voz (precisa de um plano pago da ElevenLabs).

```bash
gemini-code voice testar
gemini-code live
```

## Voz ao vivo 🔑

Como numa ligação: você fala, ela responde na hora, e dá para falar por cima. Com a **câmera** ligada, ela vê o que você mostra; no computador, a **tela** também.

- **No site:** ☰ → **Voz ao vivo**.
- **Virar a câmera** (a da frente ou a de trás): o botão **Virar**, dois toques na imagem, ou diga "vira a câmera". Ela lembra o lado em que você deixou.
- **O resto:** silenciar o microfone, escolher a voz, escrever em vez de falar, gravar. No fim, dá para copiar o que foi dito ou continuar no chat.

## Compartilhar

- **Mandar:** embaixo de cada resposta, imagem ou áudio, **Compartilhar** abre a folha do seu aparelho (WhatsApp, e-mail...). A conversa inteira vai pelo menu dela.
- **Receber:** com o Gemini Code instalado, em qualquer app toque em **Compartilhar › Gemini Code**. O texto, a foto, o áudio, o vídeo ou o documento entra na caixa de
  mensagem, com ideias do que pedir ("Resumir", "É golpe?"). Nada vai para a IA até você mandar.
- **No terminal do celular:** com o plugin **Telefone** ligado (ou o aliado secretaria), peça "compartilha o relatório.pdf".

## Conselho 🔑

Cinco conselheiros dizem se a sua ideia é boa de verdade, com nota, o que mudar e o teste mais barato para fazer antes.

- **No site:** o botão com as pessoas, na caixa de mensagem.

```bash
gemini-code conselho "Vender marmitas para as academias do bairro" --objetivo negocio
```

## Xadrez

Joga em 8 níveis, comenta os lances e tem lições e problemas.

- **No site:** Funções → **Xadrez**.

```bash teste
gemini-code xadrez analisar --lances "1.e4 e5 2.Cf3"
```

## Treino

O treino do dia (academia ou futebol), o cronômetro e a carga da semana.

- **No site:** Funções → **Treino**.

```bash teste
gemini-code treino academia --objetivo hipertrofia --nivel iniciante
gemini-code treino registrar --minutos 60 --pse 7
```

## Bíblia

Ler, ouvir, planos de leitura e busca. Primeiro ela baixa a Bíblia Livre, uma tradução de licença aberta.

- **No site:** Funções → **Bíblia**.

```bash
gemini-code biblia baixar
gemini-code biblia "João 3:16"
```

## Antivírus

Procura vírus e disfarces num arquivo ou numa pasta. Só um código do arquivo (o SHA-256) sai do aparelho, nunca o
arquivo. Nenhum antivírus pega tudo: na dúvida, não abra.

- **No site:** Funções → **Aparelho**.

```bash teste
gemini-code antivirus nota.txt
```

## Segredos e criptografia

O cofre guarda as chaves dos seus projetos cifradas, e a IA usa sem ver o valor. A criptografia tranca um arquivo ou uma
pasta com senha: sem a senha, não há como recuperar.

- **No site:** Funções → **Chaves**.

```bash teste
gemini-code segredos
gemini-code criptografia status
```

Para guardar uma: `gemini-code segredos guardar MONGODB_URI` (o valor não aparece na tela).

## Automações

"Todo dia às 7h, me avise se vai chover." Monta em caixinhas ligadas, ou começa por um modelo.

- **No site:** Funções → **Automações**.

```bash teste
gemini-code automacao modelos
gemini-code automacao criar agua --minutos 60
gemini-code automacao listar
```

Para rodar sozinho no Termux, deixe ligado: `gemini-code routines service`.

## O computador

Volume, janelas, programas, print, mouse e teclado do seu próprio computador (Windows, Mac e Linux). Sem nada, o comando
diz o que funciona aí e o que falta instalar.

```bash teste
gemini-code computador
```

## Voltar atrás

Antes de um pedido grande, guarde a pasta como ela está.

```bash teste
gemini-code checkpoints create --label "antes de mudar"
gemini-code checkpoints list
```

No chat, `/rewind` desfaz o que o agente gravou no último turno.

## Quando algo dá errado

```bash teste
gemini-code doctor
```

- **"o Google recusou a chave":** ela foi copiada pela metade ou apagada. Guarde de novo: `gemini-code config set-key SUA_CHAVE`.
- **"a cota ... acabou":** o plano grátis tem limite por minuto e por dia. Espere o tempo que a mensagem diz.
- **"sem conexão com o Google":** confira o Wi-Fi ou os dados e mande de novo.
- **A versão nova não abriu:** o `gemini-code atualizar` volta sozinho para a de antes e diz o motivo.
- **Quero tirar do aparelho:** `gemini-code desinstalar` mostra o que sai (o programa, os ícones, o ligar junto) e o que fica, e pergunta
  antes. As conversas, as chaves e os ajustes ficam; `gemini-code desinstalar --tudo` apaga também, depois de você escrever a confirmação.
- **Não sei o que é:** `gemini-code testar` confere a internet, a chave, os modelos e o aparelho.

Mais detalhes de cada função: [a lista completa, versão por versão](HISTORICO.md) e os textos desta pasta
([Estudo](ESTUDO.md), [Aprender](APRENDER.md), [Aliados e site](MODO_SITE.md), [Versão web](WEB.md), [Música](MUSICA.md),
[Conselho](CONSELHO.md), [Antivírus](ANTIVIRUS.md), [Segredos](SEGREDOS.md), [Automações](AUTOMACOES.md),
[Computador](CONTROLE.md)).

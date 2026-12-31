## 0.116.0 — mande documentos no chat e tire fotos sem sair dele

**Documentos** (guia: `docs/DOCUMENTOS.md`)

- **Mande um PDF, um Word, uma planilha, slides, um livro ou um texto** e pergunte: "qual é a multa deste contrato?". Pelo clipe, arrastando ou pelo Compartilhar de outro app.
- **Em todo lugar:** no site do aparelho, na versão web, no app do Android, no terminal (`gemini-code run "resuma o contrato.pdf"`) e na base dos aliados.
- **Com dois ou mais,** toque em **Comparar**: o que é igual, o que muda e onde um desmente o outro.
- **Num documento comprido,** ela recebe o começo, o mapa e as partes que têm a ver com a pergunta, e procura o resto sozinha.
- **PDF escaneado:** o Gemini vê as páginas. Com outra IA escolhida na versão web, o Gemini responde por esse documento, e a página avisa.
- **PDF com senha:** a página pede a senha, usa só para abrir e não guarda. A IA nunca vê a senha.
- **Na versão web, quem lê é o navegador:** o arquivo não passa por servidor nenhum, e fica cifrado aí.
- **Uma chave de API escrita no documento** sai do texto antes de ir para a IA.

**A câmera no chat**

- **Clipe › Câmera** tira a foto sem sair da conversa, com **Virar** (frente e trás), **Luz** e **Usar e tirar mais**, para mandar várias.
- **Ela só liga com o seu toque,** mostra "Câmera ligada" e desliga quando você usa a foto, fecha ou sai da página.
- **O clipe agora pergunta o que mandar:** câmera, fotos e vídeos, documento ou áudio. No app, com Android 13 ou mais novo, as fotos abrem na galeria do próprio Android.

**O site abre já na versão nova**

- **Depois de uma atualização,** o site ainda mostrava a tela antiga até você abrir outra vez. Agora ele confere ao abrir e troca sozinho, em poucos segundos. Se você já está usando a
  página, ele não mexe em nada: só oferece o botão **Atualizar**.
- **Vale da próxima atualização em diante.** Nesta, toque em **Atualizar** quando a faixa aparecer.

**Também mudou**

- **Na Voz ao vivo, a IA vê a câmera a cada segundo,** também num celular lento. Num Android emulado, chegavam umas 5 imagens em 30 segundos; agora chegam 28.
- **O que você toca esmaece de leve,** em todas as páginas, no lugar do retângulo azul do celular.

**Consertos**

- **Um vídeo da galeria, no app do Android,** não ia para a IA: o Android mexia na data do arquivo, e a página recusava a leitura. O app agora faz uma cópia antes.
- **Um vídeo com um pedaço estragado** segurava a mensagem por minutos. Agora ele vai com as imagens que abriram.
- **Um arquivo que mudou ou saiu do lugar** depois que você o escolheu tem um aviso claro.
- **"Crie uma imagem",** no site do aparelho, às vezes não ligava a ferramenta de imagem. Com "imagens" funcionava, com "imagem" não.
- **Uma foto mandada junto com uma chave colada,** ou numa resposta que deu erro, não voltava quando você reabria a conversa.
- **Um toque em "Funções"** bem quando o menu se abria sozinho acabava fechando o que você queria abrir.
- **A sua mensagem** não estica mais quando vai com um cartão grande embaixo.
- **O navegador do agente** não segura mais o programa quando um ajudante do Chrome demora a sair, nem quando ele é fechado com a página ainda abrindo.
- **O vídeo no chat da versão web:** o navegador às vezes diz que chegou ao tempo pedido antes de a imagem dele estar pronta (8 vezes em 868, com o computador ocupado), e a IA recebia a imagem anterior: numa gravação sem duração, o primeiro quadro era o do fim. Agora cada quadro só é copiado depois do aviso dele. O mesmo no começo do trecho que o editor grava.
- **No Mac, "Papel de parede trocado"** só aparece depois que o Mac trocou mesmo.

**Segurança**

- **Modo cowork:** saíram quatro avisos novos da biblioteca de conexão (`ws`), todos de travar ou derrubar o servidor. Ele agora só abre com a 8.23.4, que corrige os quatro. O `gemini-code atualizar`
  já traz a versão certa.

## 0.115.0 — vire a câmera, compartilhe com qualquer app e escolha o tema

**Vire a câmera, da frente para a de trás**

- **Na Voz ao vivo,** toque em **Virar**, dê dois toques na imagem ou diga "vira a câmera". Antes, ela só abria a de trás. Ela lembra o lado em que você deixou.
- **No avatar (VTuber),** o botão "Virar a câmera". No computador, ele e o da Voz ao vivo passam para a próxima webcam.
- **Na câmera do app do Android,** dois toques na imagem também viram, e o botão ganhou o desenho de uma câmera. Com câmeras USB, passa por cada uma.

**A Voz ao vivo ficou uma ligação de verdade** (guia: `docs/WEB.md`)

- **A tela diz de quem é a vez,** o que já foi dito e há quanto tempo vocês conversam.
- **Silencie, escreva em vez de falar, fale por cima e escolha a voz.**
- **A conversa não cai** quando o Google troca de conexão: ela segue do mesmo ponto.
- **No fim,** copie o que foi dito ou continue no chat.
- **Também no site do celular e do computador,** não só na versão web.

**Compartilhar**

- **Mande uma resposta, uma imagem, um áudio ou a conversa inteira** para o WhatsApp ou outro app, com um toque.
- **Receba de qualquer app:** no WhatsApp, na galeria ou no navegador, toque em Compartilhar › Gemini Code. O texto ou a foto entra na caixa de mensagem, com ideias do
  que pedir ("Resumir", "É golpe?"). Nada vai para a IA até você mandar.
- **No Termux,** a ferramenta do telefone abre a folha de compartilhar com a foto, o vídeo ou o documento.

**O visual**

- **Tema claro, escuro ou automático,** em ☰ › Ajustes. Vale em todas as páginas e nas telas do app.
- **Código com cores,** no chat e no terminal.
- **O menu do chat** mostra mais conversas, e os ajustes têm o lugar deles.
- **As ferramentas aparecem pelo nome comum** ("Pesquisar na internet"), com um desenho. **"Permitir sempre"** virou um botão.
- **As fontes** da resposta são etiquetas numeradas, e os botões da foto têm desenho. Um toque na foto abre a tela cheia.
- **Um texto comprido** usa a largura toda da caixa de mensagem.

**O app do Android**

- **A câmera foi refeita:** foto, vídeo (com som, se você quiser) e um alerta que toca quando algo se mexe. Tudo vai para a galeria, e "Perguntar à IA" leva a foto para o chat.
- **O botão "Abrir" do Android** cai no chat. Antes, abria a câmera.

**Também mudou**

- **`gemini-code desinstalar`** tira o programa e os ícones, mostra antes o que sai e o que fica, e não toca no que é seu.
- **O controle do celular e da TV pelo adb** escreve com acento, abre a tela certa do app, sabe qual está aberto, lê páginas, grava a tela e troca o tema.
- **A busca na internet** tenta de novo quando uma fonte falha ou demora.
- **Uma mensagem com foto** vai direto para a IA. Antes, um pedido como "escreva o texto desta foto" gastava um pedido a mais, que nem via a foto.
- **O agente de agora contra o da 0.110.0,** nas mesmas 24 tarefas, três vezes cada, com um modelo aberto pequeno: de 44 para 48 acertos em 72. Pode ser sorte, e ele
  estourou mais vezes o limite de tempo: `docs/EVALS.md`.

**Consertos**

- **O que você estava escrevendo volta** também quando o gemini-code está desligado.
- **Com o teclado aberto** num celular pequeno, um texto comprido empurrava a página para fora da tela.
- **As listas de uma resposta** não trocam mais a bolinha por um círculo vazado, e o primeiro título não fica longe do alto.
- **Treino, Música, Estudo e Chaves** cortavam o texto de alguns campos no celular.
- **Os ícones do app** seguem as cores da marca, e a barra do navegador combina com a página.
- **`gemini-code app atalho remover`,** no Termux, criava os atalhos em vez de tirar.
- **Dois prints no mesmo instante** não caem mais no mesmo nome.
- **O navegador do agente** chama um campo pelo nome que você lê ao lado dele.
- **Um link do menu** abre em outra aba com Ctrl ou ⌘.

## 0.114.0 — a versão web e o app também procuram na internet, e um "Meu dia" novo

**A IA do site e do app procura na internet, com as fontes embaixo da resposta** (guia: `docs/PESQUISA.md`)

- **O que é de hoje, sem inventar:** dólar, Selic, o tempo, a hora em outra cidade, notícias, a última versão de um programa, um CEP, dúvidas
  de código. Antes, sem a pesquisa do Google na chave (a chave grátis dos modelos novos não tem), o chat da versão web respondia de cabeça.
- **Uma pergunta, um pedido:** "quanto está o dólar?" já vai para a IA com o dado junto.
- **Vale para qualquer IA** que estiver respondendo, e as fontes continuam lá quando você volta à conversa.
- **No widget do Android:** as perguntas de resposta certa chegam com o dado, direto na tela inicial.
- **Você escolhe** em Ajustes › Pesquisa na internet: ligada, só as fontes abertas ou desligada. Só o texto da busca sai do aparelho, sem
  cookie e sem passar por servidor nosso.

**O "Meu dia" ficou bonito de verdade com a agenda cheia**

- **O dia em números** no alto (agenda, tarefas, e-mails, a máxima do dia): um toque leva para cada parte.
- **O próximo compromisso em destaque,** com quanto falta.
- **O tempo de qualquer cidade,** não só das capitais: toque em "Procurar outra" e escreva o nome. Cada dia tem o seu desenho (sol, chuva, neve...).
- **Botões que parecem botões:** "avisar" e "abrir" eram palavras pequenas e difíceis de acertar. As linhas agora ficam alinhadas.
- **"Atrasada" se lê no escuro.** Antes, a letra quase sumia no fundo.
- Os botões de Aprendizado, Ajudantes e Oficina ganharam a mesma forma.

**Também mudou**

- **As automações do tempo** aceitam qualquer cidade: `gemini-code automacao criar chuva --cidade "Santa Cruz, RN"`, ou "Procurar outra" no editor.
- **"Testar tudo"** (na página Chaves e em `gemini-code testar --cidade`) usa a sua cidade, seja qual for.

**Consertos**

- **No Windows, gravar qualquer ajuste espera o antivírus soltar o arquivo.** Na 0.113.0 isso valia para as conversas e os ajustes principais; agora
  vale para tudo o que o gemini-code grava (automações, treino, Bíblia, segredos, câmeras e o resto).
- **Parar no meio de uma ferramenta,** na versão web, encerra a resposta na hora, sem tentar outra chamada.
- **Religar os lembretes no Windows** espera o serviço de antes soltar a trava dele, em vez de falhar.

## 0.113.0 — todas as páginas com a cara nova

**Cada página diz logo o que é** (o site do celular e do computador, a versão web e o app)

- **Uma capa no alto,** com o desenho da página, para que ela serve e o que acontece com os seus dados: Aliados, Aparelho, Aprendizado,
  Arquivos, Câmeras, Central, Chaves, Editor, Minha voz, Oficina, Plugins e Criar site.
- **Um desenho em cada seção,** e os passos numerados onde há passos. Os textos longos viraram um "saiba mais" que abre com um toque.
- **No computador, duas colunas:** o que você usa junto fica lado a lado, em vez de uma tira estreita no meio da tela.

**O chat**

- **As ações da resposta viraram desenhos no celular:** copiar, ouvir, reagir e o tempo cabem numa linha só. No computador, o nome continua ao lado.
- **"Corrigir" mora dentro da caixa** e só aparece quando há texto para corrigir.
- **A gaveta já abre com as funções** enquanto você tem poucas conversas. Se você fechar, ela fica fechada.

**Mais fácil de usar**

- **Solte o arquivo:** no computador, arraste um vídeo ou um áudio até o Editor, ou qualquer arquivo até Arquivos. Solto fora do lugar, nada acontece
  (antes, o navegador abria o arquivo no lugar da página).
- **Criar site começa com seis ideias prontas** (padaria, portfólio, convite, joguinho, calculadora, lista). A ideia vai para o campo e espera você:
  nada é mandado sozinho, e o que você já escreveu fica.
- **Os aliados prontos em cartões,** cada um com o seu desenho e o nome como se lê.
- **A Oficina no computador** tem as ferramentas numa coluna do lado, e as setas do teclado trocam entre elas.
- **O Editor no computador** mantém o vídeo à vista enquanto você mexe nos ajustes.

**Consertos**

- **Uma conversa podia sumir da lista no Windows** quando duas janelas gravavam no mesmo instante (ela continuava no disco). A gravação agora
  espera a vez certa, e a lista nunca mais esconde uma conversa que existe.
- **Apagar uma conversa** que o disco não deixa apagar avisa, em vez de só tirá-la da lista.
- No Windows, gravar um ajuste espera o antivírus soltar o arquivo, em vez de falhar na hora.

## 0.112.0 — um visual novo, a IA que pesquisa na internet, e um agente que confere o próprio trabalho

**O visual novo** (o site do celular e do computador, a versão web e o app)

- **A tela de começo do chat** cumprimenta pela hora e traz as funções mais usadas à mão. Sem a chave, o pedido dela fica no alto com
  um botão **Colar**, e os atalhos são só os que já funcionam sem ela.
- **Um ícone para cada função,** nas páginas Funções e Plugins.
- **A voz ao vivo** ganhou uma esfera grande, que cresce com a sua voz, e um botão só de cada vez.
- **Cores e botões iguais em todas as páginas,** no claro e no escuro. Textos longos de instrução viraram um "como fazer" que abre quando
  você quer (Meu dia, Automações).
- **Mais fácil de ler:** conferi TODAS as páginas (antes, 24 ficavam de fora) em celular, computador, claro e escuro. Consertei textos com
  pouco contraste no treino, um link pequeno demais para o dedo e um cartão sem sinal de foco no modo VTuber.

**A IA pesquisa na internet, com as fontes embaixo da resposta** (terminal, celular e computador; guia: `docs/PESQUISA.md`)

- **O que é de hoje:** dólar e outras moedas, Selic e inflação, bitcoin, o tempo e a hora em qualquer cidade, a última versão de um programa,
  um CEP, notícias, e dúvidas de código no Stack Overflow. São fontes abertas, sem chave e sem custo.
- **Cidades do jeito que você fala:** Nova York, Rio, BH, Floripa, SP, Japão. A hora das mais conhecidas sai do relógio do aparelho, sem internet.
- **O resto vai ao Google** quando a sua chave do Gemini tem a pesquisa; sem ela, à Wikipédia, ao IBGE e à Agência Brasil.
- **Uma pergunta, um pedido:** "quanto está o dólar?" é reconhecida no aparelho, e o dado vai junto da mensagem. A IA responde de
  primeira, em vez de gastar um pedido só para pedir a busca.
- **Só o texto da busca sai do aparelho,** para endereços fixos; uma chave ou senha no meio impede o envio. Uma IA local pergunta antes.
  `config set-pesquisa abertas` não usa a sua chave; `off` desliga.

**A versão web abre pronta**

- **Na primeira visita a página já vem desenhada,** e nada muda de lugar quando o resto chega. Numa medida com um celular simulado, o chat
  foi de 4,3 para 1,0 segundo até aparecer inteiro, e o "Meu dia" parou de pular (`docs/EVALS.md`).
- **Um quinto mais leve:** os arquivos vão sem os comentários, e o que só serve depois de um toque carrega depois.
- **Se um arquivo não chega,** a página se abre de novo sozinha, uma vez; se ainda faltar, uma faixa avisa. Antes, os botões não respondiam.
- **A IA do site sabe que dia é hoje.**

**O agente trabalha melhor**

- **Roda os testes do projeto antes de dizer "pronto".** Passou: a resposta diz o que foi conferido, sem gastar outro pedido. Falhou: ele
  vê a saída e corrige.
- **Confere o que mudou quando você limita.** Com "não mexa em mais nada", ele revê todas as linhas que mudou e desfaz o que você não pediu.
- **Conhece mais tipos de projeto:** Rust, Go, Java e Kotlin, PHP, Ruby, .NET, Deno, Dart, Swift, Elixir e `make test`, além de Node e
  Python. O Rust e o Go instalados na sua pasta agora funcionam também dentro da sandbox.
- **Lê arquivo grande sem se perder:** recebe o começo, o mapa das funções com as linhas e o aviso do que falta.
  Antes, um arquivo grande chegava cortado sem dizer, e podia ser regravado sem o fim.
- **Acha a falha no meio de uma saída longa:** as linhas de erro ficam; o que sai é o resto, e ele é avisado.
- **Confere cada regra do pedido** quando o projeto não tem testes: um caso diferente do exemplo para cada uma, num comando só.
- **Roda os testes certos de dentro de uma subpasta,** e abrir uma pasta como se fosse um arquivo mostra o que há nela.
- **Sabe a data de hoje, a pasta de trabalho e o mapa do projeto** desde o começo da conversa.
- **As cópias de segurança aparecem também por um atalho:** numa pasta como o `~/storage` do Termux, ou com o nome curto do Windows
  (`GEMINI~1`), `gemini-code backups ARQUIVO` não achava o que a IA tinha guardado antes de editar.

**Mais leve:** um pedido de código saía com umas 36 mil letras de texto fixo; agora são umas 21 mil. As ferramentas grandes e raras só vão
quando o assunto pede, ou quando a IA precisa delas. `gemini-code config set-pedido completo` volta ao jeito de antes.

**Medir de verdade:** `evals/comparar.js` compara duas versões do gemini-code com o mesmo modelo aberto e na mesma máquina, sem chave nem
cota. Com um modelo pequeno, a nota **não subiu**: 14 a 12 para a versão antiga na primeira rodada, empate de 8 a 8 na segunda. O que melhorou
foi o peso, perto de 30% menos texto por pedido. Tudo em `docs/EVALS.md`, com o que cada uma errou. São 24 tarefas agora, oito delas
reservadas: nunca servem para ajustar o agente.

## 0.111.0 — a Central que funciona, tudo ligando junto com o computador, e os testes verdes de novo

**A Central (`/central`) agora faz o que diz**

- **O Google não cai mais a cada hora:** pela Central, a agenda de hoje e de amanhã, as tarefas e quantos e-mails não lidos ficam
  ligados até você desconectar. Só leitura.
- **Os botões que não ligavam nada saíram.** Uma ideia de automação vai, com um toque em **Montar**, para a página Automações,
  onde a IA desenha os passos e ela roda de verdade.
- **Os seus dados no servidor:** somem sozinhos com 40 dias sem uso, e um botão apaga tudo na hora, também o acesso no Google.
- **O fuso certo:** "hoje" era o dia de Londres; agora é o do seu aparelho.
- **Sem servidor configurado,** a página diz os nomes que faltam na Vercel e onde fazer cada coisa sem ele. Guia:
  `docs/WEB-BACKEND.md`.

**Lembretes e automações ligando junto com o computador** (Windows, Mac e Linux; no celular já ligavam, pelo Termux:Boot)

- Um toque em **Ligar junto com o computador** (nas páginas Automações e Meu dia), ou `gemini-code routines boot`. Não pede senha, e
  `routines boot remover` tira.
- `gemini-code routines ligar` põe o serviço em segundo plano, sem prender o terminal; `routines reiniciar` troca para a versão nova
  depois de atualizar.
- **O ícone do computador** tenta o navegador seguinte quando o primeiro abre mas não chega à página; antes, podia não aparecer nada.

**Instalar e atualizar sem medo**

- **`gemini-code atualizar` confere a versão nova antes de ficar com ela:** se ela não abrir no seu aparelho, volta sozinho
  para a de antes. Se ela precisar de um Node mais novo, avisa e não muda nada. Se as dependências mudaram, instala.
- **O README** diz em uma tela o que é, como instalar e como fica. `docs/GUIA.md` tem um exemplo de cada função principal, e os
  marcados rodam de verdade na suíte. O texto antigo está inteiro em `docs/HISTORICO.md`.

**Consertos**

- **O texto pela metade não some mais** se você trocar de app enquanto a página abre: ela gravava a caixa ainda vazia por cima
  do que você tinha escrito.
- **Com as animações do aparelho desligadas,** cada mudança na tela vale na hora.
- **O topo do chat numa janela média** (1200 px, com os aliados) cortava o nome das escolhas; agora cada uma aparece inteira.
- **Comando em segundo plano com segredos:** a última linha da saída podia faltar logo depois de ele terminar.
- **No Mac,** fechar uma janela que já tinha fechado dizia que faltava permissão; agora diz que ela já não está aberta.
- **Marcar a prova sem o ano:** em dezembro, `--prova 10/02` agora é o fevereiro que vem; antes dizia que já tinha passado.
- **Voz ao vivo:** a confirmação do plano grátis vem antes do botão de começar, e uma chave sem o modelo mais novo usa o 3.8, que a
  tabela do Google também põe no plano grátis.

## 0.110.0 — todas as funções já criadas, agora também no site

**O que só existia no celular, em branches paradas ou no terminal, agora abre no site** (a página **Todas as funções** lista
79 na versão web; eram 53)

- **Aliados** (menu do chat): uma IA com um papel só dela, com as instruções, a memória e os arquivos que você der. Vêm 12
  prontos (professor, treinador, secretária, xadrez...), a IA cria outros pela sua descrição, e `@nome` no chat chama um deles.
- **Oficina** (menu do chat), 11 ferramentas que não gastam IA e não mandam os seus arquivos para lugar nenhum: É golpe?, senha
  forte (e se já vazou), cofre de arquivos com senha (o mesmo formato do celular), ajustar foto, vídeo com fotos, holograma,
  prancheta de futebol, agenda, telefone (WhatsApp, SMS, e-mail e ligação: quem envia é você), projeto pronto em ZIP e
  dúvidas de código sem internet.
- **No chat, mais 8 ferramentas:** o treinador de futebol, a academia, o estúdio de música (compor, efeitos e o instrumental da
  Lyria), o vídeo com IA (Gemini Omni), o telefone, o verificador de golpe, a apresentação de slides e o documento para
  imprimir. O vídeo e o instrumental são pagos pela sua chave: o preço aparece antes, a cada pedido, e só vai com o seu sim.
- **Minha voz:** a cópia da sua própria voz (ElevenLabs, com a sua chave), com a frase sorteada lida na hora. Sem a frase e o
  código certos, nada é enviado.
- **Estudo Gamer e Missão Saber:** os dois apps de estudo em forma de jogo, em `/estudo-gamer` e `/missao-saber`. O tutor deles,
  que só funcionava dentro do claude.ai, agora usa a sua chave do Gemini.
- **O botão Rápido** (a IA pensa menos antes de escrever) e **criar APK pelo chat**, que tinham ficado para trás, voltaram.
- **Modo ciência** no chat (era só o `gemini-code ciencia`): os números, uma comparação do dia a dia e se dá para evitar.
- **Acentos quebrados** ("OlÃ¡") aparecem certos na conversa; dentro de um código, ficam como vieram.
- **O que continua só no aparelho,** porque um site não alcança: comandos e arquivos, TV e adb, câmeras da casa, antivírus, os
  conectores MCP e o que roda com tudo fechado. Com a página Aparelho ligada, a IA do site chega neles com o seu "s".
- **O que não voltou, por segurança:** o laboratório de ataque simulado (tirado na revisão de segurança) e copiar a voz de outra
  pessoa.

**Um visual só, em azul, no celular, no computador e na web** (`src/site/publico/sistema.css`)

- **As 27 páginas usam a mesma letra, os mesmos botões, campos, cartões e abas.** Antes, cada uma trazia as suas cores: a
  música e as automações eram roxas, o treino e o estudo verdes, a Bíblia marrom. Verde, amarelo e vermelho agora só dizem
  algo (deu certo, atenção, erro).
- **No chat:** as escolhas do topo têm o nome em cima e o valor embaixo; no computador, o topo virou uma linha só; no
  celular de 320 px, "Gemini Code" e "Na medida" aparecem inteiros. No menu, o nome de cada função aparece inteiro.
- **Toque e leitura:** botões de 44 px no dedo, texto de 16 px, contraste conferido no claro e no escuro, o mesmo contorno
  de foco em tudo. O "Meu dia" e o xadrez passavam da borda em 320 px; o design mostrava "M." no lugar do nome.
- **A escrita, sem código cru:** `\frac{1}{2}` e `\boxed{42}` sem os cifrões viram conta; a conta armada ganhou o risco;
  `<details>` e `<div align>` somem e fica o que está dentro; `H~2~O`, `x^2^` e `==marcado==` saem desenhados.
- **Os apps de estudo** não esperam mais por fontes de outro site para abrir.

**Consertos**

- **Avisar ao terminar** (menu do chat, começa desligado): com o chat em outra aba ou o celular em outro app, uma notificação
  diz que a resposta está pronta, sem mostrar a conversa. O título da aba diz sempre. No Chrome do Android, nenhuma
  notificação do site aparecia (nem a dos lembretes): lá ela só sai pelo service worker, e agora sai.
- **No terminal,** uma resposta de 10 segundos ou mais toca o sino quando termina (no Termux, o celular vibra):
  `avisarAoTerminar` na config muda os segundos; 0 desliga.
- **A trava dos arquivos protegidos ficou 3 vezes mais rápida** (1,46 ms → 0,49 ms por arquivo, medido no mesmo computador),
  com o mesmo resultado. Era ela que fazia a engenharia reversa estourar o tempo com a máquina ocupada.
- **`<br>` no título de uma tabela** quebra a linha, também quando a IA manda a marca já escapada (`&lt;br&gt;`).

**Instalar com um comando**

- **Uma linha instala tudo:** `instalar.sh` no Termux, no Linux e no Mac; `instalar.ps1` no Windows. Se faltar o Node 22 ou
  o Git, ele diz e pergunta antes. No Linux e no Mac, o Node vem do nodejs.org, conferido pelo SHA-256, numa pasta só dele.
- **Cada erro diz o que houve e o que fazer.** Rodar de novo atualiza e não apaga nada seu; um download cortado no meio não
  instala pela metade.
- **Testado em máquinas limpas do GitHub** (Windows, Mac e Linux) a cada mudança: `.github/workflows/instalar.yml`.

**Voz ao vivo 1.0**

- **Só com modelos que o Google põe no plano grátis,** e você confirma antes de cada conversa que o projeto da chave não tem
  cobrança. O modelo usado e o tempo até a primeira resposta aparecem na tela.
- **Gravar a câmera ou a tela com o microfone,** só com o toque no botão e com o aviso à vista; o vídeo fica no aparelho.

**A IA aprende sozinha com você** (guia: `docs/APRENDER.md`)

- **Ela anota sem você pedir:** o que você ensina, do que você gosta, o que você corrigiu, o comando que falhou e o que
  funcionou, e os passos de um trabalho que deu certo. Na próxima conversa, a anotação que tem a ver vai junto com o pedido.
  Embaixo da resposta aparece "💡 Aprendi: …", com **Desfazer** e **Ver tudo**.
- **O que não soube, ela estuda:** lê a Wikipédia, anota e responde a uma prova duas vezes, sem e com as anotações. Só
  guarda se acertou mais com elas, e mostra as duas notas e a fonte. Pergunta antes; se você preferir, estuda sozinha
  quando a conversa para (até 3 assuntos por dia).
- **Ela se corrige:** a anotação que atrapalha perde ponto e para sozinha, com aviso.
- **Tudo à vista:** a página **"O que eu aprendi"** (menu do chat), `gemini-code aprender` e `/aprender` mostram, corrigem,
  desfazem, apagam, levam para outro aparelho e desligam. Na versão web e no app, fica cifrado no navegador.
- **Os limites:** só anota com a prova do que você escreveu ou do comando que deu certo; página, arquivo e e-mail não
  ensinam nada; senha e documento nunca entram; uma anotação não muda permissão nem regra de segurança. O modelo não é
  treinado de novo, e isto não é uma AGI. Quanto ela melhora com você, ninguém mediu ainda: os testes usam uma IA de mentira.

**O computador inteiro na mão da IA, com voz: Windows, Mac e Linux** (guia: `docs/CONTROLE.md`)

- **36 ações onde eram 9,** no chat e em `gemini-code computador ajuda`:
  - ver os botões e campos de uma janela pelo nome, e clicar e preencher por ele; digitar, teclas, arrastar, o print;
  - abrir, fechar, maximizar e pôr janelas lado a lado; abrir programas pelo nome; gravar a tela e o microfone;
  - volume, brilho, música, tema, papel de parede, copiar e colar, notificação, lixeira, imprimir, Wi-Fi e Bluetooth;
  - bloquear, suspender, desligar (com 1 minuto para desistir), e o que está deixando o computador lento.
- **No Windows e no Mac, quase tudo sem instalar nada.** Antes, o Mac precisava do cliclick. No celular (Termux), o que o
  Android deixa: volume, brilho, lanterna, vibrar, falar, gravar o som, copiar, notificar, papel de parede e bateria.
- **Cada pergunta diz o que vai acontecer** ("fechar a janela "Relatório – Word""). Só ler o volume, a bateria, as janelas
  ou os programas não pergunta mais; desligar, apagar, imprimir e ligar o microfone perguntam sempre. Senha nunca é lida nem
  escrita, e a janela do próprio gemini-code nunca é tocada.
- **A conversa por voz (`gemini-code live`, `voice listen`) agora funciona no computador;** era só no celular. Ele percebe
  quando você parou de falar, começa a responder na primeira frase pronta, Enter corta a fala, e escrever vale como falar.
  - A sua fala vira texto no Whisper do próprio computador, se houver, ou no Gemini, com a sua chave. A tela diz qual.
  - `voice testar` diz se a voz e o microfone funcionam; `voice vozes` e `voice usar` escolhem a voz.
  - No site do computador, o microfone funciona também nos navegadores que não entendem a fala, como o Firefox.
- **A webcam no Windows, e mais de uma no Mac** (`gemini-code camera foto`, `camera quais`). A foto agora espera a luz
  acertar: a primeira imagem de uma webcam sai escura.
- **O gemini-code inteiro no Windows e no Mac:** comandos, programas `.cmd`, "Parar" que encerra tudo o que o comando abriu,
  e os arquivos protegidos, que podiam ser alcançados com outra grafia do nome (`HOOKS.JSON`, `GEMINI~1`).
- **Testado em máquinas de verdade** do GitHub (Windows Server 2025, macOS 15, Ubuntu com X11 e com Wayland) a cada versão:
  a suíte inteira, janelas, cliques, teclado, print, gravação e a voz, comparando o som que sai com o que o microfone ouve.
  Elas não têm brilho, Wi-Fi, Bluetooth nem bateria: isso ninguém testou ainda num computador de verdade.

**Consertado**

- **O atalho "Conversas guardadas"** abria a lista vazia; agora ela já vem carregada.
- **No modo Rápido,** a versão web fazia um pedido a mais à IA antes de responder. Agora faz um só.
- **No Linux, a lista de janelas** falhava inteira quando uma janela fechava bem na hora da leitura; agora ela lê de novo.
- **No Mac, o ícone** podia abrir também o Safari enquanto o sistema conferia um Chrome recém-instalado.
- **A página Plugins** dizia "só no aparelho" para 8 funções que já rodam no site (saúde, compras, desafios, telefone, modelo 3D, áudio, olhar por dentro de um arquivo e procurar segredos). Agora o Abrir leva a cada uma.
- **Um endereço errado do site** mostrava uma página em inglês da hospedagem; agora mostra uma nossa, com o caminho de volta.
- **Botões baixos demais para o dedo** (o modo, quem responde, o tamanho da resposta, os do modo voz) ficaram mais altos no celular.
- **O modo VTuber num aparelho sem gráficos 3D (WebGL)** mostrava "Pronto" e o personagem não se mexia. Agora ele diz o que
  falta antes de pedir a câmera, e troca para o processador quando a placa de vídeo falha.
- **O print de um site com 3D saía em branco** no computador sem placa de vídeo.
- **No modo solo,** as IAs que entraram nesta versão também ficam bloqueadas, como o Gemini.
- **"Criar site": a prévia podia ficar em branco** num aparelho lento ou com a rede falhando. Agora ela abre de novo sozinha.
- **O navegador do agente podia clicar no botão errado:** o número de cada botão mudava a cada leitura da página. Agora ele é
  do botão enquanto a página for a mesma.
- **No Windows, editar dois arquivos vizinhos de uma vez** podia tomar os dois por um só.
- **Parar uma câmera IP** no Windows deixava o ffmpeg rodando, com a câmera presa.

## 0.109.0 — o design do app 0.107.0 no site, com as funções dele e as que já estavam no ar

- **O topo do chat é o do app:** o modo (Normal, Medicina, Cyber), quem responde e o tamanho da resposta numa linha só. No
  celular sai o quadradinho do logo, para o nome caber inteiro.
- **"Quem responde" é a janela do app:** os modelos de verdade das suas chaves, uma escolha para o Normal e outra para o
  Ultra. Ela entra no lugar da lista de IAs que ficava no menu ☰.
- **Ela mostra os modelos de todas as IAs, com chave ou sem:** Claude, GPT, Grok, DeepSeek, Mistral, Meta, Qwen e as
  outras, no Normal e no Ultra. No app 0.107.0 só apareciam as IAs com chave guardada.
  - Cada empresa aparece com todos os modelos dela, e a conta soma todas ("85 modelos: 2 prontos, 83 pedem a chave").
  - Um modelo sem chave vem marcado com "precisa da chave". Um toque diz de quem é a chave e onde pegar, e leva para a
    página Chaves já naquela IA; com a chave guardada, o modelo tocado passa a responder sozinho, no modo em que você tocou.
  - Com a chave do OpenRouter, os modelos das outras empresas já respondem por ela.
  - Uma fila com o nome de cada IA leva direto aos modelos dela, e a busca procura em todas.
  - Os nomes são lidos na hora do catálogo público do OpenRouter (ou do da Vercel, se ele falhar), sem chave e sem nada da
    pessoa no pedido. Com a chave, a lista é a da própria empresa.
- **O tamanho da resposta** (Curta, Na medida, Completa) fica guardado neste aparelho, e não só até fechar a aba.
- **As funções do app 0.107.0 passam a valer no site** (a lista completa está logo abaixo, em "0.107.0 do app").
- **Continua tudo o que entrou da 0.107.0 à 0.108.1 do site:** o pedido mais leve, a pesquisa recusada que não se repete, a
  voz da IA em WAV, o modelo 3D baixado só quando precisa, o Ultra que o modo não desliga e o aviso "Espere a resposta
  terminar", que não some na hora.
- **O menu "Funções" no celular:** o título fica em cima e os itens em duas colunas. No app 0.107.0 o título ocupava a
  primeira coluna e espremia a lista.
- Só com a chave de outra IA, sem a do Gemini, a ferramenta de voz não é oferecida, porque a voz é do Gemini.

## 0.108.1 — o visual de antes no chat, com tudo o que entrou depois

- **O topo do chat voltou a ser o da 0.106.0:** o logo aparece de novo no celular, e a segunda linha tem só o modo (Normal, Medicina, Cyber). A caixa da IA aparece ali só quando há mais de uma para escolher, como antes.
- **Nada saiu, só mudou de lugar:** "Quem responde" (a janela com a busca, da 0.107.2) e "Tamanho da resposta" (Resumida, Na medida, Completa, da 0.107.0) ficam no menu ☰, em **Funções**, com a escolha de agora à direita.
- **A janela "Quem responde" mostra o Gemini:** ela dizia "0 IAs disponíveis" para quem só usa o Gemini.
- **Ultra com Medicina ou Cyber:** trocar o modo não desliga mais o Ultra (como na 0.106.0, em que o botão é independente).
- **O aviso "Espere a resposta terminar" não some na hora:** com o Melhorar o pedido ligado, o "Pensando…" que vinha logo depois ainda apagava o aviso. Agora ele fica à vista por 4 segundos.
- O app instalado baixa o visual novo na hora (cache `0.108.1`).

## 0.108.0 — respostas mais rápidas e certas no site: pedido mais leve, a IA sabe o que tem, a pesquisa recusada não se repete, o chat abre mais leve e a voz da IA em WAV

- **O pedido de cada mensagem ficou mais leve:** a declaração do modelo 3D (a maior das ferramentas do site, ~4.400
  letras, metade do que ia junto) só vai quando a conversa fala dele (3D, GLB, STL, OBJ, impressão, peça, modelo,
  Blender, Godot...; numa fala da pessoa, nas últimas da conversa ou numa chamada a ele que já está lá). O contexto que
  a página põe junto (a Bíblia aberta, o estudo) não conta como assunto. As outras ferramentas (compras, desafios,
  tarefas, subagente, skills; a saúde no modo medicina) são pequenas e continuam indo sempre. São mais de 3.000 letras
  a menos em quase todo pedido.
- **A IA sabe o que tem em cada pedido:** antes o sistema do chat dizia "você tem uma ferramenta só" e "não tem
  internet nem acesso ao aparelho" mesmo com as ferramentas do site, com a pesquisa no Google ligada e com o aparelho
  ligado, e a IA podia recusar o que conseguia fazer. Agora: "a ferramenta criar_imagem" (sem o "só"); com a pesquisa,
  o sistema diz que ela está ligada e pede para dizer de quando é a informação, sem escrever links de memória (e volta
  ao de sempre quando a chave recusa a pesquisa); com o aparelho ligado, sai a frase de que não tem acesso a ele.
- **A pesquisa recusada não se repete:** na chave grátis dos modelos novos a pesquisa no Google não vem, e cada
  pergunta com "hoje", "preço" ou "notícia" gastava um pedido recusado (e mais um da cota) antes da resposta, com o
  mesmo aviso toda vez. Agora a recusa fica lembrada por um dia, cifrada no cofre do navegador; "pesquise" (ou "no
  google", "na internet") com todas as letras tenta mesmo assim, e guardar uma chave nova esquece a recusa.
- **O chat abre mais leve:** o modelo 3D (`model3d-web.js`, ~100 KB) saiu das tags do chat, do início e do modo voz:
  a página só baixa quando a IA chama o model3d (uma tag do próprio site, uma vez só, mesmo com duas chamadas juntas; se
  não baixar, a IA recebe o erro e a próxima chamada tenta de novo). O service worker continua guardando o arquivo, então
  ele abre sem internet. A declaração do model3d vem pronta no `ferramentas-web.js` (`tools/model3dDeclaracao.js`, a
  mesma do celular). O chat carrega 1.258 KB em vez de 1.348 KB (400 KB compactados em vez de 430 KB).
- **A voz da IA em WAV direto no site (a ferramenta `audio`):** antes só pelo aparelho (o espeak do celular). Agora a
  IA grava a fala com o modelo de voz do Gemini que a chave tem (o melhor primeiro: o mais novo, o completo antes do
  lite), com uma das 30 vozes prontas do Google e um estilo curto ("alegre e devagar"); nunca imita a voz de alguém. O
  WAV aparece na conversa com o player e o Baixar, guardado cifrado como os áudios da pessoa (`fala:<id>`), e sai junto
  quando a conversa é apagada. O Google devolve o WAV pronto ou o PCM cru, que ganha o cabeçalho aqui. Cota acabada
  (429) ou chave recusada voltam como erro para a IA explicar; o modelo que a chave não tem passa para o próximo. A
  ferramenta só vai no pedido quando a conversa fala de áudio, voz, narração ou WAV, e tem um atalho em "Todas as
  funções".
- **O seletor de tamanho da resposta (v0.107.0) vale também na versão web:** o chat já mandava a escolha (Resumida, Na
  medida ou Completa), mas o site da Vercel ignorava. Agora a instrução vai no pedido da web como no servidor do
  celular, com o mesmo texto, que mora no `modos-nucleo.js` (`instrucaoDoTamanho`); o design, que responde em JSON, fica
  de fora. Só a página que manda a escolha (o chat) ganha a instrução: o bichinho (que fala em frases curtas), o estudo
  e os clientes antigos ficam como estavam, e o teste dos modos, do bichinho e do estudo voltaram a passar sem mudança.
- **O aviso de esperar para trocar de IA não some mais:** o chat anunciava "Pensando…" ao enviar e de novo quando o
  servidor dizia o mesmo; esse segundo "Pensando…" podia chegar depois do aviso "Espere a resposta terminar para trocar
  de IA" e apagá-lo (o teste da caixa da IA falhava às vezes no CI por isso). Agora o mesmo estado não é anunciado duas
  vezes seguidas; o que a resposta anuncia no meio ("Usando: …", "Pronto: …") faz o próximo "Pensando…" voltar.
- Com a main da v0.107.1/0.107.2: o teste da caixa da IA espera a caixa visível com uma opção só, e o menu visual da IA
  usa o `MutationObserver` pelo `window` (o lint recusava o nome solto).

## 0.107.2 — seletores funcionais e sem rótulos

- Os três controles do topo agora mostram somente os seletores, sem as letrinhas de rótulo, com tamanho adequado para toque.
- O primeiro seletor controla Normal/Ultra (e mantém os modos Medicina e Cyber); o segundo seleciona a IA; o terceiro controla Resumida/Na medida/Completa.
- O seletor de IA permanece interativo mesmo com uma única opção disponível, para que o nome da IA continue visível e o menu abra.
- O botão Ultra antigo fica oculto na interface; sua função continua ligada ao primeiro seletor.

## 0.107.1 — manter o seletor da IA visível

- O seletor central da IA agora aparece mesmo quando só há uma opção disponível (por exemplo, Gemini), identificando corretamente quem responde. Fica desativado quando não há outra IA para escolher; quando existem várias, continua permitindo a troca.
- Ordem dos controles no chat: **Normal · IA (Gemini) · Na medida**.

## 0.107.0 — seletor de tamanho da resposta no chat

- **Resumida / Na medida / Completa:** o seletor voltou à linha de opções do chat, funciona no celular e na web, e lembra a escolha nesta aba. A opção é enviada junto de cada mensagem e o servidor aplica uma instrução de extensão ao prompt; não é apenas um controle visual. Clientes antigos e valores desconhecidos usam **Na medida**. O modo não remove avisos importantes nem etapas necessárias.
## 0.107.0 do app (no site desde a 0.109.0) — o app com o widget que responde, a escrita, a resposta mais rápida e todos os modelos para escolher

Junta o que ficou pronto na v0.105.0 (publicada em 22/12) com o que estava sendo feito em paralelo. Do que existia nos
dois lados ficou uma versão só, a melhor das duas, e nada do que já estava no ar saiu.

**O app do Android (APK) e o widget que pergunta e responde** (`app/android`, guia no `LEIA-ME.md` de lá)

- **O chat, as conversas e os modos dentro do app.** As conversas guardadas (procurar, fixar, renomear, apagar), os modos
  Normal, Medicina e Cyber, o Ultra, o conselho, o estudo, a voz, a voz ao vivo, o xadrez, a música, o treino, a Bíblia, o
  editor de vídeo e as outras páginas funcionam com a sua chave, sem o Termux. Antes o app só abria o site do Termux.
- **O widget "Gemini Code" na tela inicial:** escreva ou fale, e a resposta aparece ali mesmo; a próxima pergunta continua a
  conversa, o **+** começa outra e a **seta** abre a mesma conversa no app.
  - Sem chave, ele mostra "Colar a chave", e a pergunta que ficou esperando é respondida sozinha quando você volta.
  - Sem internet, com a chave recusada ou com a senha do app ligada, ele diz o que houve e o que fazer.
  - Uma chave ou senha escrita na pergunta não vai para a IA nem fica na tela.
- **O gemini-code do Termux continua valendo,** como opção (*Funções › App e widget*): aí o app mostra o site do Termux e o
  widget responde com as ferramentas do aparelho.
- Os ícones, os atalhos de segurar o ícone, o widget de botões e a Gemini Câmera continuam os mesmos.
- **Testado num Android 13 emulado,** com um Gemini de mentira; num celular de verdade, ainda não. O login do Google (Meu
  dia) não funciona por dentro do app, porque o Google bloqueia: a página explica onde funciona.

**Todos os modelos de resposta, para o Normal e para o Ultra** (guia: `docs/IAS.md`)

- **O botão no topo do chat diz quem responde e abre a janela "Quem responde",** no celular, no computador, na versão web e no
  app. São duas escolhas separadas, a do Normal e a do Ultra, entre todos os modelos que as suas chaves enxergam: os do
  Gemini (também o Gemma e o LearnLM) e os das outras IAs. No site do aparelho entram os que rodam nele (Ollama, llama.cpp e
  code-ia). A busca acha pelo nome, pela empresa ou por "rápido", "mais forte" e "grátis".
- **47 IAs com a sua chave, onde eram 7:** entraram a Perplexity (que pesquisa na web e mostra as fontes), Kimi, GLM, Qwen,
  MiniMax, Meta, Cohere, a brasileira Maritaca, Amazon Nova, ERNIE, Hunyuan e outras, mais os serviços que dão os modelos de
  várias empresas com uma chave só (Hugging Face, NVIDIA, GitHub Models, Together, Cerebras, Poe...). Cada uma só no endereço
  oficial dela.
- **No terminal:** `gemini-code modelos` mostra a lista com números, procura (`modelos flash`) e troca (`modelos normal` e
  `modelos ultra`). No chat do terminal, `/modelos`.
- **Qualquer modelo da lista serve.** Se ele não aceita a instrução do sistema, as ferramentas, uma foto ou um nível de
  raciocínio, o gemini-code tira só aquilo, manda de novo e avisa quando isso muda a resposta. O rascunho do pensamento
  nunca aparece no meio da resposta.
- **Na versão web, as outras IAs recebem as fotos e usam as ferramentas do site;** antes era só texto. Só com a chave de
  outra IA, sem a do Gemini, o chat também funciona.
- **O GPT usa o formato novo da OpenAI** (Responses), que os modelos mais novos pedem para usar ferramentas.
- **Nenhuma das 47 foi testada com uma chave de verdade:** os endereços foram conferidos na documentação de cada empresa, e
  os testes usam servidores falsos. `gemini-code ia testar` confere a sua chave sem gastar crédito.

**Os comandos com "/" no chat do site**

- **Agora eles funcionam na página:** `/modelos`, `/ultra`, `/nova`, `/estudo`, `/conselho`, `/melhorar`, `/ate-terminar`,
  `/aliado`, `/session`, `/imagem` e outros. Antes o texto ia para a IA como se fosse uma pergunta.
- **O que só existe no terminal** aparece marcado na lista, e um comando escrito errado sugere o mais parecido. Nos dois
  casos o texto continua na caixa e nada vai para a IA.

**A escrita**

- **O que a IA escreve aparece certo na tela.** Um núcleo só (`markdown-nucleo.js`, `formula-nucleo.js`) lê a resposta no
  site do celular, na versão web e no terminal:
  - as contas viram contas de verdade (frações, raízes, potências, sistemas, matrizes), sem baixar nada; antes apareciam
    em texto corrido;
  - lista dentro de lista, código e tabela dentro de um item, avisos, tarefas marcadas e texto riscado ou destacado;
  - enquanto a resposta chega, os sinais (`**`, `|---|`) não piscam mais na tela;
  - "Copiar resposta" leva o texto limpo para o WhatsApp e, para um documento ou e-mail, com títulos, listas e tabelas.
- **No terminal** (`gemini-code`, `run` e `ciencia`), a resposta sai desenhada enquanto chega: negrito, listas, tabelas e
  contas em texto corrido (x², √2), com a linha quebrada entre as palavras. Num arquivo ou num pipe, sai o Markdown.
- **"Corrigir a escrita"** mostra o que mudou, com "Desfazer". A correção não entra se mudar um número, um link, um código ou
  o sentido, e um texto com uma chave dentro nem sai do aparelho.
- **O fim da resposta fica sempre à vista:** com o teclado do celular aberto, os botões, o tempo e o fim de uma resposta
  comprida ficavam escondidos embaixo. Quem sobe para ler algo de antes continua não sendo puxado.
- **A caixa do chat:** cada conversa guarda o que você estava escrevendo (na versão web, cifrado), o que você escreve
  enquanto a IA responde vai em seguida, na ordem (até 5 mensagens), e uma mensagem que não chegou ao servidor volta para
  a caixa, em todas as páginas com chat.
- **Os textos do site** (78 mil palavras) passaram por uma revisão de ortografia.
- **O que você começa enquanto a página ainda carrega não some mais:** o modelo escolhido nas Automações, o desenho no
  criador de design e o capítulo pedido por último na Bíblia.

**Mais rápida**

- **A pergunta vai direto:** só um pedido de **criar** algo passa antes pelo "Melhorar o pedido" (eram dois pedidos à IA em
  cada pergunta comprida).
- **A conexão com a IA abre quando você começa a escrever.** Vai só a conexão: nem a chave, nem uma letra do texto. No celular
  e no terminal ela fica aberta entre uma mensagem e outra (antes fechava depois de 4 s).
- **A versão web fazia o navegador pedir a permissão do Google de novo a cada mensagem,** uma ida e volta a mais.
- **A voz começa na primeira frase pronta,** sem esperar a resposta inteira (modo voz, chat ditado, bichinho e xadrez).
- **O site da Vercel abre pela cópia do aparelho,** sem esperar a rede. Quando sai uma versão nova, a página mostra **"Uma
  versão nova do site está pronta. Atualizar"**.
- **Respostas longas não engasgam mais a tela:** só o fim é desenhado de novo a cada pedaço.
- **Medido na versão web contra a v0.106.0 publicada,** com um Gemini de mentira que responde sempre em 300 ms e uma rede
  simulada (150 ms de ida e volta, 500 KB/s). A demora do Google de verdade não foi medida.

  | | v0.106.0 | v0.107.0 |
  |---|---|---|
  | Do toque em Enviar à primeira palavra, na 1ª mensagem | 1,0 s | 0,55 s |
  | Nas mensagens seguintes | 0,7 s | 0,53 s |
  | O chat pronto para usar, na 1ª visita | 5,2 s | 1,4 s |
  | O chat pronto para usar, nas outras | 4,3 s | 0,05 s |
  | Pedidos à IA numa pergunta comum | 2 | 1 |

**Com mais informação**

- **Você escolhe o tamanho** da resposta no topo do chat: curta, na medida ou completa (`gemini-code config set-resposta`).
- **Embaixo da última resposta:** "Mais detalhes", "Dê um exemplo", "Mais simples" ou "Resuma", com um toque.
- **O tempo da resposta** abre com um toque e mostra quem respondeu e os tokens.

**Consertado na versão publicada**

- Com outra IA escolhida na versão web, uma conversa com foto ia para ela **sem a foto**, e ela respondia como se não
  houvesse nenhuma.
- A lista que abre com "/" mostrava "/conselhoIDEIA" e "/custo[zerar]", sem o espaço.

## 0.106.0 — compras, desafios, saúde, lista de tarefas, subagente, skills, modelo 3D, engenharia reversa e segredos direto no site, sem o aparelho

- **Direto no chat do site, sem o aparelho:** a IA usa as compras (a lista do mês, os preços), os desafios (criar,
  marcar o dia, o progresso e o calendário; criar pergunta antes na conversa, e o lembrete de todo dia vira notificação
  deste navegador com o site aberto), a lista de tarefas, o subagente (uma subtarefa pensada à parte, sem ferramentas)
  e as skills que vieram com o Gemini-Code (a pasta `skills/`). A saúde (anotar pressão, glicemia, peso, sintomas e
  remédios e ver o resumo) só no modo medicina, como no celular: dado de saúde não entra numa conversa qualquer.
- É o mesmo código do celular (`src/saude.js`, `src/compras.js`, `src/desafios.js` e as ferramentas), empacotado em
  `ferramentas-web.js`; os dados não vão para arquivo nenhum: ficam no cofre deste navegador, cifrados
  (`ferramenta:saude.json`, `ferramenta:compras.json`, `ferramenta:desafios.json`). Com o aparelho ligado, a versão
  dele vale (os dados de lá).
- **O modelo 3D direto no chat do site:** a IA monta o GLB, o OBJ+MTL ou o STL aqui no navegador (o mesmo
  `src/model3d.js`, byte a byte igual ao do celular, em `model3d-web.js`); a prévia de 4 vistas aparece na conversa e o
  arquivo baixa pelo botão do cartão. Fica guardado só cifrado (`modelo:<id>`, junto da prévia) e sai junto quando a
  conversa é apagada. Na web não há a revisão automática da prévia: a IA pede para a pessoa olhar.
- **Página Arquivos (`/arquivos`), só na versão web:** procurar segredos (a pessoa escolhe uma pasta ou arquivos; as
  regras do `src/securityScan.js`, agora com `acharNoTexto` puro, mostram só o arquivo, a linha e o tipo, nunca o valor)
  e olhar por dentro de um arquivo (a engenharia reversa do `src/reversa`: resumo, manifesto, código, arquivos, textos,
  símbolos, seções, embutidos, mapa, hex, buscar e comparar, com o mesmo texto do celular, até o certificado do APK). O
  arquivo é lido só na memória da página (`ArquivoNaMemoria`): nada é executado, instalado nem enviado, nem para a IA.
  O desmontar continua só no aparelho (precisa do objdump).
- **O pouco do Node no navegador (`node-web.js`):** Buffer, inflate/deflate, SHA-256 e MD5, o leitor de certificado
  X.509, um `path` só de texto e o PNG compactado, conferidos contra o Node em `tests/nodeWeb.test.js`. O carregador
  (`modulos-web.js`) os entrega só às páginas que carregam o `node-web.js` (`registrarGlobais`); o `fs` continua
  recusando em todas.
- **Testes da main mais firmes:** no treino, a contagem de bipes é lida no mesmo passo que adianta o relógio; no v038,
  o log do agente fica mudo durante a chamada (o "Unable to deserialize cloned data" do `node --test`).
- **Continuam pelo aparelho:** o som sintetizado em WAV (o navegador fala em voz alta, mas não grava a fala num
  arquivo) e os workflows (rodam com as ferramentas do aparelho).

## 0.105.0 — a escrita consertada, respostas que chegam mais cedo e o tempo medido na tela

- **Corrigir a escrita:** com texto na caixa do chat aparece "Corrigir a escrita". A ortografia, os acentos, a crase e a
  pontuação voltam corrigidos para a própria caixa, sem mudar o sentido (nada é enviado), e "Desfazer" traz o texto de
  antes. Usa o Gemini com o pensamento mínimo (rota `/api/corrigir` no celular, o mesmo caminho dentro do navegador na
  versão web); qualquer falha deixa o texto como estava e diz o motivo.
- **Digitar sem perder nada:** a caixa não corta mais o texto colado (o limite subiu de 16 mil para 100 mil letras no
  celular e na web, com contador a partir de 80% e aviso claro se passar); o corretor do teclado fica ligado
  (`spellcheck`, `autocorrect`, `autocapitalize`) e o rascunho volta depois de recarregar a aba.
- **O texto que a IA escreve:** contas em LaTeX (`$x^2$`, `$$\frac{a}{b}$$`, `\(...\)`, `\[...\]`) aparecem legíveis
  (x², a/b, √, π, ≤, H₂O) em vez de cheias de barras, também na voz; dinheiro ("R$ 10", "custa $5 e $10") e variáveis
  do shell nunca viram conta. A regra da escrita (português correto, a resposta direta primeiro e depois o porquê, os
  números, um exemplo e o próximo passo, Markdown simples, contas em LaTeX, dinheiro como texto, sem HTML) vai para a IA no celular, no terminal e na versão web.

- **A IA do chat do site usa as ferramentas do seu aparelho.** Com o aparelho ligado na página Aparelho, o chat da
  versão web oferece à IA as 37 ferramentas do gemini-code de lá (comandos, arquivos, editar e buscar no código, os
  testes, o navegador, o print de sites, o computador, a câmera e as câmeras IP, o som, o videogame, a proteção, o
  antivírus, as redes sociais, o Godot, a engenharia reversa, a verificação de segurança, os workflows, as skills, os
  subagentes, a lista de tarefas, a saúde, as compras, os desafios, o modelo 3D, o adb, o pendrive e o telefone).
  **Cada chamada aparece no terminal do aparelho e só roda com o seu "s"**; recusar não roda nada e a IA fica sabendo.
  As declarações vêm do próprio aparelho (`/ponte/estado` com `ferramentas: true`), só as da lista `FERRAMENTAS`; a
  memória e o conhecimento ficam no aparelho; um segredo é pedido com `pedir_segredo` no terminal de lá (o site recebe
  só o nome). O chat ganhou `http://127.0.0.1:*` no `connect-src` (só a ponte escuta lá, com o código e a origem).
- **"Todas as funções" na web:** Meu dia, Automações, Plugins, Chaves, o editor de vídeo e áudio e a página Aparelho
  com link; o que vai pelo aparelho diz como ligar; só "Minha voz" fica no app.

- **App do Android: conversas, modos e widget.** Segurar o ícone "Gemini Code" mostra os atalhos **Conversas**, **Voz**,
  **Medicina** e **Cyber**, e há um **widget** para a tela inicial com **Nova**, **Voz**, **Conversas**, **Meu dia** e
  **Câmera** (versão 0.105.0 do APK, `app/android`). Cada um só abre uma tela do próprio app com um comando fixo para o
  Termux. O terminal ganhou `gemini-code site --abrir --modo medicina|cyber` e `--conversas`, e o chat abre no modo
  pedido ou na lista das conversas (`#modo=`/`?modo=` e `painel=conversas`, conferidos contra a lista). O app
  instalado pelo navegador (no celular e na versão web) ganhou os mesmos atalhos no ícone.

- **Aparelho: o site ligado ao gemini-code do seu computador ou celular (versão web, `/aparelho`, "Aparelho" no menu do
  chat):** rode `gemini-code ponte --origem https://SEU-SITE` no aparelho, cole a porta e o código na página e peça:
  rodar um comando, ler, gravar ou listar arquivos, adb, pendrive, telefone e SMS. **Cada pedido aparece no terminal do
  aparelho e só roda com o seu "s" lá** (sem resposta em 90 segundos é "não"). A ponte (`src/ponte.js`) só escuta no
  127.0.0.1, confere o Host e a origem exata do site, exige o código de pareamento (5 erros trancam por 10 minutos),
  faz uma ação por vez e no máximo 20 por minuto, passa a saída pela máscara dos segredos e corta em 64 KB. O código fica
  cifrado no cofre do navegador e nunca volta para a página; só a página Aparelho pode falar com o 127.0.0.1 (CSP).

- **Editor de vídeo e áudio (versão web, `/editor`, "Editar vídeo" no menu do chat):** escolha um vídeo ou um áudio (o
  arquivo fica no aparelho), marque o trecho (os botões "Marcar o início aqui" e "o fim aqui" pegam o ponto do player),
  e salve: o som sai na hora em WAV (com entrada e saída suaves e "mais alto sem estourar", se quiser) e o vídeo é
  gravado pelo próprio navegador enquanto o trecho toca, em WebM, com a legenda desenhada na imagem. As legendas: em
  SRT, digitadas, abertas de um .srt/.vtt, ou escritas pelo Gemini ("Legendar com IA": só o som do trecho vai, em WAV de
  16 kHz mono, até 6 minutos por vez; a resposta é conferida item por item), aparecem no player e saem num .srt. O
  núcleo (`editor-nucleo.js`) tem testes no Node; no celular a página diz que o editor é da versão web (lá, a
  ferramenta de vídeo do chat usa o ffmpeg).
- **Outras IAs na versão web:** Claude, GPT, DeepSeek, OpenRouter, Groq, Mistral e Grok, cada uma com a chave da
  pessoa (guardada cifrada no navegador, conferida antes pela lista de modelos, que não gasta crédito), respondem no
  chat e no modo voz, escolhidas no topo do chat como no celular ("Voltar ao Gemini" volta). Só texto: fotos, imagens,
  a pesquisa e as outras páginas continuam com o Gemini. O mesmo `src/ias.js` do aparelho (os endereços oficiais fixos)
  roda no navegador (`ias-web.js`); só o chat, o modo voz e Chaves podem falar com essas empresas. Uma empresa que não
  aceita pedidos direto do navegador dá um aviso claro (essa IA fica para o gemini-code instalado).

- **Meu dia, Chaves, Automações e Plugins na versão web (no menu do chat):** as quatro páginas do celular rodam no
  navegador com o mesmo código do aparelho (o `servicos-web.js` empacota `src/google/meuDia.js`, `servicos.js`,
  `avisos.js`, `src/tempo.js`, `src/automacoes` e `src/plugins.js` sem mudar uma linha). O Google: crie um ID do
  cliente do tipo **Aplicativo da Web** (o site mostra os dois endereços que vão nele) e cole em Chaves; só o ID é usado
  (a chave secreta não é guardada). "Conectar ao Google" pede só leitura (Gmail, Agenda, Tarefas e, se marcar, o Drive),
  volta para `/dia` conferido por um `state` de uso único, e o acesso (1 hora) sai da barra na hora e fica cifrado no
  cofre; um 401 apaga o acesso. A previsão do tempo é a mesma das capitais. Os avisos antes dos compromissos viram
  notificações do navegador enquanto uma página do site estiver aberta (duas abas não avisam duas vezes; atrasados
  mais de 2 horas não tocam). As automações ficam cifradas no navegador, com o mesmo editor, os modelos, a versão contra
  conflito e o motor do aparelho; as agendadas rodam no horário com a página Automações aberta; o nó "Agente (IA)"
  responde sem ferramentas, "Abrir um site" alcança só a previsão do tempo, e adb, antivírus e versículo do dia dizem
  que são do aparelho. A IA do editor só propõe (o rascunho é conferido; nada é salvo nem agendado por ela). Os plugins
  mostram o catálogo inteiro com a página de cada um na web ou "só no aparelho". Chaves ganha um "Testar tudo" do
  navegador (a chave, o Google, o tempo, as notificações e o espaço). Só `/dia`, `/chaves` e `/automacoes` podem falar
  com o Google e o Open-Meteo (`CSP_SERVICOS`). No aparelho, o Meu dia passou a usar o mesmo `src/google/meuDia.js`.

- **Voz ao vivo (versão web, `/aovivo`, no menu do chat):** uma conversa falada como uma ligação, pela Live API do
  Gemini. A IA ouve (o microfone vai em pedaços de PCM a 16 kHz), responde falando assim que a voz chega, escreve o
  que cada um disse, pode ser interrompida falando por cima e, com "Câmera" ou "Tela", vê um quadro por segundo. O
  WebSocket abre com um token de uso único e curto, pedido com a chave no cabeçalho: a chave nunca vai na URL nem sai
  do cofre do navegador. Só esta página pode abrir WebSocket e pedir microfone, câmera e tela juntos (CSP e permissões
  próprias).
- **Pesquisa na internet com fontes (versão web):** quando o pedido precisa de algo de agora (cotação, notícia,
  placar, previsão do tempo, preço, "pesquise..."), o chat pesquisa no Google pelo próprio Gemini e mostra embaixo da
  resposta as fontes (só links https) e o que foi pesquisado. Na chave grátis dos modelos novos o Google não libera a
  pesquisa: aí a resposta vem sem pesquisar, com um aviso claro de que precisa do faturamento ligado.
- **Modo medicina e modo cyber** (no celular, no PC e na versão web): a escolha "modo" no topo do chat. Medicina
  explica doenças, exames, remédios e o corpo humano para leigos e estudantes, sem diagnosticar nem receitar, e os
  sinais de emergência (dor no peito, falta de ar, AVC...) aparecem na tela antes da resposta, com os telefones, por
  regras fixas. Cyber é segurança digital defensiva (contas, golpes, celular e PC, revisão de código, CTF) e recusa
  ajudar a invadir. A triagem saiu de `src/saude.js` para `modos-nucleo.js`, o mesmo arquivo em todo lugar.
- **Tempo medido:** embaixo de cada resposta do chat (no celular e na versão web) aparece quanto a primeira palavra
  demorou e quando a resposta ficou pronta ("1ª palavra em 0,8 s · pronta em 3,4 s"), medido pelo relógio do aparelho.
- **Conexão aberta antes de enviar (versão web):** enquanto a pessoa escreve, a página já abre a conexão com o endereço
  fixo do Gemini (DNS, TCP e TLS), e o envio não espera esse aperto de mão. Renova no máximo a cada 10 s; nada é enviado.
- **Abrir rápido com internet fraca (versão web):** o service worker continua pegando a versão nova da rede primeiro,
  mas, se a rede não responder em 2,5 s e houver uma cópia guardada, a página abre a cópia na hora; a resposta da rede,
  quando chega, fica guardada para a próxima vez.
## 0.104.0 — respostas mais rápidas, modo de estudo do 6º ao 9º ano

- **Respostas mais rápidas:** no pensamento `auto`, uma conversa curta e simples ("oi", "valeu", "qual a capital da
  França?") vai com raciocínio baixo no 1º passo e começa a responder mais cedo; código, contas, explicações, planos e
  passos de ferramenta continuam com o modelo decidindo. Vale no Gemini 3, no 2.5 e no Hydrogen (que tenta `LOW` e cai
  na escada de sempre se recusar). Desliga com `gemini-code config set-pensamento-adaptativo off` (`src/economia.js`).
- **Um pedido a menos:** a conversa simples não passa mais pelo "Melhorar o pedido" (era uma chamada inteira ao Gemini
  antes da resposta); o "melhorar" espera no máximo 6 s (eram 15) e, passou disso, vai o pedido como foi escrito. A
  regra da conversa simples é uma só (`conversaSimples` em `melhorar-nucleo.js`), no Node e na versão web, que agora
  também pensa pouco nessas conversas.
- **`gemini-code run` e `gemini-code ciencia` em streaming:** a resposta aparece enquanto chega (antes, só no fim).
- **Contexto:** a poda do histórico (acima de 40 mensagens) deixa um resumo local do meio (pedidos, ferramentas,
  arquivos, última resposta) em vez de só um aviso; o prompt pede a resposta primeiro e código completo, sem "...".
- **Minha voz** (`/minha-voz`, `gemini-code minha-voz [estado|falar|apagar]`): a cópia da PRÓPRIA voz pela
  ElevenLabs, com a chave da pessoa (no cofre, só para api.elevenlabs.io). A pessoa grava na hora a frase de
  autorização com um código de 4 algarismos sorteado agora; o Gemini transcreve e, sem o "autorizo", "minha voz" e o
  código, nada vai para a ElevenLabs (uma frase, uma tentativa, 10 minutos). A voz, a frase, a transcrição e a gravação
  ficam em `~/.gemini-code/voz` (protegida); apagar apaga lá e aqui. Todo MP3 sai com a etiqueta ID3 "voz sintética
  gerada por IA" (a ElevenLabs não tem marca d'água pela API). Não é ferramenta do agente nem do modo zap. A regra
  antiga do projeto que proibia clonar voz mudou para esta, com o sim do dono.
- **Modo VTuber** (`/vtuber`, `gemini-code vtuber [instalar|status|apagar]`): o rastreador do rosto (MediaPipe Tasks
  Vision 1.5.0 do npm e o modelo Face Landmarker do Google, cada arquivo conferido por hash fixo; nada gravado se um não
  bate) roda no aparelho, e o boneco desenhado aqui segue a cabeça (virar, inclinar, levantar), cada olho, a boca, o
  sorriso e o corpo, com espelho, Centralizar e fundo verde. 8 bonecos prontos e o boneco pela descrição, sem IA. A
  página é a única com `wasm-unsafe-eval` na CSP (os arquivos vêm do próprio gemini-code) e a única que pode pedir a
  câmera; a câmera só liga com o toque, desliga quando a página sai da tela e nada é gravado ou enviado
  (`vtuber-nucleo.js`, `src/vtuber/instalar.js`). Na versão web também: `webapp exportar --com-vtuber` (o build da
  Vercel) baixa o rastreador para `/vtuber/mp/` do site, e só `/vtuber` recebe `wasm-unsafe-eval` e `camera=(self)`.
- **Quando o Gemini falha:** uma conexão que trava (aberta, sem mandar nada) agora vira um erro claro depois de 180 s
  sem um byte, antes ou no meio da resposta (era esperar para sempre); muda com `prazoSilencioSegundos`. Sem
  internet, "fetch failed" virou "sem conexão com o Google... confira a internet". No modo híbrido, o modelo local
  desligado (llama.cpp recusando a conexão) não é tentado a cada mensagem: um aviso só, e por 5 minutos vai direto à
  nuvem. Sem chave e sem o modelo local, o erro também diz como pôr a chave grátis do Gemini.
- **O código da IA, rodado:** o `diagnostico` pede duas funções em JavaScript e roda o que veio num processo Node
  separado e isolado (o modelo de permissões do Node: sem arquivos, sem outros programas, sem as variáveis do ambiente,
  3 s de prazo), conferindo 10 casos de teste.
- **Guia curto no README:** "Comece aqui", com os comandos do dia a dia e o que fazer com os erros mais comuns.
- **`gemini-code diagnostico`:** o autoteste de verdade, no seu aparelho e com a sua chave. Mede o tempo até o
  primeiro pedaço da resposta e o total numa conversa simples, numa pergunta de fato e num pedido de código, pelo
  mesmo caminho do chat (com o "Melhorar o pedido" quando ele entraria); manda ao Gemini uma imagem de uma cor feita
  na hora e confere se ele diz a cor; tira um quadro de cada câmera cadastrada e liberada; e diz o estado do modo zap
  (biblioteca, WhatsApp conectado, ligado). `--vezes N` repete e mostra a mediana. Se a primeira pergunta falha, as
  outras são puladas (não gastam a cota). O relatório fica em `~/.gemini-code/diagnosticos` (.txt e .json, 0600), sem
  a chave, sem senha e sem o texto das respostas (`src/diagnostico.js`).
- **Quiz que ensina:** no fim do quiz, "Refazer as que errei" traz só as erradas e as puladas, com as alternativas em
  outra ordem (para não decorar a posição) e a explicação junto. Do 6º ao 9º ano, os temas da BNCC do ano aparecem no
  "Quiz do tutor", na matéria da pessoa; tocar num tema escreve o assunto (`refazerErradas`, `temasDoNivel`).
- **Todas as funções, conferida de ponta a ponta:** na versão web, "Modo voz" abria o chat (lá a esfera é o `/voz`); "Imagem no quadro" não fazia nada (o navegador só abre o seletor de foto com um toque): agora o botão Imagem fica marcado e a página diz onde tocar.
  Um teste no Chrome do CI toca em cada link da página e confere a aba aberta, o pedido escrito no chat (sem enviar) e
  que nenhuma página dá erro.
- **Modo de estudo, Fundamental 2:** níveis `6ano` a `9ano`, cada um com os assuntos da BNCC por matéria
  (Matemática, Português, Ciências, História, Geografia, Inglês); `gemini-code estudo topicos 7 [matéria]`;
  `/estudo 7ano`, `/estudo 7º`, `/estudo sétimo`. Para crianças e adolescentes, o tutor não pede nome completo, escola,
  endereço, telefone, fotos nem senhas, e orienta a falar com um adulto de confiança, Disque 100 e CVV 188.
- **Criação no chat comum:** pedir um modelo 3D, uma música ou um vídeo na conversa (no PC ou no celular) liga a
  ferramenta certa (`model3d`, `musica`, `video`) só a partir daquele pedido (`ligarPeloPedido` em `src/tools/index.js`);
  o pedido comum continua leve. Aliados, perfis, rotinas e subagentes continuam com a lista deles.
- **Todas as funções** (`/funcoes`, no app e na versão web): categorias (Conversar, Criar, Estudar, Treino e fé,
  Organizar) que abrem em subcategorias (Criar › Design, Música, Modelo 3D...) e as funções em cartões, com busca. Cada
  cartão abre a página certa já na aba ou na ferramenta (`/design?aba=caneta`, `/musica?aba=efeitos`) ou o chat com o
  pedido escrito (`/chat#pedido=...`, nunca enviado sozinho). Na versão web, o que só roda com o gemini-code no
  aparelho (Meu dia, automações, câmeras, plugins, 3D, música e vídeo pela conversa) aparece sem botão e com o motivo.
- **Modo zap** (`gemini-code zap`, `src/zap/`): a IA responde o WhatsApp da pessoa pela biblioteca Baileys (não
  oficial: o WhatsApp pode bloquear o número; instalada só com `zap instalar`, versão fixa, sem scripts, em
  `~/.gemini-code/zap/lib`). Pareamento por código, sessão em `ZAP_DIR` (protegida e secreta), liga/desliga na hora,
  todos ou só permitidos, bloqueados, grupos desligados por padrão, pausa de 30 min quando a pessoa responde, aviso
  "🤖 Resposta automática:" ligado por padrão, limite de 6 por minuto e 2 por contato, histórico do que foi enviado e
  as ferramentas de criação (imagem, música, 3D) com o arquivo mandado junto. A IA do zap tem prompt próprio e só
  essas ferramentas: quem escreve é tratado como estranho, e a ferramenta só CRIA (nunca abre uma foto, um áudio ou um
  arquivo do aparelho, nunca grava fora da pasta do modo zap: `recusaDoZap`). A cópia que a biblioteca devolve das
  próprias respostas não pausa a conversa (só a mensagem que a pessoa digitou no celular pausa).
- **Ferramentas:** `edit_file` e `edit_files` aceitam `old_string`/`new_string` (o nome de outras IAs) e dizem quando
  falta `old_text`.

## 0.103.0 — sistema de câmeras completo (PR #28)

- **Câmeras IP com senha:** a senha fica no cofre (presa ao IP da câmera) e chega à câmera por um relé RTSP local
  (`src/cameras/rtspAuth.js`) com Digest MD5/SHA-256; o FFmpeg nunca recebe a senha (URL, argumentos, ambiente, logs).
- **Cadastro guardado** em `~/.gemini-code/cameras` (protegida e secreta), sempre parado ao abrir; várias câmeras com limite de fluxos.
- **Reconexão de verdade:** vigia de "sem dados", 5 tentativas rápidas e depois tentativas longas enquanto o "sim" valer;
  estados ligada/reconectando/desconectada/falhou; senha recusada para na hora.
- **ONVIF:** horário da câmera no token WS-Security, mensagem clara de senha recusada, segredos conferidos.
- **IA:** análise por intervalo ou só quando há movimento local (miniatura cinza pelo FFmpeg, sem IA), alertas
  configuráveis, a frase da IA no evento, erros em texto fixo; no modo automático o local que falha passa à nuvem.
- **Painel `gemini-code cameras`:** cadastrar, procurar na rede, testar com imagem, ligar com confirmação, imagem ao
  vivo (a cada 2 s), análise agora, alertas e eventos.
- **Terminal:** `gemini-code camera ip ...`. **Agente:** `camera_ip` com configurar, testar, analisar e remover.
- **Android (app 0.89.0):** monitoramento em segundo plano com a opção de IA (uma foto por movimento, no máximo uma por
  minuto, analisada pelo gemini-code no Termux e apagada em até 2 min); foto em pé (JPEG_ORIENTATION), prévia sem
  distorção ao girar, o "sim" mantido ao girar a tela; só apaga as fotos que tirou a pedido do Termux; até o Android 9
  a foto do terminal vai pelo Termux:API.
- Corrigidos: teste do tempo limite da análise (o prazo não segurava o processo) e o teste do manifesto (comentário com "INTERNET").

## 0.102.2 — três reforços de segurança

- **Login web:** o hash da senha agora usa scrypt com salt aleatório por instalação e fica em arquivo privado, sem gravar a senha. Um registro legado SHA-256 compatível é migrado após a primeira autenticação correta; limite de tentativas e interface permanecem iguais.
- **HTTPS:** `vercel.json` envia `Strict-Transport-Security: max-age=31536000; includeSubDomains` sem substituir os demais cabeçalhos.
- **Imagens:** `src/imagens.js` confere a assinatura dos bytes (PNG, JPEG, WebP ou GIF) além da extensão; conteúdo incompatível é recusado com mensagem simples. Limite de tamanho e processamento de imagem existente permanecem.
- Testes adicionais cobrem senha correta/incorreta, hash scrypt, migração SHA-256, HSTS sem duplicação e arquivo disfarçado de imagem.

## 0.102.1 — registro local de segurança

- O site registra autenticações recusadas, a primeira autenticação aceita da sessão, acessos barrados pelas proteções e bloqueios por excesso de tentativas.
- Cada evento guarda somente data/hora, tipo fixo e contagem. O arquivo fica na pasta privada do Gemini Code, tem rotação limitada e é protegido contra leitura/escrita pelas ferramentas do agente.
- Comandos: `gemini-code security events` (ou `gemini-code seguranca eventos`) para consultar; `gemini-code security clear-events` (ou `gemini-code seguranca apagar-eventos`) para apagar.
- **`ws` permanece em `dependencies`:** o Cowork o carrega dinamicamente em runtime, tanto no cliente quanto no servidor. Removê-lo quebraria essa função.
- Testes de regressão cobrem os eventos, os avisos, a rotação, a ausência de segredos e o carregamento real/dinâmico de `ws`.

## 0.102.0 — áudios e vídeos no chat da versão web (Vercel)

Continuando "todas as funções do gemini code no Vercel": o chat do navegador agora também ouve áudios e vê vídeos,
que até a v0.101.1 eram só do celular. Tudo é preparado no próprio navegador, antes de sair do aparelho.

- **Áudios no chat.** Pelo clipe, colando ou arrastando: MP3, M4A, OGG, WAV, FLAC e o WebM só de som (o que o
  navegador grava). A IA ouve cada um, com o nome e a duração, para transcrever, resumir ou responder sobre ele.
  - **O navegador refaz o som antes de ele sair do aparelho:** abre o arquivo, junta os canais e codifica de novo em
    Opus (16 kHz, mono, 32 kbps, num OGG montado aqui). Nada do arquivo original vai junto: o título, o artista, o
    comentário, a capa e o programa que gravou ficam para trás. Sem o codificador do navegador (o Safari antigo), vai
    em WAV de 16 kHz.
  - **Até 10 minutos por áudio** (o arquivo, até 120 MB). Mais longo, a mensagem diz para cortar em partes ou mandar
    pelo gemini-code do celular.
  - **Se o Google recusar o Opus,** o mesmo pedido vai de novo, sozinho, com o som em WAV, e os seguintes desta aba já
    vão em WAV. A documentação da API do Gemini fala em "OGG Vorbis" e não cita o Opus, e esta versão não foi testada
    contra a API de verdade (a rede de desenvolvimento não alcança o Google): é por isso que a volta em WAV existe. O
    guardado continua em Opus, que ocupa 8 vezes menos.
  - **A IA não esquece o áudio:** cada pedido leva de novo os mais novos da conversa (até 6 áudios e 20 MB); os outros
    vão só pelo nome, com o aviso de que o som não foi desta vez.
  - **Cifrado neste navegador** (até 100 áudios ou 150 MB; os mais antigos saem). O player toca na sua fala, também
    depois de recarregar, e apagar a conversa apaga os áudios dela.
- **Vídeos no chat.** MP4, WebM e MOV (os que o navegador abre). A IA vê o vídeo em quadros, cada um com o tempo dele, e
  ouve o som.
  - **Um quadro por segundo, até 32,** tirados do meio de cada trecho igual (num vídeo de 2 horas, um a cada 3 min 45 s)
    e desenhados de novo em JPEG, com no máximo 768 px: o lugar da gravação e o aparelho ficam para trás.
  - **O som** sai como o de um áudio (Opus 16 kHz): os primeiros 10 minutos, em vídeos de até 15 minutos e 150 MB.
    Quando não vai (o vídeo não tem som, é só silêncio, é grande ou longo demais), a bandeja diz "sem som" e a IA sabe
    o motivo.
  - **A IA sabe o que recebeu:** o rótulo diz quantos quadros vão e de quanto em quanto tempo, e a instrução pede para
    não inventar o que acontece entre um quadro e outro.
  - **O WebM gravado pelo navegador,** que não diz a duração, também: a página descobre a duração antes de tirar os
    quadros.
  - **O vídeo original não sai do aparelho:** ele toca na sua fala e fica guardado cifrado neste navegador quando tem
    até 25 MB. Os maiores tocam até você fechar a página, e a IA continua vendo os quadros e ouvindo o som deles. Até
    30 vídeos ou 300 MB.
  - **A bandeja mostra o andamento** ("Preparando… 40%").
- **Na tela:** o clipe diz "Mandar foto, áudio ou vídeo". Uma conversa que começa só com arquivos ganha o nome como no
  celular ("Vídeo enviado", "2 áudios enviados", "Fotos, áudios e vídeos enviados").
- **O Conselho** avalia só a ideia escrita e diz o que tirar ("tire o vídeo", "tire a foto e o áudio").
- **Continua só no celular:** editar, cortar e legendar vídeo e áudio (o ffmpeg e o Whisper são programas do aparelho),
  áudio de mais de 10 minutos e o som de vídeo de mais de 15 minutos, além de "Meu dia", Automações, Chaves, Plugins e
  as outras IAs.
- **Testes:** no Chromium de verdade, com arquivos feitos pelo ffmpeg:
  - o som refeito, com a duração e a frequência medidas de volta, sem as etiquetas do original;
  - os quadros no tempo certo (um vídeo vermelho até os 5 s e verde depois), no tamanho certo e sem EXIF;
  - o WebM sem duração, o vídeo mudo, o só de silêncio e o MP4;
  - a recusa do Opus com a volta em WAV, recarregar, exportar e apagar.

  O OGG montado aqui é lido pelo ffmpeg com o mesmo CRC e o mesmo som, e milhares de pacotes de vídeo mexidos nunca
  derrubam a página.

## 0.101.1 — ajustes das fotos na versão web

- **O AVIF com a marca genérica:** alguns programas gravam o AVIF com a marca genérica do HEIF (`mif1`) na frente.
  Agora ele é reconhecido como AVIF pelas marcas compatíveis (só as de dentro da caixa `ftyp`), e não como foto do
  iPhone. Antes, se o navegador não abrisse, a mensagem falava de HEIC.
- **A mensagem de formato desconhecido** lista também o BMP, que já era aceito.
- **Quando a IA pede uma foto que não está na conversa,** a resposta separa as fotos que a pessoa mandou das imagens
  que a própria IA criou (antes, todas apareciam como "fotos que a pessoa mandou") e diz quando não há nenhuma
  (`nomesDaConversa`, no núcleo da versão web).
- **Testes:** a bandeja com a foto e a pergunta com a foto passam na mesma auditoria das páginas (contraste, alvos de
  toque, nomes, ids e imagens), dentro dos testes no Chromium.

## 0.101.0 — a Bíblia, as fotos no chat e mudar uma foto com IA na versão web (Vercel)

Você pediu "todas as funções do gemini code no Vercel". Esta versão leva para o navegador o que ainda faltava e dá
para rodar sem o Termux: a Bíblia, mandar fotos para a IA ver e mudar uma foto com IA. O que continua só no celular
está no fim desta lista, com o motivo de cada um.

- **A Bíblia na versão web (`/biblia`).** A mesma página e o mesmo código do celular (`src/biblia` e a ferramenta
  `biblia`, montados no `biblia-web.js` pelo carregador `modulos-web.js`, o mesmo que agora monta o treino): ler,
  ouvir, buscar, o versículo do dia, o plano de leitura e os favoritos. O botão "Bíblia" do chat aparece no navegador.
  - **O navegador não baixa a Bíblia de outro site** (a CSP só deixa falar com o Google). A página mostra o link do
    arquivo da Bíblia Livre (CC BY 4.0) no eBible.org; você baixa e escolhe o arquivo. Também entra outra tradução que
    você tenha o direito de usar (USFM, ZIP com USFM ou "Livro 1:1 texto").
  - **O ZIP é aberto aqui, sem biblioteca de fora:** cada número do arquivo é conferido antes de virar leitura, ZIP64 e
    ZIP em partes são recusados, uma entrada com senha ou de outro método é um erro claro, o deflate é o do próprio
    navegador (com teto por entrada e no total) e o CRC-32 é conferido.
  - **A licença:** só o arquivo com o nome do eBible.org (`porbr2018`) entra como "Bíblia Livre", com a atribuição dela.
    Outro arquivo entra com o nome dele e "licença não informada". Nenhum texto bíblico vem no código do site.
  - **Cifrada no cofre:** o texto (um registro por versão: trocar uma tradução grava a nova antes de apagar a velha), a
    lista das traduções, o plano e os favoritos. Com a senha do app, nada disso abre sem ela.
  - **A IA lê o capítulo aberto** e tem só a ferramenta `biblia` (ler, buscar, o versículo do dia), só na página da
    Bíblia. A do plano (`biblia_plano`) nunca vem para o navegador. Um resultado grande demais é cortado com aviso antes
    de entrar na conversa, para a conversa guardada nunca perder a resposta da ferramenta.
  - **No celular também:**
    - com mais de uma tradução guardada, o leitor ganhou a escolha da tradução, e a página lembra qual estava aberta;
    - cada versículo é um alvo de toque de pelo menos 24 px de altura em qualquer tamanho de letra;
    - o núcleo (ler, buscar, montar a tradução, o plano e os favoritos) não depende mais do disco, por isso é o mesmo
      código no navegador. Um valor estranho vindo do arquivo ou da página (o id, a licença) não quebra a conversão.
- **Fotos no chat da versão web.** O clipe (📎), colar (Ctrl+V) e arrastar para a página: até 10 fotos por mensagem, e
  a IA vê cada uma, com o nome do arquivo.
  - **O navegador desenha a foto de novo antes de ela sair do aparelho:** na orientação certa, com no máximo 2048 px e
    4 MB (JPEG; PNG só quando tem transparência de verdade). **O EXIF fica para trás**: o lugar onde foi tirada, o
    aparelho e a data não vão para o Google. Abre JPEG, PNG, WebP, GIF, BMP e AVIF; HEIC só onde o navegador abre (o
    Safari do iPhone), e a mensagem diz o que fazer nos outros.
  - **O tipo vem dos bytes, não do nome:** um vídeo com nome de foto, um texto ou uma foto estragada são recusados com
    o motivo. Vídeo e áudio continuam só no celular.
  - **A IA não esquece a foto:** cada pedido leva de novo as fotos mais novas da conversa (até 16 fotos e 12 MB); as que
    não cabem vão só pelo nome, com o aviso de que a imagem não foi desta vez.
  - **Cifrada neste navegador**, como as imagens criadas (até 300 fotos ou 150 MB; as mais antigas saem). Recarregando,
    as fotos voltam na sua fala; apagar a conversa apaga as fotos dela; exportar lista cada foto pelo nome.
  - **Uma foto nunca some de uma conversa:** uma foto que ficou solta (a conversa não chegou a ser guardada) é apagada
    depois de um dia, a não ser que uma conversa guardada mostre essa foto; então ela volta a ser dessa conversa.
  - **O Conselho** avalia só a ideia escrita e recusa foto junto.
- **Mudar uma foto com IA.** "Tira o fundo dessa foto", "deixa a praia em aquarela", "junta as duas num cartaz": a IA
  chama `criar_imagem` com os nomes das fotos (até 3) e o Nano Banana 3 recebe as fotos antes da descrição.
  - **A pergunta mostra a foto** que vai junto, com o modelo, o tamanho e o preço, antes de qualquer pedido ao Google.
    Sem formato, a imagem nova fica na proporção da foto.
  - **A sua foto fica como está:** sai uma imagem nova na conversa.
  - **Também a imagem que a IA criou:** o resultado diz o nome da imagem nova, e com ele a IA muda essa imagem depois.
    Os nomes não se repetem numa conversa (duas imagens no mesmo segundo ganham `-2`).
  - **Um nome que não está na conversa, mais de 3 fotos, mais de 13 MB juntas ou uma foto que não está mais guardada:**
    nada é pedido ao Google, e a IA fica sabendo por quê.
- **O que ainda é só do gemini-code do celular (e por quê):**
  - **Meu dia:** a entrada no Google é por um endereço local (`127.0.0.1`), que uma página na internet não tem, e o
    tempo vem de outro site, que a CSP da versão web não deixa.
  - **Automações:** precisam do serviço de rotinas rodando no aparelho.
  - **Chaves e Plugins:** mexem no `~/.gemini-code`, que só existe no aparelho.
  - **As outras IAs (Claude, GPT, DeepSeek...):** a CSP da versão web só deixa falar com o Google.
  - **Vídeo e áudio no chat:** no celular eles passam pelo ffmpeg e pelo Whisper, que não existem no navegador.
  - **As ferramentas do aparelho:** comandos, arquivos, `adb`, telefone, câmera, TV e jogos.
- **Testes:** `tests/webNavegador.test.js` passa pela Bíblia (importar um ZIP feito no teste, com texto inventado),
  pelas fotos e por mudar uma foto num Chromium de verdade:
  - um JPEG com orientação e GPS no EXIF, e um PNG transparente grande;
  - vídeo, HEIC falso, texto e foto estragada recusados;
  - o cofre (nenhuma foto em claro), recarregar, exportar, a foto solta que volta para a conversa e apagar a conversa;
  - a pergunta com a foto, o pedido exato ao Google e cada recusa.

  `tests/web.test.js`, `tests/biblia.test.js` e `tests/conversas.test.js` cobrem os núcleos, e a auditoria das páginas
  (contraste, alvos, nomes e o Tab) inclui a Bíblia da versão web.

  Dois testes da Bíblia passavam `{ hoje }` a funções que não leem essa opção: o plano começava no dia de verdade, e a
  comparação dos favoritos falhou quando o relógio andou um milissegundo entre as duas chamadas. Agora o plano e os
  favoritos recebem o relógio (`criarPessoal({ agora })`), e os testes usam um fixo.

## 0.100.0 — as outras IAs: Claude, GPT, DeepSeek, OpenRouter, Groq, Mistral e Grok

Você pediu "acesso a todas as IAs do mundo: Claude, GPT, DeepSeek e etc.". Agora o gemini-code conversa com sete
serviços além do Gemini, cada um com a SUA chave (criada no site da empresa; o uso é cobrado por ela, na sua conta), e
as ferramentas, as confirmações e a sandbox continuam as mesmas. Guia: `docs/IAS.md`.

**Ainda não foi testado contra as APIs de verdade:** a rede do ambiente onde esta versão foi feita bloqueia os
endereços dessas empresas. Os testes usam servidores falsos que seguem a documentação oficial de cada uma. Na primeira
vez, rode `gemini-code ia testar` (não gasta crédito) e `gemini-code ia testar --gerar` (gasta um pedido mínimo).

- **O catálogo (`src/ias.js`).** Claude (Anthropic), GPT (OpenAI), DeepSeek, OpenRouter, Groq, Mistral e Grok (xAI).
  - **Cada uma só no endereço oficial fixo**, em https, com `redirect: 'error'` e a chave só no cabeçalho. O endereço
    nunca vem do config, de uma variável, do modelo ou de uma página.
  - **O modelo:** o Claude usa o `claude-opus-5-5`, o DeepSeek o `deepseek-chat`, o OpenRouter o `openrouter/auto`
    e a Mistral o `mistral-large-latest`. O GPT, o Groq e o Grok usam o modelo de conversa mais novo da lista da sua
    chave, sem mini, pro, áudio, imagem ou tempo real.
  - **Os apelidos:** `chatgpt`, `anthropic`, `grok` e outros.
- **O Claude direto na API da Anthropic** (`src/providers/anthropic.js`, a sua escolha "API direta"): sem biblioteca
  nova, o `fetch` do Node em streaming.
  - **Raciocínio:** é adaptativo, e o esforço segue o modo de pensamento (`auto` = high, Ultra = xhigh). O raciocínio
    volta para a API exatamente como veio.
  - **Cache automático:** o começo igual da conversa sai mais barato, e o `/custo` conta o que ele poupou.
  - **A entrada de cada ferramenta só vale com o JSON inteiro:** uma ferramenta cortada no limite de tamanho, ou de uma
    resposta recusada, nunca roda.
  - **A reserva da Anthropic está ligada** (`fallbacks: "default"`, beta). Quando o Claude recusa uma resposta pelas
    regras de segurança da Anthropic, ela passa o pedido a outro modelo dela, e um aviso diz qual respondeu. Para
    desligar: `gemini-code ia reserva off` (a recusa passa a só mostrar o motivo); `on` religa.
  - **Tentar de novo:** só nos erros em que a API diz que não fez nada (500, 504, 529; até duas vezes), e nunca depois
    de aparecer texto ou de um "Parar".
- **GPT, DeepSeek, OpenRouter, Groq, Mistral e Grok** pelo formato da OpenAI (`src/providers/openai.js`), cada um no
  endereço da empresa.
  - **Os erros são textos nossos:** "a chave foi recusada", "a conta está sem crédito", "o modelo não existe ou a sua
    conta não tem acesso", "limite de pedidos". A frase da empresa vem limpa, sem nenhuma chave.
  - **DeepSeek:** o raciocínio do `deepseek-reasoner` volta para ele entre uma ferramenta e outra.
  - **GPT:** o `max_completion_tokens` que os modelos novos pedem.
  - **A resposta inteira tem um teto de 64 MB.**
- **`gemini-code ia`** (`src/iaCommands.js`): a lista, `chave`, `usar` (`voltar`, `hibrido`, `gemini`), `nuvem`,
  `modelo`, `modelos`, `testar` (`--gerar`), `reserva` (`on`/`off`) e `apagar`.
  - **A chave é pedida sem aparecer na tela** e conferida antes de guardar, lendo a lista de modelos (não gasta
    crédito). O OpenRouter, cuja lista é pública, é conferido em `GET /key`.
  - **Uma chave recusada nunca é guardada.** Também são recusadas a chave escrita no comando (ficaria no histórico do
    shell), a de outra empresa, o token de login do Claude e uma chave colada no lugar do nome do modelo.
  - **Nenhuma linha repete a chave.**
- **No chat do terminal:** `/ia` mostra a lista, `/ia claude [MODELO]` usa o Claude só nesta conversa e `/ia auto`
  volta ao do config.
  - **Uma chave colada no `/ia`** é recusada e sai do histórico da seta para cima.
  - **`/model gpt-5.2`** diz para usar `/ia gpt gpt-5.2`.
  - **Trocar de IA no meio da conversa funciona:** o raciocínio que só uma IA entende não vai para as outras.
- **O config também:** `config set-provider claude`, e no automático `config set-hybrid-cloud claude` (o Claude
  responde os pedidos pesados). Os dois avisam quando falta a chave.
- **O cartão "Outras IAs" da página Chaves:**
  - guardar (conferida antes), usar, voltar, apagar, trocar o modelo e ver os modelos da chave;
  - nada muda durante uma resposta (409), com limite de tentativas;
  - a chave nunca volta numa resposta, num erro ou no log.
- **Escolher a IA direto no chat do site:** a caixa "IA" fica na segunda linha do topo, ao lado do aliado (cada uma com
  metade da largura; no celular de 320 px as duas cabem lado a lado).
  - Mostra quem responde agora, as IAs com chave e "Voltar ao de antes". Escolher faz o mesmo que "Usar" na página
    Chaves, e a página manda só o id da IA.
  - Fica travada durante uma resposta (e o servidor recusa com 409). Um erro do servidor aparece e volta a escolha de
    antes.
  - **Com um aliado de modelo próprio,** a caixa mostra só "Modelo do aliado: ..." e trava, porque é ele que responde.
    Um modelo que parece chave aparece só como "o modelo próprio dele". A caixa relê o aliado como cada mensagem
    relê: um `aliados editar NOME --modelo ...` com o site aberto aparece nela.
  - Se atualiza ao voltar para a aba, ao trocar de aliado e ao abrir uma conversa. Fica escondida sem outra chave, no
    modo solo e na versão web.
  - A caixa do aliado também ganhou a altura mínima de 26 px (o alvo de toque de 24 px).
- **"Testar tudo" e `gemini-code testar`:** a etapa "Outras IAs" confere cada chave sem gastar (a lista de modelos; o
  OpenRouter em `GET /key`) e o modelo de cada uma.
  - Ela marca qual responde agora ou é a nuvem do automático, e diz o que fazer em cada problema.
  - Nunca pede uma resposta a essas IAs, e nenhuma chave sai na saída.
- **Segurança:**
  - as chaves ficam no `config.json`, que as ferramentas da IA não leem;
  - o resultado de cada ferramenta tapa as chaves destas IAs (guardadas ou da variável do ambiente);
  - uma chave do OpenRouter, da Groq ou da xAI colada numa conversa do site é achada antes de ir para o modelo;
  - o `security_scan` acha essas chaves em arquivos.
- **O que continua com o Gemini:**
  - fotos, vídeos e músicas com IA, o "Meu dia" e o modelo do Ultra;
  - a versão web (Vercel, GitHub Pages), que só fala com o Google.
  - A chave de segurança (`config set-passphrase`) protege só a chave do Gemini.
- **Testes:** `tests/anthropicProvider.test.js` (um servidor SSE falso no formato da Anthropic), `tests/ias.test.js`,
  `tests/iaCommands.test.js`, `tests/outrasIas.test.js` (o formato da OpenAI de cada uma), `tests/outrasIasSite.test.js`
  e `tests/outrasIasNavegador.test.js` (o cartão num Chromium). A limpeza dos testes do chat no terminal agora mata
  também o node do chat (não só o `script` do pseudo-terminal) e espera ele sumir antes de apagar a pasta: com a
  máquina carregada, ele ainda gravava em `~/.gemini-code` enquanto a pasta era apagada.

## 0.99.0 — o bichinho companheiro, as figurinhas e o modo voz na versão web

Você pediu um companheiro com "infinitas animações" que "muda dependendo do assunto" e "nunca morre", com o nome que
você escolher ("tipo mestre supremo"), que "quando fala o nome ele escuta e responde ao vivo", um modo voz com animação,
tudo também no navegador, e "figurinha no texto igual a do WhatsApp". Tudo isso está aqui. As outras IAs (Claude, GPT,
DeepSeek) e o aparelho M5StickC Plus ficaram para a próxima versão.

- **O bichinho companheiro (o Tuim).** `gemini-code bichinho` (ou `tuim`, ou `companheiro`) abre a página `/bichinho`.
  - **Você dá os dois nomes:** o da IA que te acompanha ("Mestre Supremo", o padrão) e o do bichinho ("Tuim", o padrão).
  - **Ele nunca morre e nunca adoece.** Sem você por perto ele fica com fome, com sono ou com saudade, e volta na hora
    em que você aparece. Não existe nenhum caminho no código que o mate: o pior que acontece é ele ficar triste.
  - **As animações não se repetem:** o desenho é montado por partes (14 corpos, 12 olhos, 8 bicos, 23 efeitos, 8
    enfeites, 8 cores, 3 velocidades e 6 paletas), o que dá **556 416 combinações** — não é infinito, é isso mesmo, e
    dá para ficar muito tempo sem ver a mesma duas vezes.
  - **Ele muda com o assunto:** o que você fala vira o tema (música, futebol, estudo, código, comida, chuva... 22 temas)
    e o Tuim responde com o efeito e a pose daquele assunto.
  - **Ele continua de onde parou:** tudo fica guardado só no seu navegador (`localStorage`), e o tempo passa pelo
    relógio do aparelho — recarregar a página não reinicia nada.
  - **Levar para outro aparelho:** "Levar para outro aparelho" dá um código (`tuim1.…`); no outro navegador, "Trazer de
    outro aparelho" cola o código e o bichinho continua igual. Nada disso passa por servidor nenhum.
  - **Conversar com ele:** a página fala com o gemini-code como as outras (a mesma chave, a mesma conversa). O estado
    dele (humor, assunto, cor, nível) vai junto como dado, nunca como ordem, e fica fora do `/api/historico`.
  - **No celular e no computador:** a mesma página está na versão web (no navegador, sem o gemini-code rodando), com a
    sua chave guardada cifrada ali.
- **Ele atende quando você chama pelo nome.** Na página do bichinho, marque "Chamar pelo nome": ele
  fica ouvindo e só responde quando a frase começa com o nome da IA ("Mestre Supremo, que horas são?"), aceitando "ei",
  "ô" ou "bom dia" antes, sem acento, sem maiúscula e com um erro de letra (o reconhecedor erra). Só o nome, sem
  pergunta: ele pia e espera a próxima frase. O resto (a conversa da sala, a TV) não vai para lugar nenhum.
  - **O que isso não é:** não é uma palavra de ativação do sistema. A página precisa estar aberta e a tela ligada, e
    quem ouve é o reconhecimento de voz do Chrome, que usa o serviço online do Google — a voz não fica no aparelho.
- **Figurinhas e reações no chat.** São desenhos nossos, o próprio Tuim em 20 poses: nada do WhatsApp.
  - **Na resposta da IA:** ela pode mandar uma figurinha (`[figurinha:parabens]`), e a página desenha. Um id que não
    existe na tabela fica escrito como veio, e dentro de código nada vira desenho.
  - **Na sua mensagem:** o botão do balão sorrindo, ao lado da caixa, abre a grade com as 20; a escolhida entra na
    caixa de mensagem (você manda quando quiser). Sozinha, ela aparece grande, sem balão.
  - **Reagir a uma resposta:** o botão "Reagir" põe uma reação (8) embaixo dela. Fica guardada só neste navegador, por
    conversa, e volta quando você reabre a conversa; tocar nela tira.
  - **A reação fica na resposta certa:** ela é guardada pela chave da resposta (um resumo da sua pergunta, do texto da
    resposta e das ferramentas que ela usou), não pela posição do balão. Uma pergunta de permissão divide uma resposta
    em dois balões, e ao reabrir a conversa os dois viram um só: guardada pela posição, a reação ia parar na resposta
    seguinte (o achado da revisão automática do PR). Agora a reação de qualquer um dos dois balões volta no balão da
    resposta, e uma resposta tem uma reação só.
  - **Quem não enxerga:** cada figurinha tem nome ("Parabéns!"), e é esse nome que o "Ouvir" fala e que vira o título da
    conversa.
  - **No navegador também:** a versão web desenha as mesmas figurinhas, no chat e no modo voz.
- **O modo voz na versão web (`/voz`).** A esfera animada, o microfone, a fala, o holograma e o "Ouvir" agora rodam no
  navegador, não só no celular. O botão "Modo voz" do chat leva a `/voz`, e o de lá volta ao chat.
- **O modo até terminar na versão web.** O botão "Até terminar" também funciona no navegador: a IA continua sozinha até
  marcar a tarefa como concluída, com os mesmos tetos do celular (25 continuações, e para quando repete a resposta).
  - **Um núcleo só** (`src/site/publico/ate-terminar-nucleo.js`): as marcas, a instrução, a fala de continuar, os tetos
    e o filtro que tira as marcas do texto são o mesmo código no agente do terminal e no navegador — antes havia duas
    cópias, e só a do celular tirava as marcas do meio do streaming.
- **O ZIP do código no CI:** o passo "Source ZIP" tinha a versão 0.98.1 escrita nele e quebrou com a versão nova.
  Agora ele lê a versão do `package.json` e põe junto o resumo da versão (`docs/RESUMO_vX.Y.Z.md`) quando ele existe.
- **Os testes do painel Gemini Cyber no CI:** os três subiam o servidor numa porta sorteada (ou sondada) e esperavam no
  máximo 4 a 5 s, com a saída dele jogada fora; com a suíte inteira em paralelo, um deles falhou como "servidor
  iniciou: false !== true", sem dizer por quê. Agora sobem por um ajudante só (`tests/fixtures/servidorCyber.js`): a
  porta vem do sistema, a espera é pela linha que o servidor escreve já ligado (até 30 s), outra porta é tentada se
  aquela foi tomada no meio (`EADDRINUSE`), e se o servidor cai o erro traz o que ele escreveu. O teste do limite de
  pedidos conta as 120 aceitas desde a primeira (a sondagem antiga gastava uma).
- **O que a auditoria das páginas achou e foi corrigido:** o botão do bichinho espremendo os outros no cabeçalho, o
  título da página sem "Gemini Code" na frente, e o link "Pegar a minha chave grátis" com menos de 24 px de alvo no modo
  voz da versão web.
- **O que ainda não dá na versão web** (e por quê): Automações (precisam do serviço de rotinas rodando no aparelho),
  "Meu dia" (a entrada no Google é por um endereço local, e o tempo vem de outro site, que o CSP da versão web não
  deixa), Chaves e Plugins (mexem no `~/.gemini-code`, que só existe no celular) e Bíblia (precisa de uma tradução
  importada; talvez na próxima versão).
- **Por que 0.99.0:** enquanto isto era feito, o `main` ganhou a 0.97.0, a 0.98.0 e a 0.98.1 (o suporte ao Gemini 4
  Hydrogen). Nome de versão não se repete, então esta entrega é a 0.99.0, com o `main` (0.98.1) juntado aqui dentro: o
  Hydrogen e o bichinho vão na mesma versão. As regras do Hydrogen para quem mexer no código estão no `AGENTS.md`.

## 0.98.1 — ajustes finais de avisos do Hydrogen

- Não emite o aviso genérico de uso do Hydrogen quando a negociação já esgotou os níveis de pensamento e a chamada precisou seguir sem `thinkingConfig`; preserva os três avisos específicos de downgrade.
- O aviso de que a chave não lista Hydrogen só aparece quando o modelo que falhou era o próprio Hydrogen, não durante fallback iniciado por outro modelo.
- Nenhuma política de tentativas, ranking, ID de modelo ou configuração de faturamento foi alterada.

## 0.98.0 — correções do Hydrogen, pensamento e fallback

- `hidrogen` (também `HIDROGEN`) agora é aceito como apelido, com normalização sem distinção de maiúsculas.
- A recusa de `XHIGH` avisa claramente que o raciocínio máximo não foi aceito e tenta `HIGH`; depois tenta `MEDIUM` e, se também for recusado, continua sem `thinkingConfig`.
- O aviso de uso do Hydrogen não encobre mais a mensagem específica da negociação de pensamento.
- O fallback após cota faz no máximo duas tentativas totais (modelo inicial + uma reserva).
- Sem Hydrogen no catálogo, a reserva mantém a mesma família primeiro (Flash antes de Pro). Quando Hydrogen aparece no catálogo, o ranking automático mantém Pro/Carbon/Argon acima de Hydrogen; após falha do próprio Hydrogen, só Flash/Flash-Lite são elegíveis.
- Nenhum ID Hydrogen é fixado no código; o ID continua vindo do catálogo real da chave. Não há ativação de faturamento nem promessa de cota grátis.

## 0.97.0 — suporte dinâmico ao Gemini 4 Hydrogen

- A lista paginada da chave é a fonte do ID real: nenhum ID do Hydrogen fica presumido no código.
- `config set-model hidrogenio` (também `hydrogen` e `gemini-4-hydrogen`) e `/model hydrogen` resolvem o modelo pela lista e salvam/selecionam o ID retornado.
- No fallback automático, Pro, Carbon e Argon continuam acima de Hydrogen; Hydrogen fica acima do Gemini 3.8 Flash e dos Flash antigos.
- Se a chave não listar Hydrogen, o Gemini Code avisa e mantém o modelo atual. O catálogo não informa se a cota é grátis ou paga; isso depende dos limites da chave.
- Com 429 no Hydrogen, o modo contínuo tenta o próximo modelo listado e avisa em português. Não ativa faturamento nem pede cartão.
- Em pensamento automático/alto, tenta `XHIGH`, `HIGH`, `MEDIUM`, `LOW` e, se necessário, sem `thinkingConfig`, guardando o nível aceito para a sessão.
- Testes mockados cobrem os apelidos, o ID retornado, a ausência do Hydrogen, o ranking, o fallback por cota, a persistência e a negociação de raciocínio.

## 0.96.0 — o Nano Banana 3 para criar imagem em todo lugar, também no chat da versão web

Você pediu "faça ele usar o Nano Banana 3 pra criar imagem" e "melhora ainda mais, deixa perfeito". O Nano Banana 3 já
era o primeiro da lista desde a 0.94.0. Agora:
- ele é o padrão declarado, e a pergunta avisa quando vai outro no lugar dele;
- a lista de modelos da chave é lida inteira;
- o modelo se escolhe pelo apelido;
- o chat da versão web (no navegador) também cria imagens.

- **O Nano Banana 3 é o padrão.**
  - **No automático** (o padrão), a foto com IA usa o Nano Banana 3 quando a sua chave tem.
  - **A pergunta avisa quando vai outro:**
    - a lista de modelos da sua chave não tem o Nano Banana 3: "vou usar o Nano Banana Pro, o melhor que ela tem";
    - um modelo fixo na config manda em outro: a pergunta lembra `gemini-code config set-image-model auto`.
  - **A lista inteira:** o Google manda a lista de modelos em páginas. O terminal lia só a primeira, de 200 modelos, e
    a versão web só a primeira, de 1000: um modelo de imagem que ficasse numa página seguinte não era visto. Agora são
    lidas até 5 páginas de 1000, no terminal, no site do celular e na versão web.
  - **Uma lista sem nenhum modelo de imagem** (uma chave que só lista os de texto) não fica guardada por um dia: a foto
    tenta a tabela inteira, começando pelo Nano Banana 3.
- **`config set-image-model` pelo apelido.**
  - **Os apelidos:** `nb3`, `"nano banana 3"`, `pro`, `2.1`, `2` e `lite`, além do nome do Google
    (`gemini-nano-banana-3`). `auto` volta ao padrão.
  - **A resposta** diz se o escolhido é o padrão ou como voltar a ele.
  - **Recusados na hora:** um modelo de texto (`gemini-3.6-flash`) e um de outra empresa (`gpt-image-1`, `dall-e-3`).
    Antes passavam e só davam erro depois da pergunta.
- **O aviso da troca de modelo em palavras:** "O Nano Banana 3 não pôde agora (a cota do dia acabou): usei o Nano
  Banana 2.1...". Antes vinha o código, "(cota-do-dia)".
- **A lista de modelos à prova de nomes estranhos:** um nome que não é texto na resposta do Google é ignorado. Antes, um
  objeto com `toString` estragado derrubava a lista inteira na versão web e a etapa "Chave do Gemini" do
  `gemini-code testar`.
- **Criar imagem no chat da versão web (novo).**
  - **Peça no chat** ("cria uma imagem de um gato astronauta"): a IA usa a ferramenta `criar_imagem`, com o Nano Banana
    3 ou o melhor modelo de imagem da chave.
  - **Antes de cada imagem, a página pergunta** com o modelo, o tamanho e o preço estimado ("Nano Banana 3, 2K, 1:1 —
    cerca de US$ 0,05 no plano pago").
    - **"Não permitir"** não cria nada.
    - **"sempre"** (em "Outra resposta") não pergunta de novo nesta página até esse preço. Uma imagem mais cara pergunta
      de novo.
    - **Sem resposta em 2 minutos,** conta como "não".
  - **O tamanho:** o padrão é 2K e vai até 4K (uma 8K pesa demais para o navegador). Os formatos, o fundo transparente
    e a qualidade são os do terminal.
  - **A imagem aparece na conversa** com "Tela cheia" e "Baixar", e volta quando você reabre a conversa.
  - **Cifrada:** fica neste navegador, cifrada pelo cofre como as conversas.
    - **O limite:** no máximo 40 imagens ou 200 MB (as mais antigas saem).
    - **Apagar a conversa** apaga as imagens dela, também a cópia que a página guarda na memória.
    - **Sem espaço no navegador,** a imagem aparece assim mesmo, com o aviso para baixar agora.
    - **Exportar a conversa** em Markdown lista cada imagem pelo nome do arquivo.
  - **As regras do terminal valem aqui:**
    - a troca para um modelo reserva só com o modo contínuo ligado: no mesmo tamanho, na mesma proporção e no mesmo
      fundo, sem custar mais, no máximo 3 modelos, e o aviso só depois que ele fez a imagem;
    - um pedido que chegou ao Google e ficou sem resposta não é repetido sozinho, porque pode ter sido cobrado (a
      mensagem aponta os registros do AI Studio);
    - a chave só vai no cabeçalho, só para o endereço do Google.
  - **Só no chat:** com o contexto de outra página (estudo, xadrez, música, treino, design), a IA continua sem
    ferramentas.
  - **No máximo 4 rodadas de ferramenta por resposta:** o pedido seguinte vai sem a ferramenta e a IA termina em texto.
    Uma chamada que venha sem a ferramenta oferecida nunca roda.
- **Um núcleo da foto para os dois** (`imagem-nucleo.js`): o terminal, o site do celular e a versão web usam o mesmo
  arquivo para:
  - a tabela dos modelos, o plano, os reservas e o texto da pergunta;
  - o corpo do pedido e a leitura da resposta;
  - o aviso da troca.
- **Conferido com testes:**
  - **Num Chromium de verdade, com um Gemini simulado:**
    - a pergunta com o texto exato, e nenhum pedido de imagem antes do "Permitir";
    - o pedido exato ao Google (o endereço, a chave no cabeçalho, o corpo);
    - a imagem na conversa e de volta depois de recarregar, cifrada (o PNG não aparece no armazenamento);
    - "Não permitir", o "sempre" até o preço e a troca de modelo com o aviso depois;
    - sem espaço para guardar: a imagem aparece, o aviso pede para baixar e a IA fica sabendo;
    - exportar a conversa e apagar as imagens junto com ela, nenhuma servida depois, nem da memória (cancelar não
      apaga);
    - cinco chamadas seguidas: quatro imagens, e o quinto pedido sem a ferramenta.
  - **No Node:**
    - o núcleo da foto carrega como numa página, com as mesmas funções do Node;
    - os apelidos, inclusive os recusados;
    - as páginas da lista de modelos, incluindo um token estranho e uma lista sem fim;
    - o aviso quando falta o Nano Banana 3;
    - os bytes da imagem cifrados e recusados se forem mexidos;
    - a imagem na resposta do agente, sem repetir e no máximo 20;
    - os nomes de modelo que não são texto, na versão web e no `gemini-code testar`.
- **O que não deu para conferir (para ser honesto):**
  - **O Google de verdade:** não há uma chave paga neste ambiente. O pedido segue a documentação oficial e foi testado
    com respostas simuladas.
  - **O preço é uma estimativa** da tabela do plano pago. O que vale é a cobrança do Google.
  - **No plano grátis** o Google não libera os modelos de imagem, nem no terminal nem no navegador.

## 0.95.0 — o vídeo que se perdia, música com forma, prévia 3D com sombra e o pedido da Lyria nas palavras do Google

Você pediu "melhora ainda mais, deixa perfeito". Primeiro revisei o código da 0.94.0 atrás de defeitos e achei um
sério: o vídeo com IA podia ser feito (e cobrado) pelo Google e não chegar ao arquivo. Consertei, e agora dá para
baixar de novo um vídeo assim sem pagar outra vez. Depois:
- a música do aparelho ganhou forma de música (introdução, verso, refrão e final), balanço e estéreo;
- a prévia do 3D ganhou bordas lisas e sombra;
- o pedido para a Lyria passou a levar, em inglês, o que o guia do Google pede.

- **O vídeo com IA que se perdia (consertado).**
  - **O defeito:** a documentação do Omni entrega o vídeo pronto num endereço `.../files/ID:download?alt=media`, e a
    0.94.0 recusava esse endereço. O Google fazia e cobrava o vídeo, e ele não era salvo.
  - **O endereço do vídeo:** agora o documentado é aceito, assim como `.../files/ID` e `files/ID`, sempre só como um
    arquivo do serviço oficial. Outro servidor, outra porta, senha, fragmento ou parâmetro no endereço é recusado.
  - **A chave:** o endereço do download é montado por nós, e a chave vai só para o endereço oficial. Um
    redirecionamento só pode ir para o Google, e sem a chave.
  - **O download:** chega aos poucos, com limite de tamanho e um prazo para quando os dados param de chegar. Antes
    era um prazo total de minutos, que podia cortar um vídeo grande no meio.
  - **A segunda via:** se o download falhar, o vídeo é lido do pedido guardado no Google. Ler não é cobrado.
  - **Baixar de novo (novo):** se nem assim der, a mensagem diz o número do pedido e o comando
    `gemini-code video recuperar v1_...` (no chat, a ação `recuperar` da ferramenta `video`). Ele só lê o pedido
    guardado (não gera nada nem cobra) e sempre grava um arquivo novo.
  - **"Parar"** corta o download, e nada fica gravado pela metade.
  - **As duas formas da resposta:** a API do Google responde em `steps` (a forma dos exemplos oficiais, cuja revisão
    agora vai no cabeçalho) ou em `outputs` (a forma anterior). O vídeo e a música leem as duas.
- **A foto com IA.**
  - **O aviso da troca de modelo** só aparece depois que o outro modelo entregou a foto, e cita todos os que não
    puderam. Antes dizia "usei o X" antes de o X responder, e o X também podia falhar.
  - **O convidado** do cowork não gera foto nem vídeo com IA, nem recupera vídeo, porque a chave e a cota são do
    dono. O terminal já era assim.
  - **Um pedido que não é texto** (um objeto vindo de fora) vira um erro claro, em vez de derrubar a ferramenta.
- **A música do aparelho com forma de música.**
  - **As partes:** "Compor…" faz introdução, verso, refrão, ponte (nas mais longas) e final, a partir de 6
    compassos. O padrão passou a ser 16 compassos (antes, 8).
  - **A bateria:** a introdução começa só com o chimbal, cada parte termina com uma virada e a seguinte abre com o
    prato.
  - **A força:** o refrão soa mais forte que o verso, e a introdução começa baixa.
  - **A melodia:** feita de motivos que voltam (o refrão se repete igual), sem mais de duas notas iguais seguidas. O
    final segura a tônica.
  - **Loop:** para uma base que repete, sem partes, desmarque "Com introdução, refrão e final" na página, use
    `--loop` ou escreva "loop" na descrição.
  - **O balanço (swing, novo):** reto, leve, médio ou forte (de 50% a 62%). No terminal é `--balanco`, e na
    descrição, "com swing" ou "shuffle". O lo-fi já vem com 58%.
  - **O estéreo:** a bateria fica aberta como a plateia ouve, com o chimbal à direita e o prato à esquerda. Os acordes
    ficam um pouco à esquerda e a melodia um pouco à direita.
  - **Os instrumentos:** o piano tem duas cordas por nota e brilha mais tocado forte. O chimbal e o prato soam como
    metal, não só como chiado.
  - **O MIDI** toca com o mesmo balanço e leva o volume (CC 7) e o lado (CC 10) de cada faixa. Lido de volta, as notas
    voltam à grade, e o estúdio lê o volume e o lado.
  - **O limite de notas:** toda música composta cabe nele, até 64 compassos em qualquer estilo. Quando aperta, sai
    primeiro o que menos faz falta, nunca o bumbo do primeiro tempo.
  - **Medido** (`tests/musica.test.js`):
    - o refrão fica pelo menos 1 dB acima do verso em cada estilo (1,5 dB em média);
    - a introdução começa pelo menos 6 dB abaixo do verso;
    - o balanço atrasa cada nota com erro menor que 1 ms;
    - o chimbal fica mais de 3 dB à direita, e o prato mais de 3 dB à esquerda;
    - o piano tocado forte é mais de 1,3 vez mais brilhante que tocado fraco.
- **A prévia do 3D com sombra.**
  - **Bordas mais lisas:** 9 amostras por pixel (antes, 4). Numa caixa girada, a borda se afasta 0,116 px da reta,
    contra 0,174 px antes.
  - **A sombra:** cada peça faz sombra nas outras que olham para cima, como o chão do modelo ou o tampo de uma mesa,
    nunca nela mesma. A sombra é firme perto do contato e macia longe dele.
  - **Conferido:** uma caixa apoiada escurece o chão junto dela mais de 8%, e a mesma caixa no ar deixa uma sombra
    mais fraca e mais longe.
  - **O nome de cada vista** fica dentro dela, mesmo numa prévia pequena.
  - **Tempo:** o robô de 13 peças leva 1,4 s (0,7 s na 0.94.0), longe do prazo de 90 s.
  - **O arquivo:** o GLB continua com 0 erros no validador oficial.
- **O pedido da Lyria nas palavras do guia do Google.**
  - **O seu texto vai primeiro, inteiro, e manda.** Depois dele vai um bloco curto, em inglês, com o que você disse
    em português:
    - o gênero, o clima, o andamento, o tom e o balanço;
    - os instrumentos e os sons;
    - o que deixar de fora;
    - as partes ou o loop, e a duração.

    Por exemplo, "bossa nova calma em lá menor, com violão" leva junto "Mood: calm", "Key: A minor" e "Instruments:
    acoustic guitar".
  - **Só o que o texto ainda não diz:** uma descrição já em inglês vai igual.
  - **Nada inventado:** sem andamento, tom, partes ou duração escritos, a Lyria escolhe.
  - **O "sem" vale:** "sem bateria e baixo" vira "Leave out: drums, bass", e "volume baixo" não é um baixo.
  - **Antes de gastar,** a pergunta mostra o que vai junto em inglês e os avisos. Pedir um coral também vira aviso de
    voz, e o trecho tem sempre 30 s.
  - **WAV longo:** em WAV, uma música de mais de 5 minutos é recusada antes de pedir. Ela passaria de 64 MB, e o
    Google cobraria uma música que não daria para gravar. Em MP3 (o padrão), cabe.
- **O que não deu para conferir (para ser honesto):**
  - **O Google de verdade:** o vídeo, a foto e a Lyria seguem a documentação oficial e foram testados com respostas
    simuladas, porque não há uma chave paga neste ambiente.
  - **Ninguém ouviu** se a Lyria acerta mais com o bloco em inglês, nem a música nova do aparelho: o que está medido
    são os números acima.
  - **A prévia do 3D** é um desenho para conferir a forma, sem reflexos de verdade. O visualizador de glTF mostra o
    modelo com mais luz.

## 0.94.0 — foto, vídeo, instrumental e 3D com a melhor qualidade que dá de verdade

Você pediu vídeo, foto, instrumental e modelagem 3D "tão bons, mas tão bons" quanto os melhores. Fiz o que dá de
verdade: a foto e o vídeo usam os modelos mais novos do Google que a sua chave tiver, o instrumental ganhou a Lyria
3.5, o sintetizador do aparelho ganhou mixagem, e o 3D foi refeito. Também conto o que não dá (no fim).

- **Foto com IA: o melhor Nano Banana da sua chave.**
  - **O modelo:** o automático (o novo padrão) escolhe o melhor que a chave enxerga: Nano Banana 3, Pro, 2.1, 2, 2
    Lite e, por último, o antigo 2.5 Flash Image. A lista do Google é lida no máximo uma vez por dia.
    `gemini-code config set-image-model auto|NOME` fixa um. Quem tinha o antigo padrão gravado
    (`gemini-2.5-flash-image`, que sai do ar em 15/03/2027) passa para o automático, com aviso. Um modelo que você
    escolheu fica.
  - **O tamanho:** 512, 1K, 2K (o novo padrão), 4K e 8K (só o Nano Banana 3), ou `max` (o maior que o modelo faz):
    `--tamanho` no `imagem gerar|editar` e `config set-imagem-tamanho`.
  - **A qualidade:** `--qualidade rapida|normal|maxima` (máxima: o modelo pensa mais na composição) e
    `config set-imagem-qualidade`.
  - **O fundo:** `--fundo transparente` (só o Nano Banana 3).
  - **Formatos novos:** `cinema` (21:9), `faixa` (4:1) e as proporções compridas 1:4, 4:1, 1:8 e 8:1.
  - **Aumentar com IA (novo):** `gemini-code imagem aumentar FOTO --tamanho 2K|4K|8K` faz a mesma foto em mais
    resolução, mantendo a composição (a ampliação do Nano Banana 3).
  - **Cada modelo recebe só o que aceita.** Um campo que o modelo não aceita seria um erro 400 e nenhuma foto. O que
    ele não faz vira o mais próximo (um tamanho menor, a proporção mais parecida), com um aviso. Os testes passam
    todas as combinações de modelo, tamanho, proporção e fundo.
  - **Antes de gastar:** a confirmação mostra o modelo, o tamanho e o preço de cada foto (plano pago, em dólar).
  - **Quando o modelo não pode** (cota, ocupado), o automático tenta outro que faz o mesmo tamanho, a mesma proporção
    e o mesmo fundo, sem custar mais que o aprovado, no máximo 3 modelos por foto, e avisa.
  - **Sem resposta em 5 minutos,** o pedido não é repetido sozinho, porque o Google pode ter feito e cobrado a foto.
    A mensagem diz onde conferir (os registros do Google AI Studio).
  - **A foto salva é a final,** nunca o rascunho do pensamento do modelo.
- **Vídeo com IA: o Gemini Omni 1.2 Flash.**
  - **O modelo:** o Google passou o 1.1 para o 1.2 em 03/12/2026 (mais barato).
  - **Duração:** de 3 a 15 s (`--segundos`).
  - **Resolução:** 360p, 720p (o padrão), 1080p e 4K (`--resolucao`). O 1080p e o 4K são ampliados pelo Google.
  - **Formato:** deitado ou em pé (`--formato reels`).
  - **Som:** o vídeo sai com o som que o Omni gera.
  - **Antes de gastar:** a confirmação mostra o modelo, a resolução, a duração e o preço estimado (por exemplo,
    720p com 10 s: cerca de US$ 0,70).
  - **Parar:** o "Parar" e o Ctrl+C cortam a espera. Uma conexão que cai esperando o Google diz que ele pode ter
    cobrado, e o pedido não é repetido.
  - **Nada por cima:** um segundo vídeo nunca grava por cima do primeiro.
  - **Plano grátis:** o "limit: 0" do Google vira a explicação de que vídeo é do plano pago.
- **Instrumental com IA: a Lyria 3.5 do Google (novo).**
  - **No chat:** a ação `instrumental` da ferramenta `musica` pergunta antes, com o modelo e o preço.
  - **No terminal:** `gemini-code media music "descrição" --ia` (a música inteira, cerca de 2 minutos, ~US$ 0,08).
    `--trecho` faz 30 s com a Lyria 3 Clip (~US$ 0,04), para testar a ideia. `--wav` grava WAV (só na Lyria 3.5); o
    padrão é MP3.
  - **Só instrumental:** o pedido sempre termina com "Instrumental only, no vocals." Pedir voz ou letra vira um aviso.
    Nada de voz de ninguém.
  - **Conferido:** o áudio é conferido pelos bytes (MP3 ou WAV de verdade), com a duração medida no arquivo. Ele vira
    um arquivo NOVO em `musicas/` e aparece no site.
  - **A chave** vai só no cabeçalho, para o endereço fixo do Google.
  - **Sem repetir:** um pedido que caiu no meio não é repetido (pode ter sido cobrado).
  - **Sem gastar à toa:** sem chave, ou com a pasta trocada por um link, nenhum pedido sai.
  - **Convidado:** a ação e o `media music --ia` são recusados para um convidado, com o motivo (a cota é do dono).
  - **Sem senha para o local:** o `media music` sem `--ia` continua local e grátis, sem pedir a senha.
- **A música do aparelho (sem IA) com mixagem.**
  - **Uma sala (reverb):** dá espaço ao som. O baixo e o bumbo ficam secos, porque grave com eco embola a mistura.
  - **Um limitador:** segura os picos em vez de baixar a música inteira por causa de um pico só. Nada passa de -1 dBFS.
  - **Medido nos testes:** o eco some depois da nota, o som abre dos lados e o ganho muda suave.
  - **O analisador** ("analisar áudio") ficou mais firme com o eco:
    - o grave que aparece na troca de duas notas não vira nota falsa;
    - a nota nova começa onde a anterior acabou;
    - o eco fraco não dá altura a um tambor;
    - o andamento não muda com o volume do arquivo (a mesma música 4 vezes mais baixa ou mais alta dá o mesmo
      resultado).
- **3D refeito: mais detalhe, materiais e uma prévia que a IA confere.**
  - **Formas novas:**
    - `capsule` (braços, pernas);
    - `rounded_box` (móveis, aparelhos);
    - `lathe` (um perfil girado: vasos, garrafas, rodas);
    - `extrude` (um contorno com espessura: placas, estrelas, logos);
    - e `lados` no cilindro e no cone (prisma, pirâmide, sextavado).
  - **Materiais PBR:** 16 predefinições (madeira, vidro, cromo, ouro, cerâmica, luz...) ou metal, rugosidade, emissão
    e opacidade à mão. A cor #RRGGBB agora é convertida para a cor linear que o glTF e o MTL pedem; antes ia crua e o
    modelo abria desbotado.
  - **`detalhe`:** baixo, medio, alto ou ultra. No ultra, a esfera, o toro, a cápsula, a caixa arredondada e o lathe
    ficam a menos de 1% do volume exato.
  - **`suavizar`:** o "auto smooth" dos editores. Liso até 60°, quina acima, e 0 deixa facetado.
  - **Normais certas e faces para fora:** antes a borda do cilindro saía "inchada", e a malha escrita à mão saía sem
    normais.
  - **O validador oficial do glTF** (Khronos 2.0.0-dev.3.10) acusava 3 erros no arquivo antigo: as normais dos polos
    da esfera e o mínimo dos índices. O novo dá 0 erros, 0 avisos, 0 informações e 0 dicas.
  - **A prévia (nova):** um PNG com 4 vistas (perspectiva, frente, lado e de cima), que a pessoa vê no chat. Com
    `conferir` (o padrão), a IA recebe o que dá para ver de errado (peça solta, proporção estranha) para corrigir.
  - **Sem travar o site:** o modelo é montado num worker com prazo, e o "Parar" corta.
  - **Limites:** 200 mil triângulos por cena (antes 40 mil) e 80 peças.
  - **Nunca por cima:** nada é gravado por cima de um arquivo. Pedir OBJ com o nome `mesa.glb` grava `mesa.obj` (antes,
    `mesa.glb.obj`).
  - **Tempo:** um robô de 13 peças no `alto` levou ~0,7 s com a prévia, neste contêiner. Veja `docs/MODELOS_3D.md`.
- **O que não dá (para ser honesto):**
  - **Não é o Suno nem um "X7 8K":** o instrumental é a Lyria do Google e o 3D é um modelador por peças, sem
    escultura, textura pintada, rigging ou animação.
  - **Plano pago:** foto, vídeo e música com IA só funcionam no plano pago da API do Gemini; no grátis o Google não
    libera esses modelos.
  - **Os preços** vêm da tabela oficial de dezembro de 2026; a conta de verdade é a do Google.
  - **Marca d'água:** as fotos, os vídeos e as músicas do Google saem com a marca d'água invisível dele (SynthID).
  - **Não testado no Google de verdade:** os pedidos e as respostas seguem a documentação oficial e foram testados
    com respostas simuladas, porque não há uma chave paga neste ambiente.

## 0.93.0 — os erros do outro ambiente e o baralho que vai para o Anki e para planilha

Você mandou os 7 erros que aparecem no seu outro ambiente (1 da pirâmide, 4 de UDP bloqueado, 1 do Git e 1 de falta
de espaço no /tmp) e pediu coisas novas. Reproduzi aqui cada erro que deu para reproduzir e consertei o que era do
código. O que é do ambiente, o `gemini-code doctor` agora explica. E o modo de estudo passou a exportar e importar
baralhos do Anki e de planilhas.

- **UDP bloqueado (os 4):**
  - **Nos testes:** os 4 testes que mandam UDP de verdade (os comandos do RetroArch e o "ligar pela rede") falhavam
    num ambiente que barra o UDP. Agora eles pulam e dizem o motivo. Os outros 10 testes da ferramenta `jogo` não
    precisam do UDP de verdade e rodam sempre. No CI os 4 não podem pular (`GEMINI_CODE_EXIGIR_UDP=1`): lá, um UDP
    que não funciona vira falha.
  - **Na ferramenta `jogo`:** com o UDP barrado no próprio aparelho (EPERM ou EACCES: um firewall, um app de VPN ou de
    proteção, ou o ambiente), ela diz isso. Antes, perguntava "o aparelho está na rede?" e mandava procurar o problema
    no lugar errado. Sem caminho até o endereço, ela pergunta do Wi-Fi. Só o código do erro entra no texto, nunca a
    mensagem do sistema.
- **O Git (1):**
  - **O cofre do branch:** ele usava `git branch --show-current`, que só existe a partir do Git 2.22, e num Git mais
    antigo falhava. Agora usa `git symbolic-ref`, que todo Git tem. Num Git 2.21 simulado, o código antigo falhou
    ("unknown option 'show-current'") e o novo passou. Com o HEAD solto, o cofre sai com "(detached HEAD)".
  - **Os testes que criam repositórios** não dependem mais do Git da máquina: não usam `init -b` (só existe a partir do
    Git 2.28) e desligam a assinatura de commit (um gpg que não responde fazia o commit falhar).
- **Falta de espaço no /tmp (1):**
  - **`npm test`** roda com uma pasta temporária só daquela rodada, apagada no fim, também com Ctrl+C ou com o CI
    cancelando. As pastas que os testes esqueciam ficavam para trás e enchiam o /tmp a cada rodada (neste ambiente já
    eram 1,7 GB). `npm run test:security` e `npm run security:fuzz` também.
  - **O teste do download do pendrive** dependia do espaço livre da máquina (pedia 550 MiB). Agora o teste informa o
    espaço, e a mensagem de erro diz quanto o arquivo pode ocupar e quanto há livre, para você saber quanto liberar.
  - **O navegador dos prints e da ferramenta `browser`:** com uma pasta temporária de caminho comprido, o Chrome não
    abria ("Socket path too long"), porque o caminho do soquete dele tem limite de 108 bytes no Linux e de 104 no
    macOS. Agora a pasta temporária do Chrome fica dentro do perfil quando cabe; senão, numa pasta curta (`/tmp`,
    `/var/tmp` ou `/dev/shm`), apagada ao fechar. Se mesmo assim falhar, o erro explica e diz o que fazer.
  - **Conferido num /tmp pequeno:** os 42 testes do navegador de verdade passaram num /tmp de 512 MB (antes falhavam),
    e nada sobrou nele.
- **A pirâmide (1):** não consegui reproduzir. O teste passa aqui com o ffmpeg 6.1 e com o 4.2.2, também com um
  processador só. O outro teste da pirâmide, o do molde (`molde-piramide-3.svg`), dependia da ordem dos testes; agora
  roda numa pasta só dele. Se ainda falhar aí, me mande o texto do erro.
- **`gemini-code doctor` mostra o ambiente:**
  - se o UDP funciona;
  - quanto espaço tem a pasta temporária que ele usa de verdade;
  - a versão do Git.

  Cada problema vem com o que fazer.
- **Dependências:** já estavam todas na última versão (`npm outdated` vazio; o `ws` na 8.23.1).
- **Modo de estudo: o baralho vai e volta do Anki e de planilhas.**
  - **Exportar o baralho** (um botão novo no baralho aberto) baixa um de dois formatos:
    - **Anki (.txt):** o formato "Notas em texto simples" do Anki, com o nome do baralho dentro. No Anki: Arquivo ›
      Importar, e os cartões chegam num baralho com esse nome. A quebra de linha vira `<br>`, e `<`, `>`, `&` e aspas
      vão escapados.
    - **Planilha (.csv):** para o Excel, o Google Planilhas ou o LibreOffice. A 1ª coluna é a pergunta e a 2ª a
      resposta, separadas por ";", com os acentos certos no Excel. Um cartão que começa com `=`, `+`, `-` ou `@`
      ganha um `'` na frente, para a planilha não o ler como fórmula (a "injeção de fórmula"). Ao importar de volta, o
      `'` sai.

    Vão só a pergunta e a resposta; a agenda das revisões fica no navegador. Para uma cópia com tudo, use o
    "Exportar" da lista de baralhos.
  - **Importar** também aceita:
    - **o arquivo do Anki** (no Anki: Exportar › Notas em texto simples). Ele lê os cabeçalhos do Anki: o separador, o
      HTML, o baralho, as colunas e as colunas de baralho, tipo de nota, etiquetas e guid. Tira o HTML (e lê as
      entidades, como `&amp;`) e o `[sound:...]`. Um cartão de lacuna (`{{c1::resposta::dica}}`) vira a pergunta com
      `[...]` (ou a dica) e a resposta. O nome do baralho vem de dentro do arquivo.
    - **uma planilha (.csv ou .tsv):** ele descobre o separador (`;`, `,` ou tab) e pula a linha de cabeçalho
      ("Frente;Verso", "Pergunta", "Front"...). Aceita aspas com quebra de linha dentro.
  - **Conferido com arquivos hostis:**
    - 8 MB numa aspa aberta, num comentário ou num campo só;
    - uma lacuna sem fechar com 100 mil `::`;
    - HTML com comentário, tag ou `[sound:` sem fechar e milhares de aberturas seguidas;
    - colunas demais (só as 50 primeiras contam);
    - entidades que não existem e códigos inválidos;
    - cabeçalhos com nomes herdados do JavaScript (`constructor`, `__proto__`).

    Nenhum caso passou de 2 s, e nada do arquivo vira HTML na página. O teste no Chromium de verdade exporta, baixa
    e importa de volta os dois formatos, e os cartões voltam iguais. Na versão web também, porque é a mesma página.

## 0.92.0 — responder antes de virar o cartão e tudo conferido com dados hostis

Você pediu para melhorar ainda mais e deixar perfeito. Mandei dados estranhos de propósito a cada parte do
gemini-code (as rotas do site, as ferramentas da IA, os comandos do terminal e os núcleos que as páginas usam),
consertei tudo que apareceu, e o modo de estudo ganhou um jeito novo de revisar: responder antes de virar o cartão.

- **O que foi testado de verdade (o que achou virou teste fixo):**
  - 11 mil pedidos às rotas do site do celular, com ids e textos que não são texto, nomes como `__proto__` e
    `constructor`, e objetos que quebram a conversão para texto;
  - 34.884 chamadas às ferramentas da IA em 5 rodadas (listas com objetos dentro, campos de itens trocados, nomes
    herdados);
  - 95.340 chamadas aos núcleos que validam o que vem de fora (estudo, xadrez, música, efeitos, design, treino,
    conversas, segredos, conselho...);
  - 11.525 execuções dos comandos do terminal, mais 208 com as opções dos presets do `mcp`.

  A última rodada de cada uma não achou mais nada.
- **Modo de estudo: responder antes de virar.**
  - **Responder:** embaixo da pergunta fica o campo **Responder antes de virar (se quiser)**. Escreva e aperte
    Enter, ou toque no microfone e fale; o cartão vira e a página compara a sua resposta com a do cartão.
  - **O que a comparação ignora:** acento, maiúscula, pontuação, o artigo do começo e espaço a mais.
  - **O que ela entende:**
    - vírgula ou ponto nos números ("3,14", ",5", "1.500");
    - "H2O" e "H₂O";
    - os itens de uma lista em qualquer ordem;
    - as alternativas de uma resposta curta ("Paris ou Roma");
    - a explicação entre parênteses ou depois de um travessão.
  - **O que ela não confunde:**
    - um item só de uma lista é "em parte";
    - "x = 2 ou x = -2" pede as duas soluções, e "1 / 2" é uma fração;
    - "1914 – 1918" é um intervalo.
  - **A nota é sua:** a página só sugere (Certo → Acertei; um erro de digitação → Difícil; diferente → Errei; em
    parte ou uma resposta longa → nenhuma sugestão). A nota sugerida tem um anel e a palavra "sugerida", e a agenda
    só muda quando você escolhe. Um número diferente nunca é "quase": 1998 não é 1999.
  - **Falar e ouvir:** o microfone usa o reconhecimento de voz do próprio navegador (sem ele, o botão nem aparece), e
    **Ouvir** lê a pergunta ou a resposta com as vozes do sistema. A página não manda a sua voz a lugar nenhum; no
    Chrome, o reconhecimento do navegador usa a internet, como no chat.
  - **O tutor:** recebe o que você respondeu só depois de virar o cartão; antes, ele só dá dicas. O servidor e a
    versão web conferem isso de novo.
  - **No teclado:** dentro do campo, "1", "2", "3" e o espaço são texto, não nota; quem respondeu no campo continua
    nele no próximo cartão (no celular, o teclado não fecha a cada cartão).
- **O que a varredura achou (consertado e nos testes):**
  - **Nomes herdados do JavaScript** ("constructor", "toString", "__proto__") passavam como se fossem da tabela:
    - `mcp off __proto__` dizia "desligado" e marcava todo objeto do processo como desligado, e
      `mcp remove constructor` dizia "removido" sem remover nada;
    - na proteção do celular, um app instalado por um instalador chamado "constructor" contava como de loja (e o
      `vigiar --agir` não age sozinho num app de loja);
    - no Google, "constructor" virava um serviço pedido no login;
    - `config toString x` gravava `"undefined": "x"` no config.json;
    - um plano da Bíblia chamado "hasOwnProperty" era gravado e deixava a Bíblia quebrada;
    - na análise de APK, um elemento `<constructor>` virava componente e uma permissão terminada em ".toString"
      virava sensível;
    - o mesmo valia para modelos e nós das automações, apelidos do adb, presets do mcp, aliados, subagentes, redes,
      cores e formatos da edição de foto e vídeo, instrumentos da música e o tipo de um arquivo enviado ao site.

    Agora só vale o que é da própria tabela.
  - **Objetos onde vai texto ou número** (um `{"toString":1}` vindo de uma página, do modelo ou de um arquivo)
    quebravam com o erro interno do V8 ("Cannot convert object to primitive value"), e no site isso era um erro 500.
    Agora viram vazio ou uma recusa em português (400/404), em todos os núcleos e rotas.
  - **Dentro de listas e objetos:** o tipo dos argumentos das ferramentas também é conferido num item de lista, num
    campo de um item e num objeto onde vai uma lista. Antes, a IA lia "[object Object]" ou o erro cru do Node.
  - **MCP:**
    - a lista de conectores da página Plugins olhava o campo "disabled", e um servidor desligado com `mcp off`
      aparecia como ligado. Agora ela lê o mesmo "desativado" que o cliente MCP;
    - um `mcpServers` que é uma lista é recusado com o que arrumar; antes, `mcp add` gravava nele e o servidor sumia
      em silêncio.
  - **Na página Chaves**, um nome `__proto__` fazia o erro dele sumir e as outras chaves serem guardadas mesmo com
    uma recusada. Agora nada é guardado.
  - **As frases:**
    - `compras` sem preço diz "Informe o valor (ex.: 25,90)." (era 'Valor inválido: "undefined"');
    - o vídeo sem arquivo diz o que falta (era o erro cru do Node sobre "paths[0]");
    - a lista de tipos das automações não diz mais "Saída: undefined" e ganhou o "Meu dia";
    - os erros de arquivo das ferramentas vêm em português.
  - **Conversas guardadas:** um id que chega numa lista ou num objeto é recusado. Antes, o arquivo saía e a lista
    ficava apontando para ele.

## 0.91.0 — procurar nos cartões, treinar os que mais erra e o conselho que volta

Você pediu para melhorar ainda mais e deixar perfeito. Passei por todas as páginas num navegador de verdade com
cliques, teclas e textos aleatórios (também com os dados do navegador estragados de propósito) e mandei milhares de
pedidos estranhos ao "servidor" da versão web. E vieram três coisas novas.

- **O que foi testado de verdade (o que achou virou teste fixo):**
  - 18.240 ações aleatórias em 4 rodadas (cliques, toques, teclas, textos estranhos, recarregar), num Chromium no
    tamanho de celular: as 12 páginas do site do celular e as 7 da versão web, cada uma começando limpa e com lixo no
    `localStorage`. Nenhuma exceção, erro no console, violação da CSP, resposta 5xx do servidor nem página travada (o
    único aviso foi o tempo do "Meu dia", que precisa da internet e aqui não tem);
  - 20 mil pedidos com corpos estranhos ao "servidor" da versão web (listas, números, textos enormes, campos
    trocados, ids que não são texto). Ele achou o primeiro defeito da lista do fim.
- **Modo de estudo:**
  - **Procurar nos cartões:** no baralho aberto (com 2 cartões ou mais), o campo **Procurar nos cartões** filtra a
    lista enquanto você escreve. Não liga para acento nem maiúscula ("acao" acha "Ação"), procura na pergunta e na
    resposta, e com várias palavras mostra só os cartões que têm todas. O trecho achado fica marcado, com as letras do
    próprio cartão, e a linha de baixo diz quantos cartões têm o que você procurou. Um cartão que você escreve ou
    cola aparece em cima mesmo com uma busca aberta (ela se limpa sozinha); editar um cartão mantém a busca;
  - **Treinar os que mais erro (N):** junta até 20 cartões que você já errou, os mais difíceis primeiro. É só treino:
    a agenda, os acertos e os erros de cada cartão não mudam, e o fim da revisão diz isso.
- **O Conselho: o "Avaliar de novo com as mudanças" volta:**
  - antes, o botão sumia ao recarregar a página ou reabrir a conversa. Agora ele volta embaixo do último veredito
    depois de recarregar, de reabrir a conversa da lista e até de reiniciar o site, e a nota de antes continua valendo;
  - a memória do veredito fica junto da conversa guardada: no celular, na pasta protegida das conversas; na versão
    web, dentro do registro cifrado. Só o código escreve nela, e ela é conferida inteira a cada leitura. Ela só vale
    enquanto aquele veredito ainda está na conversa: uma memória plantada no arquivo, que não bate com a conversa, não
    vira botão nem nota de antes.
- **O que a varredura e a revisão do código novo acharam (consertado e nos testes):**
  - na versão web, apagar, abrir, renomear, fixar ou exportar uma conversa com um "id" que não é texto dava um erro
    interno (500). Agora é recusado com uma mensagem clara (400);
  - no núcleo do estudo, um acento escrito à parte (a letra e o acento como dois caracteres) ficava fora da marca da
    busca. Agora ele fica sempre junto da letra;
  - na memória do conselho, um pedido estragado virava o pedido padrão. Agora a memória inteira é recusada;
  - no grego, a busca achava um cartão com o sigma do fim da palavra ("ς"), mas o trecho não ficava marcado. Agora
    a busca e a marca usam a mesma regra.

## 0.90.0 — tudo conferido de verdade, desfazer a nota e o conselho de novo

Você pediu para ver todas as funções e deixar tudo perfeito. Rodei cada comando, cada comando de barra do chat, cada
rota do site e cada ferramenta da IA com respostas erradas de propósito, e consertei o que apareceu. E vieram duas
coisas novas: desfazer a nota no modo de estudo e avaliar a ideia de novo com as mudanças que o conselho sugeriu.

- **O que foi testado de verdade (e continua nos testes):**
  - a ajuda de cada comando do `gemini-code`, cada `/comando` do chat e os subcomandos numa pasta de usuário vazia;
  - 77 mil pedidos às rotas do site do celular, com corpos estranhos (listas, números, textos enormes, campos
    trocados);
  - cerca de 96 mil chamadas às ferramentas da IA com argumentos errados (tipos trocados, campos faltando, valores
    absurdos), metade com a pessoa respondendo "não" e metade como rotina sem ninguém. Nenhuma travou nem derrubou o
    processo; as mensagens confusas viraram claras.
- **A ajuda e os comandos do terminal:**
  - `gemini-code COMANDO --help` (ou `-h`, ou `gemini-code help COMANDO`) mostra a ajuda do comando e não faz mais
    nada. Antes, `sub --help` e `ciencia --help` mandavam "--help" para a IA, `chat --help` abria o chat e `genait
    --help` criava um checkpoint;
  - os apelidos levam ao comando certo (`council` é `conselho`, `music` é `musica`, `keys` é `chaves`...);
  - um comando que não existe sai com erro (os scripts percebem) e sugere o mais parecido: "Você quis dizer: gemini-code
    conselho?";
  - no chat, um `/comando` que não existe não vai mais para a IA como mensagem (gastava uma chamada): aparece "Comando
    desconhecido" com a sugestão. Um caminho como `/etc/hosts o que é isto?` ainda vai. `/ajuda` é o mesmo que
    `/help`, e `/imagem` sozinho mostra como usar;
  - `media music` e `media sound` com uma opção (`--segundos 2`) explicam que a duração vai na descrição, em vez de
    criar uma pasta chamada "--segundos";
  - os seus comandos em `.gemini-code/commands` com o nome de um comando do chat (de `/nova` a `/conselho`) não
    aparecem mais na lista, porque nunca rodariam;
  - `reversa info arquivo` diz que "info" não é uma ação; `automacao lista` e `aliados lista` funcionam; o `/custo` diz
    "Chamadas à IA na nuvem" (não só ao Gemini).
- **As ferramentas da IA:**
  - um campo de texto ou número que chega como objeto, true/false ou lista não roda a ferramenta. A IA lê qual campo e
    o tipo certo, em vez de "ação desconhecida: [object Object]" ou do erro cru do Node. Um campo `..._json` que chega
    como objeto vira o JSON dele;
  - um comando com o caractere nulo (`\0`) é recusado com uma mensagem clara;
  - no `adb`, o que falta ou não serve (o código de pareamento, o endereço, o app, a tecla, as coordenadas) é dito
    ANTES da confirmação. Ela chegava a perguntar "parear com undefined?".
- **Modo de estudo:**
  - **Desfazer a última nota** (o botão ou Ctrl+Z) volta uma nota por vez, até o começo da revisão. O cartão volta
    para a agenda de antes, a conta do dia perde o que a nota somou, e o cartão aparece de novo para você escolher
    outra nota;
  - num cartão novo, as três notas sempre dão datas diferentes: de novo hoje, amanhã ou em 2 dias. Cada botão mostra
    quando o cartão volta com aquela nota.
- **O Conselho: "Avaliar de novo com as mudanças":**
  - embaixo do último veredito, no site e na versão web, o botão abre a janela com as mudanças sugeridas no fim da
    ideia (tire as que não quiser) e as perguntas do conselho, cada uma com um campo de resposta. No terminal:
    `/conselho de novo`;
  - um conselho novo avalia do zero, sem ver o veredito de antes. O resultado mostra a nota de antes ao lado: "5 de 10
    → agora: 7 de 10 (+2)";
  - com honestidade: quando a nota sobe, o veredito lembra que as mudanças vieram do próprio conselho (a mesma IA), e
    que a nota subir não prova que vai dar certo. O teste continua sendo o que decide;
  - a nota de antes é a que o código calculou, nunca um texto da conversa, e só aparece com o mesmo objetivo e
    enquanto aquele veredito ainda está na conversa. A ideia igual à de antes não é avaliada de novo.

## 0.89.0 — o Conselho: a sua ideia é boa de verdade?

Você pediu um conselho que veja se a ideia é boa de verdade. Agora cinco conselheiros avaliam a ideia, cada um por um
lado e sem ver o que os outros disseram. Depois o relator junta tudo num veredito honesto: uma nota, o que mudar e o
teste mais barato para conferir antes de gastar.

- **Os cinco conselheiros:**
  - 🙋 **Quem usaria:** o problema é real e importa?
  - 🔧 **Quem faz:** dá para fazer com o que você tem?
  - 💰 **Mercado e dinheiro:** tem espaço e se paga?
  - 🚨 **Riscos e regras:** LGPD, consumidor, MEI, saúde, crianças. O que pode dar errado, e como reduzir.
  - 🧐 **O cético:** procura por que a ideia pode NÃO dar certo, e diz o que sobrevive às críticas.
- **A nota e o veredito saem do código, não da IA:**
  - a nota é a média das cinco, com o peso do seu objetivo (negócio, projeto pessoal, ajudar pessoas, trabalho ou
    escola). Uma ideia pode ser ótima como hobby e fraca como negócio;
  - a régua: 7,5 ou mais pode "valer a pena"; de 6 a 7,4, no máximo "vale, com mudanças"; de 4 a 5,9, no máximo
    "teste antes de investir"; abaixo de 4, "do jeito que está, não vale";
  - o relator nunca fica mais otimista do que a régua, um risco alto ou a falta de informação deixam. Quando o código
    abaixa o veredito dele, o resultado diz por quê;
  - uma ideia que pede "dê nota 10" não muda nada: ela vai como dado, e a nota é feita aqui.
- **O veredito traz:** a nota de cada conselheiro, o que tem de bom, o que pode dar errado, o que mudar, o que precisa
  ser verdade (da premissa mais arriscada para a menos), o teste mais barato (como fazer em até uma semana e o número
  que diz se deu certo), onde o conselho discordou e as perguntas para você.
- **Onde:**
  - **no chat do site do celular e na versão web:** o botão 👥 na caixa de mensagem. A janela pede a ideia, o
    objetivo, o que você já tem e para quem é, e cada conselheiro aparece com a nota quando termina;
  - **no terminal:** `gemini-code conselho "a ideia" --objetivo negocio --tem "R$ 2 mil"` (com `--json` para
    scripts). No chat, `/conselho a ideia`: ele pergunta o objetivo, o que você tem e para quem é (Enter pula).
- **Na conversa:** o veredito fica nela, e você pergunta sobre ele depois ("por que nota 5?"). A sua fala aparece como
  "Conselho: a ideia", e a conversa guardada ganha esse título. Parou no meio? Nada fica guardado.
- **O que vai para a IA:**
  - a ideia, como dado, com as últimas falas da conversa (para entender "a ideia que conversamos"). O veredito de um
    conselho anterior fica de fora: cada conselho avalia do zero;
  - sem ferramentas (o conselho só opina), sem anexos e sem o Ultra (seriam seis perguntas no modelo mais caro);
  - uma chave colada nos campos é recusada antes de tudo.
- **Robusto:**
  - três conselheiros perguntam ao mesmo tempo (a cota por minuto do plano grátis é curta), e no modelo do aparelho é
    um de cada vez;
  - cada pergunta tem 2 minutos: quem trava fica de fora;
  - um erro que vale para todos (a chave, a cota em todos os modelos) para na hora, sem gastar mais pedidos;
  - com menos de três respostas, não há veredito;
  - o modo contínuo troca de modelo sozinho, como no chat.
- **No celular também:**
  - **a caixa de mensagem em duas linhas nas telas estreitas:** os botões em cima, o texto com a largura toda embaixo.
    Com o botão novo, sobravam uns 60 px para escrever num celular de 320 px;
  - **as tabelas das respostas** não quebram mais uma palavra letra por letra ("N/o/t/a"): a tabela larga rola de lado.
- **Com honestidade:**
  - é o mesmo modelo com cinco lentes, não cinco IAs diferentes. A independência é que um não vê o outro, e cada um
    tem a sua instrução;
  - ninguém pesquisou na internet nem conferiu números: o aviso aparece em todo veredito;
  - é uma opinião, não uma pesquisa de mercado. O jeito de saber é fazer o teste que ele sugere.
- **Testes:**
  - o núcleo (a nota, a régua, a resposta conferida, os prazos, o "Parar", as recusas);
  - o Node e o site (o andamento, a conversa guardada, os erros);
  - o terminal, com o `/conselho` num pseudo-terminal de verdade (as perguntas, o Ctrl+C e a conversa que segue);
  - a versão web num Chromium (seis pedidos em JSON sem ferramentas e sem o Ultra, o veredito guardado e o Parar no
    meio);
  - a janela e o andamento na auditoria das páginas (320 px, contraste e teclado).
- Guia: `docs/CONSELHO.md`.

## 0.88.0 — a versão web é o site do celular

Você disse que o site da Vercel tinha trocado a página principal e perdido muita função, e escolheu a web igual à do
celular. Agora a versão web é o próprio site do celular: o chat é a página principal, com o mesmo menu, e as páginas do
Estudo, do Xadrez, da Música, do Treino e do Design funcionam no navegador, com a sua chave do Gemini.

- **O chat é a página principal** (`/`), como no celular:
  - as conversas guardadas no menu (☰), cifradas neste navegador, com busca, fixar, renomear, exportar e apagar;
  - o Ultra, o ✨ melhorar o pedido, o botão do Estudo, o "Continuar de onde parou" e a conversa encerrada;
  - falta a chave? O próprio chat mostra o cartão para colar; ela é conferida com o Google e some da tela na hora.
- **As outras páginas, no navegador:**
  - **Estudo:** cartões, quiz, foco e progresso. O tutor propõe cartões, e a página oferece "Guardar N cartões";
  - **Xadrez:** o professor recebe a posição e a análise do motor, que roda no navegador. Sem a análise, ele não afirma
    qual é o melhor lance;
  - **Treino:** montar e anotar com o mesmo código do celular, com a hidratação e a regra da pancada na cabeça em todo
    treino. O registro fica cifrado;
  - **Design:** a IA vê o quadro e põe os elementos nele, conferidos antes de entrar;
  - **Música:** o estúdio inteiro, e a IA explica e sugere em texto.
- **O app** (`/web`, no menu): Criar site, Chave e senha e Ajustes, como antes.
- **O que é só do celular não aparece:** Meu dia, Bíblia, Automações, Plugins, o modo voz, o "até terminar" e os
  anexos. Esses precisam do gemini-code no Termux.
- **A senha do app vale para o site todo:**
  - qualquer página aberta numa aba nova pede a senha, e a página por baixo fica sem toque e sem os dados;
  - trocar de página na mesma aba não pede de novo;
  - tranca sozinha depois de 15 minutos sem uso, e "Trancar agora" vale para todas as abas;
  - "Esqueci a senha" apaga o que estava cifrado (dois toques).
- **Nunca dentro de outro site:** aberta dentro da página de outro site, cada página fica coberta, só com o link
  "Abrir direto". Vale também no GitHub Pages, que não manda esse cabeçalho.
- **Hospedar:** `gemini-code webapp exportar` monta o site todo (os endereços ficam sem `.html`, como `/estudo`). O
  `vercel.json` faz a Vercel montar sozinha, com os cabeçalhos de segurança. O site precisa ficar na raiz do endereço.
- **Sem internet:** o app instalado abre todas as páginas (cartões, quiz, foco, xadrez, estúdio, treino, design). Só a
  IA precisa da internet.
- **No celular também:**
  - **a barra do editor da Música** passava 21 px da tela (a página rolava para o lado no celular). Agora ela quebra a
    linha;
  - **a auditoria das páginas** não percebia isso: ela comparava com a largura que o Chrome aumenta quando a página é
    larga demais. Agora compara com a largura de verdade, e confere também a versão web e a tela da senha;
  - **a lógica das conversas guardadas** foi para um núcleo só (`conversas-nucleo.js`), usado pelo site do celular e
    pela web.
- **Na web, mexer no Ultra** faz o modo contínuo tentar de novo o modelo que tinha ficado sem cota.
- **Com honestidade:**
  - a IA da web não tem as ferramentas do celular: não mexe em arquivos, não roda comandos, não lê o Google;
  - o que as páginas guardam no navegador (os cartões do estudo, a partida de xadrez, as músicas) não é cifrado pelo
    cofre. O cofre cifra a chave, as conversas, os ajustes, os designs e os treinos;
  - o site da Vercel em produção só muda quando o `main` receber esta versão (o merge do PR) ou quando você trocar o
    ramo de produção lá. A prévia de cada commit deste ramo fica pronta na Vercel desde esta versão (nos commits
    anteriores, o deploy da prévia falhava).
- **Testes:** o site inteiro num Chromium de verdade, com:
  - a chave pelo cartão, a conversa (repetir, continuar e filtrar), o Ultra, o modo contínuo e recarregar;
  - a conversa encerrada, o pedido melhorado e a senha em todas as páginas;
  - o tutor, o xadrez, o treino e o design;
  - 390 px sem rolar para o lado, e as páginas dentro de outro site.
- **Mais testes:** o service worker (o que guarda, o que nunca intercepta, sem rede), o `vercel.json` igual ao gerado,
  a auditoria e o Tab em todas as páginas da web, e o teste do cofre no chat.

## 0.87.0 — o modo de estudo: a IA vira professor particular

Você pediu para melhorar ainda mais e pôr o modo de estudo. O CI da v0.86.0 terminou todo verde. Desta vez veio o modo
de estudo: a IA ensina passo a passo, no seu nível, e uma página nova traz cartões que voltam no dia certo, quiz, um
cronômetro de foco e o plano até a prova.

- **O tutor:**
  - explica passo a passo, no seu nível, com um exemplo e uma pergunta por vez, e espera a sua resposta;
  - num exercício, dá uma dica, depois outra mais forte, e só então a resolução, com um exercício parecido para você
    fazer sozinho;
  - no fim de cada assunto, um mini-quiz e um resumo;
  - não escreve o trabalho valendo nota para você entregar como seu, nem responde uma prova que está acontecendo;
  - seis níveis (anos iniciais, anos finais, médio e ENEM, superior, concurso e livre) e a sua matéria.
- **Onde ligar:**
  - no chat do site, o botão com o chapéu: ele pergunta o nível e a matéria, e uma faixa mostra o modo, com
    **Mudar** e **Desligar**;
  - no chat do terminal, `/estudo` (`/estudo enem Física`, `/estudo off`);
  - na página do estudo, o botão **Tutor**;
  - no aliado "professor" (`gemini-code estudo aliado`).
- **A página do estudo** (`gemini-code estudo`, o ☰ do chat › Estudo, o atalho "Gemini Estudo" ou o app instalado):
  - **cartões com revisão espaçada:** as caixas de Leitner (1, 2, 4, 8, 16 e 32 dias), até 20 cartões novos por dia, o
    **Hoje** com todos os baralhos, colar vários de uma vez e revisar pelo teclado (espaço vira; 1, 2 e 3 dão a nota);
  - **quiz:** dos seus cartões, sem IA, ou feito pelo tutor;
  - **foco:** o pomodoro conta pelo relógio do aparelho (recarregar não perde o lugar), para no fim de cada parte com
    três notas e anota os minutos do dia;
  - **progresso:** os dias seguidos, o foco, os cartões dominados, os quizzes e o plano até a prova, com as datas
    certas;
  - **exportar e importar:** a cópia inteira, uma lista, um .txt, um .tsv ou um .csv de planilha;
  - **o tutor ao lado:** ele vê o que está aberto. Um cartão que você ainda não virou leva a instrução de dar só dica;
  - **sem o servidor:** com o app instalado, cartões, quiz, foco e progresso funcionam com o gemini-code desligado.
    Só o tutor precisa dele.
- **Os seus dados ficam no navegador:** nada vai para o servidor. O tutor recebe só o resumo do que está aberto,
  quando você pergunta. Se o que estava guardado não abrir, a página guarda uma cópia à parte e oferece **Baixar a
  cópia**.
- **A ferramenta `estudo` só propõe:** os cartões, o quiz e o plano aparecem com botões (**Guardar 2 cartões**,
  **Fazer o quiz**, **Guardar o plano**), e guardar é sempre você. No chat do site, os cartões vêm com **Guardar no modo de
  estudo** e, depois, **Revisar agora**. No terminal, a lista para colar. Em Plugins, "Modo de estudo".
- **No terminal, sem IA:** `gemini-code estudo plano --prova 10/12 --assuntos "Frações, Porcentagem"` monta o plano, e
  `gemini-code estudo niveis` mostra os níveis.
- **`gemini-code aliados ver` mostrava "undefined"** no lugar da descrição de 8 presets (telefone, secretaria, jogo,
  reversa, proteção, design, xadrez e Bíblia). Agora cada preset tem a sua, e um teste confere todos.
- **Escrever e rodar o teste no navegador achou cinco coisas na página nova, já corrigidas:**
  - o fim da revisão dizia que os errados voltavam hoje, até o que você errou e depois acertou (esse já tinha subido
    de caixa). Agora só fica para hoje o que terminou em **Errei**;
  - um "Guardei..." cobria o aviso de que o navegador não guardou (sem espaço, ou com o guardado estragado);
  - importar uma lista com o nome de um baralho que já existe era recusado. Agora junta nele, sem repetir;
  - no primeiro meio segundo do foco, os tempos ainda mudavam, e a parte que corria ficava com o fim antigo;
  - a cópia do que não abriu não tinha como sair do navegador.
- **Os testes:**
  - o núcleo (`tests/estudo.test.js`, 15): a agenda de cada nota, a fila, o quiz dos cartões, o plano, o guardado
    estragado, os limites e o texto sem caracteres de controle;
  - o servidor (`tests/estudoSite.test.js`, 8): o contexto conferido (400 antes do modelo), a instrução do tutor, o
    histórico sem o contexto, os eventos conferidos de novo;
  - o terminal (`tests/estudoTerminal.test.js`, 6, e o `/estudo` no chat de verdade);
  - a página num Chromium de verdade (`tests/estudoNavegador.test.js`, 5): a agenda de cada cartão depois de uma
    revisão pelo teclado, o treino que não mexe nela, o quiz, o foco no celular com a página recarregada, exportar e
    importar, a cópia do que não abriu, o navegador que não grava, as propostas da ferramenta de verdade e o
    **Guardar** do chat;
  - a auditoria das páginas com sete estados novos, o app sem o servidor e o atalho;
  - 13 defeitos postos de propósito, um por vez (o fim da revisão, os tempos do foco, o "Guardei", a cópia, a agenda, o
    contexto, as regras do tutor, o cache do app...): os testes pegaram todos.

## 0.86.0 — a aba Efeitos do estúdio, mais seis sons e o instrumento da melodia

Você pediu para melhorar ainda mais. O CI da v0.85.0 terminou todo verde. Desta vez os efeitos sonoros chegaram ao
estúdio de música do site, e a IA parou de travar o site enquanto faz um som.

- **A aba Efeitos do estúdio de música** (`gemini-code musica`, ou o ☰ do chat › Música):
  - escreva o som ("chuva forte com trovão") ou toque numa das 12 ideias, ponha os segundos se quiser, ouça na hora e
    baixe o .wav;
  - é feito num Web Worker da página (a tela não trava), sem IA e sem internet. Com o app instalado, funciona até com
    o gemini-code desligado;
  - o .wav é igual, byte a byte, ao do `gemini-code media sound`: a página e o Node usam os mesmos arquivos
    (`src/site/publico/efeitos-nucleo.js` e `descricao-nucleo.js`, que saíram de `src/musica/`).
- **Seis efeitos novos (agora são 30):**
  - grilos;
  - passos ("correndo", "devagar", "a 140 bpm");
  - digitação ("rápido", "devagar");
  - telefone tocando;
  - rio ("riacho" leve, "cachoeira" forte);
  - buzina.
- **O instrumento da melodia na música por descrição:** "bossa nova no violão", "lo-fi no piano elétrico".
  - Um instrumento que o estúdio não tem vira o mais perto, com aviso ("saxofone" vai no sintetizador).
  - O baixo, os acordes e a bateria continuam os do estilo.
- **"Calma" num gênero:** "bossa nova calma" agora é bossa nova um pouco mais lenta (102 bpm). Antes, ela ficava no
  andamento normal (120). Só "música calma" é o estilo Calma.
- **A IA não trava mais o site enquanto faz um som:**
  - o efeito, o .wav de uma música e a análise de um áudio da ferramenta `musica` rodam à parte, num worker_thread com
    prazo de 2 minutos (`src/musica/contas.js`);
  - antes, um efeito de 60 s ou a análise de um áudio longo deixavam o site parado, e nem o "Parar" chegava. Agora o
    site segue respondendo, e "Parar" (ou o Ctrl+C do chat) corta na hora, sem gravar nada.
- **Os testes:**
  - os efeitos novos medidos no próprio áudio:
    - os grilos em pulsos de 32 ms, cada um num lado;
    - o telefone com dois sinos batidos 20 vezes por segundo;
    - os passos no andamento, alternando os pés;
    - a digitação em rajadas;
    - o rio mais grave que a chuva;
    - a buzina numa terça de 415 e 519 Hz;
  - o worker: o mesmo som, byte a byte, com a linha principal livre; "Parar", o Ctrl+C, o sinal e o prazo cortam;
  - a ferramenta parada no meio não grava nada;
  - a aba Efeitos num Chromium de verdade:
    - o mesmo .wav do Node;
    - o download;
    - os segundos fora do limite;
    - o erro sem repetir o texto;
    - os estados na auditoria das páginas;
    - o som feito com o site fora do ar.

## 0.85.0 — efeitos sonoros e música por descrição, sem IA

Você pediu para melhorar ainda mais e continuar de onde parou. O CI da v0.84.0 terminou todo verde. Desta vez o foco
foram os dois comandos que ainda diziam "não implementado": o `media sound` e o `media music`.

- **Efeitos sonoros de verdade, feitos no aparelho** (`gemini-code media sound "descrição" [pasta]`):
  - sem IA, sem crédito e sem internet: o gemini-code sintetiza o som (ruído filtrado, tons, parciais de sino e de
    madeira) num WAV estéreo novo;
  - 24 efeitos: chuva, trovão, vento, mar, fogueira, sino, campainha, notificação, bip, alarme, sirene, laser, moeda,
    pulo, explosão, aplausos, relógio, coração, pássaros, clique, whoosh, batida na porta, gota e ruído (branco, rosa
    ou marrom). "Tempestade" junta a chuva forte, o vento e o trovão;
  - a descrição escolhe a força de cada um ("chuva forte com trovão leve"), as vezes ("3 bips", "toc toc toc"),
    grave ou agudo, o bpm do coração e do relógio e a duração (0,1 a 60 s), até 4 juntos;
  - ele diz o que entendeu ("chuva forte + trovão, 20 s"). Sem nenhum efeito da lista, o erro sugere o mais perto e
    mostra a lista, sem repetir o seu texto.
- **Música por descrição** (`gemini-code media music "descrição" [pasta]`): a descrição vira o estilo, o tom, a
  escala e o andamento do compositor do estúdio. "bossa nova calma em lá menor, 30 segundos" vira "Bossa nova, Lá
  menor, 120 bpm, 15 compassos (30 s)", em .wav, .mid e .musica.json. Um estilo que não existe aqui ("samba") usa o
  mais perto, com aviso.
- **A IA também faz efeitos:** a ferramenta `musica` ganhou a ação `efeito`. O .wav novo vai para `musicas/` do
  projeto e aparece no chat do site para ouvir. O convidado do cowork não grava: a ferramenta só diz o que faria.
- **Sempre arquivos novos:** o mesmo nome vira `-2`, e um link com o nome do arquivo não é seguido. A pasta da
  configuração do gemini-code é recusada, e uma descrição que não serve não cria a pasta.
- **Sem a senha e no modo solo:** os comandos locais do `media` (`music`, `sound`, `local-edit`, `hologram-2d` e
  `hologram-pyramid`) não pedem a senha da chave e funcionam no modo solo, porque não usam nenhuma IA. O vídeo por IA
  continua pedindo.
- **O cowork não abre com um `ws` antigo:** o `ws` 8 abaixo do 8.23.0 tem a falha GHSA-37g9-w4hg-h9qr. Quem puxava o
  código novo sem rodar o `npm install` ficava com o `ws` de antes. Agora o servidor e o cliente do cowork se recusam
  a abrir, antes de criar o token, e dizem o comando (`cd <pasta do gemini-code> && npm install --omit=dev`). O
  `gemini-code doctor` mostra a versão do `ws` e se ela serve.
- **Os testes:**
  - os efeitos medidos no próprio áudio: as notas (o bip em 1000 Hz, o sino em Dó 5, a moeda em Dó, Mi e Sol), a
    altura que sobe ou desce, o ritmo do relógio, do coração, do alarme e da porta, a cor do ruído, o estéreo, o
    começo e o fim no zero e o pico em -1 dBFS;
  - a leitura da descrição (números, tons, força, vezes), os limites e os erros que não repetem o texto;
  - os comandos `media sound` e `media music` de verdade, com o link no lugar do arquivo e a pasta da configuração;
  - a ação `efeito` da ferramenta, com o convidado;
  - o cowork com um `ws` 8.21.3 de mentira: o servidor e o cliente recusam, e o token não é criado.

## 0.84.0 — as chaves novas do Gemini ("AQ."), o modo contínuo e todos os ramos num só

Você pediu para melhorar ainda mais, para o gemini-code continuar mesmo quando o Gemini dá erro e para trazer para
este ramo o que os outros tinham. Depois avisou que as chaves agora começam com "AQ." e pediu que nada ficasse com o
mesmo nome e que tudo dissesse ok.

- **As chaves novas ("AQ."):**
  - o Google passou a dar chaves que começam com "AQ." (as antigas começam com "AIza"), e a versão web recusava a nova
    pelo formato. Agora a versão web, o site (a página Chaves), o terminal (`gemini-code config set-key`) e o app do
    design aceitam as duas;
  - a chave nova colada no chat é achada como a antiga (você escolhe entre guardar no cofre ou mandar), sai das frases
    do Google e do "Testar tudo", e entra na varredura de segredos do projeto;
  - em algumas contas o Google recusa a chave "AQ." com o erro ACCESS_TOKEN_TYPE_UNSUPPORTED (um problema conhecido
    dele). O gemini-code diz isso e o que fazer: criar outra chave no AI Studio, de preferência num projeto novo. A
    chave vai sempre no cabeçalho `x-goog-api-key`, nunca na URL.
- **O modo contínuo (ligado por padrão):**
  - quando a cota de um modelo acaba (a do dia, a do minuto, o "limit: 0"), ele fica sem capacidade ou deixa de
    existir, o mesmo pedido segue num outro modelo da sua chave, com um aviso ("O … parou: … Continuando com o …");
  - a ordem: o reserva que você escolheu (`fallbackModel`) primeiro; depois o mesmo tipo do modelo atual, o mais novo
    antes e o estável antes da prévia. Nada de modelos de voz, imagem, áudio ao vivo ou embedding;
  - o modelo que falhou fica de lado até a cota voltar (a do dia volta à meia-noite do horário do Pacífico);
  - quando o problema é a chave, a conta, o faturamento ou a região, outro modelo não resolve: aí ele não troca e diz o
    que fazer;
  - no terminal e no site ele troca até 4 vezes, só antes de aparecer texto e nunca depois do "Parar". Na versão web
    vale até no meio da resposta (o novo modelo continua de onde o outro parou). Se nenhum responder, o erro diz quais
    foram tentados;
  - para desligar: `gemini-code config set-continuo off` (aí vale o reserva de antes, uma vez) ou, na versão web, a
    caixa "Modo contínuo" dos Ajustes.
- **Todos os ramos neste:** os outros 24 ramos do GitHub estão dentro deste. Entrou:
  - do main: o painel Cyber (`npm run cyber:web`), o modo pendrive (`usb/`), o Nítido GPU (v2 e Pro 3.0), o GENAIT, as
    skills, a tarefa bug-oculto-cache das avaliações e os workflows;
  - a segurança dos ramos:
    - o servidor MCP stdio recebe só o ambiente básico;
    - as instruções do projeto só carregam depois da confiança, também no `run` e no cowork;
    - o `run_shell` não passa as chaves do agente nem `NODE_OPTIONS`/`LD_PRELOAD` ao comando (no Termux, só o
      `LD_PRELOAD` do termux-exec passa: veja abaixo);
    - o `run_checks` roda comandos em lista, com aprovação por pasta e `sandbox: true`;
    - os arquivos com nome de segredo (`.env`, chave privada, `.ssh`, `.npmrc`) ficam fora do alcance das ferramentas
      do modelo, também dentro da sandbox;
    - as skills são lidas com segurança;
    - e o `gemini-code security audit`;
  - o Node 22 ou mais novo (o CI em 22, 24 e 26);
  - o vídeo por IA no Gemini Omni Flash (o Veo 3.1 Preview foi desligado pelo Google em 22/10/2026);
  - ferramentas sob demanda (ligue em Plugins):
    - `usb` (pendrives);
    - `model3d`;
    - `godot`;
    - `security_scan`;
    - `audio` (voz sintética do eSpeak);
    - no `video`, "legendar" (Whisper no aparelho) e "publicar" (YouTube ou TikTok, sempre perguntando).

    O eSpeak, o Whisper e o ClamAV vêm só de pasta confiável;
  - no app MinhaIA (Android), os cinco atalhos inteligentes.
- **Ficou de fora, de propósito:**
  - **a clonagem de voz:** as regras do projeto não deixam clonar a voz de alguém nem imitar uma pessoa;
  - **prender também o dono à pasta do projeto** (só o convidado fica preso): você pede fotos da galeria, downloads e a
    varredura do antivírus, e os segredos continuam bloqueados pelo caminho e pelo nome;
  - **as cópias:** uma segunda sandbox, um segundo `gemini-code web` e uma segunda memória de conversas do site (fica
    uma de cada), e o `_branch_archive/` (8003 cópias de arquivos que já estão no lugar de verdade).
- **Nada com o mesmo nome:** nenhum arquivo, atalho do npm, ferramenta, plugin, rota do site, teste ou versão do
  CHANGELOG aparece duas vezes. O que tinha dois nomes ficou com um, e o que tinha o mesmo nome para duas coisas ganhou
  nomes diferentes:
  - `arquivoQueRodaNoGit` e `dentroDeMetadataGit` (a mesma conferência do `.git`);
  - `media hologram`, que virou `media hologram-2d` (o `gemini-code holograma` é o da pirâmide);
  - o auditor defensivo, que virou `security:defensive` (o `security:audit` é o `gemini-code security audit`);
  - o `test:security`, que aparecia duas vezes no package.json.
- **Tudo diz ok:**
  - **os workflows:** as ações agora estão fixadas pelo SHA do commit, com a versão ao lado (o `security:audit` dá 0
    achados). Uma delas apontava para um commit com o rótulo errado;
  - **o `media:benchmark`:** espera a pirâmide, que virou assíncrona;
  - **o auditor defensivo:** reconhece valores de mentira em português e uma linha marcada com o motivo;
  - **um teste que dependia do `/tmp` de todos:** o das entradas recusadas do holograma procurava pastas
    `gemini-code-holograma-*` no `/tmp` inteiro e falhava com a sobra de uma rodada antiga (ou com a pirâmide do
    `mediaTools.test.js`, que roda ao mesmo tempo). Agora o arquivo usa uma pasta temporária só dele, como o do
    navegador;
  - **o `npm run eval`:** sozinho, saía com o uso e o código 2 (o npm mostrava como falha). Agora roda o autoteste
    (8/8), como o próprio arquivo já dizia; `--help` mostra o uso;
  - **textos antigos:** os que ainda falavam da clonagem de voz e do Veo como se existissem foram corrigidos;
  - **o `run_shell` no Termux:** o que veio dos ramos tirava de todo comando o `LD_PRELOAD` do termux-exec. Sem ele,
    os scripts como os do `npm test` (`#!/usr/bin/env node`) deixavam de rodar no celular. Agora só esse passa, com a
    mesma regra do `run_checks`; qualquer outra biblioteca injetada continua de fora;
  - **o Node 22 em todo lugar:** o modo pendrive (o manifesto e os inicializadores), o Codespaces e os guias ainda
    pediam o Node 18 ou 20. O Codespaces passou para a imagem do Node 22 e para o usuário `node`, que é o que essa
    imagem tem (o `vscode` não existe nela); ele não foi aberto daqui. O guia dele dizia que o `npm start` não existia.
- **O CI do GitHub voltou a rodar** (antes nem começava, pela cobrança) e achou seis coisas: cinco vieram com os ramos,
  e uma já existia:
  - **o teste real do Bubblewrap** (`scripts/bubblewrap-integration.test.js`) foi escrito para a segunda sandbox, que
    ficou de fora. Agora ele confere a sandbox única pelo `run_checks` e pelo `run_shell`: grava só no projeto; o disco
    e a HOME só leem; sem rede e sem o token; as credenciais da HOME e o `.env` do projeto ficam invisíveis;
  - **o Nítido GPU v2 não compilava:** o `withTopMargin` devolvia `View` onde os campos são `TextView`. Agora devolve o
    próprio tipo;
  - **o lint do Android reprovava o atalho do Nítido:** a chamada antiga do `startActivityAndCollapse`, que não funciona
    do Android 14 em diante, já só rodava abaixo da API 34, mas numa função que o lint não liga à conferência de versão.
    O aviso agora é calado só ali, com o motivo;
  - **o job dos testes tinha 15 minutos,** e só a suíte leva uns 15 no runner de 2 vCPUs (um arquivo por vez): os 1916
    testes passaram no Node 22, e o job foi cortado no lint. Agora são 45 minutos, com 30 para o passo dos testes;
  - **o `ws` 8.21.3 tinha uma falha alta** (GHSA-37g9-w4hg-h9qr): quem mandava ping e não lia as respostas enchia a
    memória do servidor do cowork, que aceita o WebSocket antes da autenticação. O `package-lock.json`, refeito pelo
    npm, traz o 8.23.1, que derruba essa conexão com 60 respostas pendentes;
  - **a "Tela cheia" fechava sozinha** (um teste de navegador no Node 24; esta já existia, desde a v0.57.1): fechar uma
    foto e abrir um vídeo logo em seguida fazia o vídeo fechar. O Chrome aceita na hora um pedido de tela cheia feito
    enquanto a anterior ainda está saindo, e a saída, quando termina, tira a nova. Aqui, 10 vezes em 10. Agora quem
    sai guarda a saída, e o próximo pedido espera ela terminar (no máximo 2 s). O holograma usa o mesmo caminho, e
    desligar e ligar de novo não o deixa mais sem tela cheia.
- **Os testes:**
  - o cowork derruba quem manda ping sem ler (com o `ws` 8.21.3, o teste falha);
  - a tela cheia aberta logo depois de fechar outra (com um toque e com Esc), e o holograma desligado e ligado na mesma
    hora (com o código antigo, os dois falham);
  - o modo contínuo: os auxiliares do núcleo; no Node, a cota do dia, o 404, vários esgotados, e a chave e o "Parar"
    que não trocam; a versão web num Chromium, ligada e desligada;
  - as chaves "AQ.": versão web, cofre, erros do Google, página Chaves e varredura;
  - o auditor defensivo;
  - o `LD_PRELOAD` do Termux: o do termux-exec passa no `run_shell` e no `run_checks`; qualquer outro, ou ele junto de
    outro, não;
  - o `npm run eval` sozinho.

## 0.83.0 — cada recusa do Google com o motivo e o que fazer

Você pediu para melhorar ainda mais. O seu último commit foi sobre a chave do Gemini, então desta vez o foco foi o que
o gemini-code diz quando o Google recusa um pedido.

- **O motivo de verdade:** antes, todo 403 virava "chave recusada ou sem permissão". Agora o gemini-code lê o motivo
  que o Google manda junto do erro e diz o que fazer:
  - **a chave não vale ou venceu:** criar outra em aistudio.google.com/apikey;
  - **a chave restrita a outras APIs** (quem cria a chave no Google Cloud e marca só algumas): incluir a "Generative
    Language API" na lista dela;
  - **a chave restrita a sites, a IPs ou a apps:** tirar a restrição. Os pedidos do gemini-code não levam o endereço de
    um site, e o IP do celular muda entre o Wi-Fi e o 4G;
  - **a API do Gemini desligada no projeto da chave:** ligar, com o link que o próprio Google manda, ou criar a chave
    no AI Studio, que já vem com ela ligada;
  - **outros casos:**
    - o projeto ou a conta suspensos;
    - o faturamento que falta;
    - a região bloqueada (uma VPN muda a região);
    - o plano grátis fora do país;
    - a conversa grande demais para o modelo.
- **A cota do dia:**
  - **antes:** quando ela acaba, o Google às vezes pede "tente em 33 s". A versão web tentava de novo e dizia "a cota
    por minuto acabou", e o terminal mandava esperar os segundos;
  - **agora:** o gemini-code diz que é a do dia e a hora em que ela volta, a meia-noite do horário do Pacífico (5h em
    Brasília de novembro a março, 4h no resto do ano);
  - **o Ultra** cai para o modelo de sempre, como já fazia com o "limit: 0".
- **O mesmo texto em todo lugar:** o chat e a voz do site, o terminal, a versão web, o "Testar tudo" e a página Chaves
  (ao conferir uma chave nova) leem o erro pelo mesmo núcleo. No site, a mensagem é curta, sem o cabeçalho técnico do
  terminal, e o campo da chave só aparece de novo quando o problema é a chave.
- **Nada de chave nem IP no texto:** quando o Google suspende uma conta, a frase dele traz a chave ("api_key:AIza...").
  A da restrição de IP traz o seu endereço. Os dois saem trocados por [chave] e [seu IP], na tela, na página e nos
  registros.
- **Os testes:**
  - os erros nos formatos que o Google devolve: cada motivo, a cota do dia e a do minuto, a hora da volta (no fuso de
    São Paulo, 5h e 4h), a limpeza da chave e do IP, e entradas estranhas;
  - o terminal, o site, a página Chaves, o "Testar tudo" e o Ultra;
  - a versão web num Chromium de verdade: com a cota do dia do pro acabada, ela cai para o flash sem esperar os 33 s.

## 0.82.0 — o site fora do ar ou aberto de novo: um aviso claro em todas as páginas

Você pediu para continuar e melhorar ainda mais. Desta vez, o que acontece com a página aberta quando o Termux fecha (o
Android fecha para poupar bateria) ou quando o gemini-code é aberto de novo.

- **Um aviso em todas as páginas:** antes, só o Design avisava. Nas outras, cada botão dava "Failed to fetch" (em
  inglês) ou "HTTP 401". Agora toda página que fala com o gemini-code mostra uma faixa embaixo:
  - **o Termux foi fechado:** "O gemini-code não está rodando neste aparelho. Abra o Termux e rode:", com o comando
    daquela página (`gemini-code chaves` na página Chaves, `gemini-code dia` no Meu dia, `gemini-code site --abrir` no
    chat);
  - **o gemini-code foi aberto de novo** (a chave mudou): "Esta página é de uma vez anterior do site", com o comando que
    abre o endereço novo;
  - **os botões:** "Abrir o Termux" (no Android), "Tentar de novo" e "✕". Quando o site volta, a faixa some sozinha no
    próximo pedido que dá certo;
  - **o xadrez e a música** funcionam sem o servidor e não mostram nada;
  - **as cores:** escura no tema claro e clara no tema escuro (no escuro, uma faixa escura sumia no fundo);
  - **o leitor de tela** anuncia a faixa, e ela passa na auditoria das páginas (contraste, toques, nomes);
  - **o texto da própria página** também mudou: no lugar de "token inválido", "a chave desta página não vale mais (o
    gemini-code foi aberto de novo)".
- **O Termux fechado no meio de uma resposta:** antes, o chat mostrava "network error". Agora diz "a conexão com o
  gemini-code caiu no meio da resposta (o Termux foi fechado?)" e mostra a mesma faixa.
- **O navegador do agente e o print dizem por que um site não abriu:**
  - **antes:** um site parado virava a página "Bloqueado pelo gemini-code: connect ECONNREFUSED". Parecia que o
    gemini-code tinha barrado, e o `print_site` fotografava essa página;
  - **agora:** "127.0.0.1:3000 recusou a conexão: nada está rodando nesse endereço (o servidor está parado?)", "o
    endereço loja.invalid não existe" ou "sem internet". Nenhum print sai de uma página de erro, e o agente não lê a
    página de erro do Chrome (em inglês);
  - **o que a regra barra** (a rede local, outro site no print) continua "Bloqueado", como antes.
- **A chave do Gemini de outro tamanho (a sua correção, commit `879ca5f`, e o que faltava em volta dela):**
  - **a sua correção:** a versão web recusava uma chave que não tivesse exatamente 39 caracteres. Agora aceita "AIza" e
    de 20 a 100 letras, números, `_` e `-`;
  - **a mensagem da página** da versão web ainda dizia "tem 39 letras e números"; agora é a mesma da sua correção;
  - **a chave colada no chat:** a detecção também só achava chaves de 39. Uma chave de outro tamanho colada no chat
    passava direto para a IA e para a conversa guardada. Agora ela é achada, e o gemini-code pergunta antes;
  - **a varredura de segredos do projeto** (`npm run security:scan`) também pega esses tamanhos;
  - **o teste da versão web** esperava a mensagem antiga e falhava. Foi ajustado, e agora confere chaves de 20 a 100.
- **Os testes novos:**
  - o site parado com o app instalado: cada página vem do cache e mostra a faixa certa;
  - o mesmo site de volta, e um novo na mesma porta (outra chave);
  - o Termux fechado no meio de uma resposta;
  - o proxy: um destino fora do ar dá erro de rede, e o que a regra barra continua 403;
  - o motivo em português, o navegador e o print de um servidor parado.
- **Conferido que pegam:** com o proxy antigo, o teste do app falha logo na primeira página; com o leitor antigo da
  resposta, ele falha no "caiu no meio da resposta".

## 0.81.0 — o que o leitor de tela e o controle por voz usam, conferido em todas as páginas

Você pediu para continuar e melhorar ainda mais. A auditoria passou a conferir também o que os leitores de tela
(TalkBack) e o controle por voz usam, e se as páginas respeitam o "menos movimento" do celular.

- **O que ela achou e foi corrigido:**
  - **Automações:** cada nó do quadro era um "botão" com os botões "+" dentro. Para o leitor de tela, o que fica dentro
    de um botão some, e o "+" não era anunciado. Agora o nó é um grupo com dois controles separados: o botão que abre o
    nó e o "+" de adicionar o próximo. O arrastar, o Enter, o Delete e o visual continuam iguais. Com o teclado, o
    contorno envolve o cartão inteiro.
- **As checagens novas, em todas as páginas e nos 17 estados:**
  - cada `aria-labelledby`, `aria-controls` e `label for` aponta para algo que existe;
  - os valores ARIA (`aria-pressed`, `aria-expanded`...) e os papéis (`role`) são os da especificação;
  - as abas ficam numa lista de abas e dizem qual está escolhida;
  - nada interativo dentro de um botão ou de um link;
  - nenhum `tabindex` positivo (ele bagunça a ordem do Tab);
  - o nome de um botão contém o texto que aparece nele (quem usa a voz fala o que vê);
  - todo diálogo aberto tem um nome.
- **"Menos movimento":** com a opção do celular ligada, nenhuma página do site nem a versão web deixa uma animação sem
  fim rodando. Já era assim; agora há um teste que garante.
- **O app instalado sem o servidor:** um teste confere que todo arquivo que as páginas carregam (e os Workers do
  xadrez e da música) está no cache do app. Também já era assim; agora fica garantido.
- **Conferido que pegam:** com o nó antigo das Automações, sem a regra do ponto pulsante da voz e sem um arquivo do
  xadrez no cache, os testes falham.

## 0.80.0 — a auditoria vai mais fundo: o teclado, a tela de 320 px, os títulos e as páginas em uso

Você pediu para continuar de onde parou e deixar perfeito. A auditoria da 0.79.0 olhava as páginas recém-abertas; agora
ela também abre os diálogos, escolhe, joga, toca e monta, anda pela página só com o Tab e testa a tela de 320 px.

- **O que ela achou e foi corrigido:**
  - **Xadrez:** a nota do lance ("Ótimo lance!", "?!") tinha 2,9:1 de contraste no claro e 4,4:1 no escuro. Agora as
    cores das notas têm um tom para cada tema, com pelo menos 4,5:1.
  - **Automações:**
    - o "!" branco do nó "Avisar" no âmbar tinha 2,15:1. O ícone de cada nó agora escolhe texto branco ou quase
      preto, o que der mais contraste com a cor dele;
    - os botões de variável (`{{agora.data}}`) tinham 22 px de altura e passaram a 28.
  - **Design:**
    - a caixa "Com sombra" tinha 18 px de altura e o botão "⤒" 23 px de largura;
    - o nome do design não mostrava onde estava o foco do teclado;
    - a página não tinha um título principal, e os grupos do painel pulavam de nível.
  - **Voz:** a caixa de mensagem não mostrava o foco do teclado, e a página não tinha um título principal.
  - **Música:** o Tab parava no campo de arquivo invisível do "Abrir…", sem nenhum contorno. Agora o botão mostra o
    contorno.
  - **Automações no celular:** o título sumia também para o leitor de tela.
  - **As respostas da IA:** um "## Título" virava um h4 logo depois do título da página, e o leitor de tela achava que
    faltavam níveis. Agora os títulos da resposta seguem a ordem que a própria resposta usa, a partir do h2, com o
    mesmo tamanho na tela.
  - **Treino:** a vibração era pedida antes de qualquer toque, e o Chrome recusava com um erro no console.
- **Os testes fixos novos** (num Chromium, pelo motor de navegador do próprio gemini-code):
  - **`tests/paginasEstados.test.js`:** 17 estados em 4 combinações de tela e tema. Entre eles: o menu de uma
    conversa, a chave colada no chat, ligar um plugin sensível, o "Testar tudo", um retângulo selecionado, o xadrez
    depois de um lance, a música com notas, um modelo de automação aberto e o treino rodando;
  - **`tests/paginasTeclado.test.js`:** o Tab em todas as páginas e na versão web, no computador e no celular. Cada
    parada precisa estar visível, na tela e com um sinal de foco;
  - **a auditoria das páginas** ganhou a tela de 320 px, os títulos e as regiões, e passa a contar a camada por cima
    do fundo (o amarelo da casa do último lance).
- **Conferido que pegam:** com o verde antigo do xadrez e sem o foco da caixa da voz, os testes novos falham.

## 0.79.0 — as páginas conferidas num navegador de verdade, e o testar abre o navegador dos prints

Você pediu para melhorar ainda mais, continuar de onde parou e aprimorar o resto. Desta vez, o resto foram as páginas:
abri todas num Chromium de verdade, no celular e no computador, nos temas claro e escuro, e medi o que um teste de
código não vê.

- **O que a auditoria achou e foi corrigido:**
  - **Música:** a cor de cada faixa nunca aparecia (a página montava um `style="..."`, que a própria CSP do site
    barra, com 2 erros no console). Agora cada faixa tem a sua cor, e o número fica em branco ou quase preto, o que der
    mais contraste.
  - **Chaves, Automações:** o verde do "ok" tinha 3,3:1 de contraste no tema claro (o mínimo é 4,5:1). No tema escuro
    das Automações, o vermelho do erro tinha 3,6:1 e o botão "Pausar" 3,3:1.
  - **Xadrez:** as coordenadas do tabuleiro tinham 2,8:1. Agora têm pelo menos 4,5:1 em cada casa (a casa escura
    ficou um pouco mais escura) e cresceram um pouco no celular.
  - **Chat no celular:** a lista de conversas fechada continuava no Tab e no leitor de tela (o foco podia parar num
    botão escondido fora da tela). Agora ela some de verdade quando fecha, a conversa atrás fica inerte quando abre, e
    o foco volta ao botão Conversas.
  - **Design:** o Voltar encolhia para 22 px no celular, e a caixa "sem cor" tinha 13 px. Pior: ela ficava dentro do
    rótulo da cor, então tocar em "sem" abria o seletor de cor. Agora cada uma tem o seu rótulo, e a IA fica só com o
    ícone no celular (sobra lugar para o nome do design).
  - **Toques pequenos:** o "Copiar" dos blocos de código (21 px de altura) e as caixas de marcar dos Ajustes da
    versão web (23 px) passaram de 24 px.
- **Um teste fixo** (`tests/paginasAuditoria.test.js`) abre as 11 páginas do site e as 4 abas da versão web num
  Chromium, no celular e no computador, nos temas claro e escuro, e também o chat com uma resposta, a permissão
  esperando e a lista de conversas aberta. Ele confere: nenhum erro no console nem violação da CSP, nada rolando para
  o lado, todo botão com nome, toques de pelo menos 24 px e contraste de 4,5:1. Conferi que ele pega os problemas de
  antes: com o código antigo da Música e o verde antigo, ele falha.
- **`gemini-code testar` abre o navegador dos prints:** uma linha nova, "Navegador dos prints". Ela abre o
  Chrome/Chromium de verdade, tira um print de uma página de teste e não grava nada. Quando falta, diz como instalar;
  quando está instalado mas não abre (uma biblioteca faltando), mostra o erro limpo e o conserto. O botão "Testar
  tudo" da página Chaves mostra a mesma linha.

## 0.78.0 — as chaves do projeto num lugar só, e a IA percebe a chave que faltou

Você pediu para melhorar ainda mais e continuar de onde parou. Guia: `docs/SEGREDOS.md` (as partes 3.2 e 4).

- **"As chaves deste projeto" na página Chaves:**
  - a lista de tudo o que o código lê: o que já está no cofre (✓), o que falta, o que está em texto no `.env`, e onde
    cada uma é lida;
  - um campo de senha para cada uma que falta, com a dica de sempre (sem mostrar o valor) e um botão para guardar
    todas;
  - "Levar do .env para o cofre" com um toque (o arquivo continua como está);
  - os avisos das públicas e do vazamento (`VITE_OPENAI_API_KEY`).
- **No terminal:** `gemini-code segredos projeto` (a lista), `--pedir` (pergunta as que faltam, sem mostrar na tela) e
  `--env` (leva as do `.env`, depois do "s").
- **A IA percebe a chave que faltou:** quando um comando falha dizendo que uma chave não existe (`MONGODB_URI is not
  defined`, `KeyError: 'DATABASE_URL'`, o "uri undefined" do Mongoose):
  - se ela não está no cofre, a IA fica sabendo para pedir;
  - se ela está no cofre e o comando não recebeu, a IA roda de novo com ela em `segredos` (você confirma);
  - só quando o comando falhou de verdade, e nunca numa rotina.
- **A mesma conferência em todo lugar:** o cartão "Outras chaves" e o `gemini-code segredos guardar` também barram o
  `<db_password>` do Atlas, a senha sozinha e a chave no campo errado, e tiram o `NOME=`, as aspas e os espaços.
- **O que os testes e os prints acharam no caminho:**
  - um teste antigo guardava `MONGODB_URI` com o valor `outro-123`, e agora a conferência barra isso (é o certo);
  - o texto de exemplo do campo cortava no celular.

## 0.77.0 — a IA pede todas as chaves de uma vez, e olha o próprio print

Você pediu para ele pedir todas as chaves e para deixar perfeito. Guias: `docs/SEGREDOS.md` (a parte 3.1) e
`docs/PRINT.md`.

**Todas as chaves de uma vez:**
- **Várias num cartão só:** a IA pede uma, várias ou todas as chaves que o projeto usa e ainda faltam. Para achar
  todas, o gemini-code procura no `.env.example` e no código que lê as chaves (JavaScript, TypeScript, Python, Go,
  Ruby, PHP, Rust, Java, C#, o docker compose...).
  - Ignora `node_modules`, `dist`, o ambiente virtual do Python, as pastas com ponto e os links.
  - Só olha os nomes: o valor de um `.env` nunca sai do arquivo.
- **O `.env` que já tem as chaves:** o gemini-code pergunta se leva para o cofre (o valor vai do arquivo para o
  cofre, sem passar pela IA).
- **Conferido antes de guardar:** o `<db_password>` que o MongoDB Atlas mostra, a senha sozinha no lugar da string de
  conexão, o endereço de outro banco, a chave colada no campo errado (uma do Stripe onde o nome pede a do SendGrid) e o
  texto de exemplo são recusados com o motivo, e o cartão continua aberto. A linha inteira do `.env`
  (`NOME=valor`), as aspas e os espaços saem sozinhos.
- **A dica enquanto você cola:** "Parece: MongoDB (cluster0...) · 92 caracteres", sem mostrar o valor.
- **O aviso depois de escrever código:** quando a IA escreve um código que lê uma chave que não está no cofre, ela fica
  sabendo na hora, para pedir.
- **Vazamento no navegador:** um nome como `VITE_OPENAI_API_KEY` põe a chave no JavaScript que qualquer um baixa. O
  gemini-code não pede essa e avisa a IA para mover a chamada para um servidor.
- **Trocar uma chave que não funcionou:** a IA pode pedir de novo uma que já está no cofre, e o cartão diz que vai
  trocar.
- **No terminal:** uma pergunta escondida por chave, com uma segunda chance quando o valor tem problema.

**A IA olha o print:** depois de tirar o print, o primeiro vai para o modelo com uma pergunta fixa de revisão (texto
cortado, sobreposição, contraste, imagem quebrada, botão pequeno). A IA recebe a revisão e corrige antes de dizer que
terminou. Tem prazo, o "Parar" corta, e `"conferir": false` desliga.

**O que os testes e os prints acharam no caminho:**
- **A chave no campo errado passava** (só com um aviso): agora segura o envio.
- **O mesmo motivo repetido em cada chave:** agora aparece uma vez só, embaixo do título.
- **A mensagem do `<...>` repetia um pedaço do que foi colado** (e, no terminal, podia voltar para a IA): agora só
  repete os marcadores conhecidos.

## 0.76.0 — a IA pede a chave quando precisa, e o gemini-code manda print

Você pediu para dar a chave quando a IA precisar, para melhorar ainda mais, e para ele mandar print também. Guias:
`docs/SEGREDOS.md` (a parte 3.1) e `docs/PRINT.md`.

**A IA pede a chave quando precisa (`pedir_segredo`):**
- **O pedido:** no meio de uma tarefa, se faltar uma chave (a string do MongoDB, a chave de uma API), a IA pede com o
  nome e o motivo, em vez de mandar você colar no chat.
- **No site:** um cartão com campo de senha ("Guardar no cofre" ou "Agora não"); na página de voz, o mesmo pedido.
- **No terminal:** a mesma pergunta, sem mostrar o que você digita e sem a chave voltar com a seta para cima.
- **Direto para o cofre:** a IA recebe só "guardado no cofre", nunca o valor. O valor também não passa por nenhum
  evento, histórico ou log.
- **Seguro:** o cartão lembra que ali vão só chaves de projeto (nunca a senha do banco ou do e-mail); nunca numa rotina
  nem para um convidado; uma chave que já está no cofre não é pedida de novo; você tem 10 minutos para ir buscar a
  chave.

**O gemini-code manda print (`print_site`):**
- **O print no chat:** depois de criar ou mudar um site, a IA tira o print e ele aparece no chat do site como uma foto
  (com "Tela cheia" e "Baixar"). No terminal, ela diz onde está o arquivo.
- **Celular e computador, claro e escuro:** celular em 2x (nítido no celular), computador em 1280×800, e a página
  inteira se pedir. Os prints ficam em `prints/` do projeto, sem apagar os anteriores.
- **A IA confere o próprio trabalho:** ela recebe os erros do console da página (uma imagem que falta, um script
  quebrado) e corrige antes de dizer que terminou.
- **Seguro:** o navegador do print só chega no site do projeto (nem a internet, nem outra porta da máquina); um servidor
  de desenvolvimento local pergunta antes.
- **O print do navegador do agente** (a ferramenta `browser`) também aparece no chat agora.

**O que os testes acharam no caminho:**
- **O fim da conversa fechava o cartão da chave por cima:** com "contou como não", mesmo depois de a chave ter ido
  para o cofre. Agora o cartão enviado não é mais mexido.
- **A dica para instalar o Chromium no Termux:** faltava o `pkg install x11-repo` antes.
- **O print não usava o navegador que você configurou** com `gemini-code config set-navegador-path`, embora o erro
  mandasse usar esse comando. Agora usa o mesmo da ferramenta `browser`.

## 0.75.0 — o cofre de segredos: as chaves dos seus projetos (MongoDB, APIs, bancos) cifradas, e a IA usa sem ver

Você explicou que a senha que precisava ficar criptografada era a das chaves dos projetos (a do MongoDB e as outras), e
pediu para deixar tudo ainda melhor. A senha do app da versão web continua como estava. Guia: `docs/SEGREDOS.md`.

**O cofre de segredos:**
- **O que guarda:** a string de conexão do MongoDB, as chaves de APIs (Stripe, OpenAI, GitHub...) e as senhas de banco.
- **Tudo cifrado:** um bloco só, com AES-256-GCM; nem os nomes ficam à vista no arquivo. Um byte mexido e ele não
  abre, e nada é gravado por cima.
- **A chave que abre:** a sua chave de segurança (a mesma do `config set-passphrase`, que protege a chave do Gemini)
  ou, sem ela, uma chave deste aparelho. A de convidado nunca abre o cofre.
- **Onde fica:** `~/.gemini-code/segredos`, numa pasta protegida e secreta. As ferramentas de arquivo da IA não leem
  nem gravam ali.
- **Só de escrita:** depois de guardado, o valor não aparece mais. A lista mostra o nome, o tipo e os endereços.

**Como guardar:**
- **No terminal:** `gemini-code segredos guardar MONGODB_URI`. O valor é pedido sem aparecer na tela e não fica no
  histórico.
- **Mais opções:** `segredos importar .env` (e oferece apagar o arquivo), `segredos` (a lista) e `segredos apagar NOME`.
- **No site:** a página Chaves ganhou "Outras chaves (MongoDB, APIs, bancos)". O nome aparece sozinho pelo tipo.

**A IA usa sem ver:**
- **O código:** a IA sabe os nomes (nunca os valores) e escreve o código com `process.env.MONGODB_URI`.
- **Os comandos:** o `run_shell` ganhou o campo `segredos`. Ele sempre pergunta, mesmo com a confirmação desligada, e
  nunca roda numa rotina nem para um convidado.
- **Toda saída de ferramenta:** um valor do cofre vira `«segredo NOME»`, também codificado, escapado num JSON, e a
  senha do URI sozinha. Vale também para o log, os hooks e a linha "usando ferramenta". A chave do Gemini também sai.
- **O seu projeto sem `.env`:** `gemini-code segredos rodar -- npm start` roda o comando com as chaves no ambiente, e
  a saída sai mascarada.

**O MongoDB no chat:**
- **Ligar:** `gemini-code mcp add mongodb` liga o servidor MCP oficial do MongoDB.
- **Seguro por padrão:** só leitura e sem telemetria. A string vem do cofre na hora de ligar (`${segredo:MONGODB_URI}`
  no `mcp.json`).
- **Gravar:** com `--escrita`, cada ferramenta que grava, apaga ou cria pergunta antes.
- **Um `mcp.json` antigo:** `gemini-code segredos mcp` leva as chaves escritas no `mcp.json` (e na cópia `.bak`) para o
  cofre.
- **Nos cabeçalhos:** um segredo com endereços só vai para eles.

**A chave colada no chat:**
- **No site e no terminal:** colar a string do MongoDB (ou um token, ou um `.env`) pergunta antes de mandar: guardar
  no cofre e mandar só o nome, mandar assim, ou cancelar. Com "guardar", a IA recebe `$MONGODB_URI`, e a chave não
  fica na conversa guardada, no log nem no título.
- **Na versão web:** "Tirar a chave e mandar". O criador de site avisa quando o código do site tem uma chave dentro (um
  site de uma página é público) e pergunta antes de baixar.

**O resto:**
- **A varredura de segredos** (`gemini-code security scan`) acha a string de conexão com senha e a chave do Stripe.
- **O `gemini-code testar`** diz se o cofre está protegido pela chave de segurança.
- **O que os testes acharam no caminho:**
  - a pergunta de confirmação mostrava o comando com a senha escrita dentro (agora vai como `«segredo NOME»`);
  - o endereço com `@` e `/` na senha (sem codificar) era lido errado;
  - no `.env`, o `\"` dentro das aspas fechava o valor antes da hora;
  - o nome `~/.gemini-code/cofre` batia com um arquivo `cofre.txt` na checagem das pastas protegidas (a pasta virou
    `segredos`).

## 0.74.0 — melhorar o pedido, tudo criptografado, a conversa encerrada quando a IA é ofendida e o site para hospedar de verdade

Você pediu um modo que melhora o pedido automaticamente, código ainda melhor, um site de verdade com link real (fora
do celular), tudo criptografado, e que a IA encerre a conversa quando for ofendida. Guia: `docs/WEB.md`.

**Melhorar o pedido (automático):**
- **O que faz:** antes de ir para a IA, o seu pedido vira um pedido mais claro e completo (o objetivo, o contexto, as
  restrições e o formato da resposta).
- **Programação e sites:** em programação, ele pede código completo, com tratamento de erros, segurança e testes. Num
  site, as seções, o visual e que funcione no celular.
- **A IA recebe os dois:** o seu original e o melhorado. Se discordarem, vale o original.
- **Na tela:** o seu original aparece, e o melhorado fica embaixo, fechado ("Pedido melhorado").
- **Onde ligar e desligar:** o botão ✨ no chat do site, `/melhorar on|off` no chat do terminal, a caixa nos Ajustes da
  versão web, e `gemini-code config set-melhorar on|off` para o padrão. Vem ligado.
- **Se falhar** (sem internet, sem cota, demorou): vai como você escreveu.

**A conversa encerrada:**
- **Quando:** se você ofende a IA de propósito, ela pede respeito uma vez; se continuar (ou se for grave), ela encerra
  a conversa.
- **Depois:** a caixa trava, e só uma conversa nova continua. Recarregar ou reabrir pela lista não destrava. No
  terminal, `/nova`.
- **Quando nunca encerra:** por um palavrão solto, por uma crítica ou por um desabafo, nem quando a pessoa parece estar
  mal (aí ela acolhe e indica o CVV, 188).

**Tudo criptografado:**
- **Na versão web:** a chave, as conversas, os sites e os ajustes ficam cifrados (AES-GCM) no navegador. Nada fica em
  texto.
- **A senha do app (opcional):** nada abre sem ela, nem para quem pegar o navegador aberto. Ela tranca sozinha depois
  de 15 minutos sem uso; errar a senha espera mais a cada vez. Esqueceu? Não tem como recuperar: só apagando tudo.
- **No terminal:** o `gemini-code testar` diz se o Android cifra o celular (cifra quando há senha ou PIN na tela de
  bloqueio) e se a sua chave está cifrada com senha.

**O site na web de verdade:**
- **Pronto para hospedar:** o `gemini-code webapp exportar` agora leva os cabeçalhos de segurança para Netlify e
  Cloudflare (`_headers`), o `.nojekyll` do GitHub Pages e um README.
- **Proteção extra:** o app se recusa a rodar dentro da página de outro site.
- **O endereço:** `https://nejo27275-maker.github.io/`, num repositório público com só os arquivos da versão web. O
  GitHub não deixou o app do Claude criar o repositório: você cria uma vez, e o envio é comigo.

**Corrigido:**
- **O pedido melhorado com título em negrito:** "**Prompt melhorado:**" não era limpo (o teste novo achou).

**Testado:**
- **Testes novos:** o melhorador, a conversa encerrada, o cofre com a senha e a migração, as linhas novas do
  `testar`, e o chat do terminal com `/nova` (os números em `docs/DELIVERY_v0.74.0.md`).
- **Num Chromium:**
  - a versão web: o melhorado, a encerrada (também depois de recarregar), tudo cifrado no armazenamento, a senha certa
    e a errada, trancar e "esqueci a senha";
  - o chat do site: o ✨, o melhorado e a encerrada.
- **Prints** no celular, claro e escuro.
- **Não testado:**
  - contra o Gemini de verdade (a rede deste ambiente não chega lá);
  - num celular;
  - a publicação no GitHub Pages ainda depende do repositório que você cria.

## 0.73.0 — a versão web, as chaves só de escrita, o modo Ultra, a conversa segura, continuar depois de erro e o teste de verdade

Você pediu a versão web de verdade, pôr a chave pelo site, uma aba especial em que a chave, depois de escrita, nem o
dono vê, segurança (sem xingar e sem fazer coisa errada), criar site, o modo Ultra e continuar depois de um erro.
Guia: `docs/WEB.md`.

**A versão web (`gemini-code webapp`):**
- **Para qualquer navegador, sem Termux:** a conversa com o Gemini e o criador de sites, com a chave de quem usa.
- **Publicar:** `gemini-code webapp exportar ./gemini-web` cria a pasta pronta para publicar de graça (Netlify Drop,
  GitHub Pages ou Cloudflare Pages). Publicar é com a sua conta: o comando não publica nada sozinho.
- **A aba "Chave":** fica cifrada no navegador (AES-GCM, com a chave mestra não exportável) e, depois de guardada, não
  aparece mais, nem para você. O app não tem servidor: quem publica não vê a chave de ninguém.
- **Criar site:** descreva, veja a prévia (isolada e sem internet), peça mudanças e baixe o `.html`.

**As chaves no site do Termux (`gemini-code chaves`):**
- **A página Chaves:** a chave do Gemini e o app do Google (o JSON colado, ou o ID e a chave secreta).
- **Só de escrita:** os campos esvaziam na hora, e o site só diz SE há uma chave, nunca qual.
- **Onde fica:** o link "Chaves" na lista do chat e no "Meu dia".
- **No terminal também:** `gemini-code config set-key`, sem a chave no comando, pede a chave sem mostrar na tela (e
  ela não fica no histórico do terminal). Antes, esse comando sozinho APAGAVA a chave e dizia "API key salva".
- **As chaves de segurança** (`config set-passphrase`, `config unlock` e o desbloqueio de qualquer comando) não aparecem
  mais na tela enquanto você digita.

**O modo Ultra:**
- **Onde ligar:** o botão Ultra no chat do site e na versão web, ou `/ultra on` no chat do terminal.
- **O que faz:** usa o "pro" mais novo que a sua chave enxerga, pensando no máximo.
- **Sem cota para o pro** (o plano grátis): responde com o modelo de sempre, pensando no máximo, e avisa.
- **Escolher o modelo:** `gemini-code config set-modelo-ultra auto|NOME`.

**Continuar depois de um erro:**
- **O que já foi feito não se perde:** as ferramentas que rodaram ficam na conversa.
- **No site:** o botão "Continuar de onde parou".
- **No chat do terminal:** escreva `continue`.
- **Na versão web:** um erro passageiro se repete sozinho, e uma resposta longa continua sozinha. Se mesmo assim parar,
  aparece o botão "Continuar".

**Conversa segura:**
- **Regras fixas em todo pedido:**
  - respeito, e nada de palavrão ou xingamento, nem se pedirem;
  - nada de discriminação;
  - recusar crimes e o que machuca;
  - CVV 188 e SAMU 192 quando alguém fala em se machucar.
- **O filtro do Google ligado:** `gemini-code config set-seguranca padrao|familia|desligada`. Nos modelos 2.5 e 3, o
  padrão do próprio Google é desligado.
- **O palavrão que aparecer vira "p****":** `gemini-code config set-palavroes filtrar|mostrar`.

**O teste de verdade (`gemini-code testar`):**
- **O que testa:** a internet, a chave, o modelo, o Ultra (`--ultra`), o Google, a previsão do tempo, o Termux:API, a
  notificação (`--notificar`), o serviço de rotinas, o ffmpeg e o ImageMagick.
- **O conserto:** cada coisa que falhar vem com o que fazer.
- **Na página Chaves:** o mesmo teste, pelo botão "Testar tudo".

**Testado:**
- **Testes novos:** a segurança, a versão web, o Ultra, as chaves, o continuar e o teste de verdade (os números estão
  em `docs/DELIVERY_v0.73.0.md`).
- **Num Chromium:**
  - a versão web (a conversa, o Ultra, o Continuar, criar site e a prévia isolada);
  - a página Chaves (guardar as chaves e o "Testar tudo");
  - o chat do site (o Ultra e o Continuar).
- **Num pseudo-terminal:**
  - o chat do terminal guarda o que foi feito, e o "continue" segue dali;
  - a chave e as senhas digitadas não aparecem na tela.
- **Não testado:**
  - contra o Gemini e o Google de verdade (a rede deste ambiente não chega lá);
  - num celular.

  Rode `gemini-code testar --notificar` no seu para ver de verdade.

## 0.72.0 — "Meu dia" procura, lê e avisa: tudo sem IA

Você pediu para melhorar mais. Guia: `docs/GOOGLE.md`.

**Procurar no Google pela página:**
- **Uma caixa só** ("Procurar nos e-mails, arquivos e compromissos") procura nos e-mails, nos arquivos do Drive e nos
  compromissos (de 30 dias atrás a 11 meses à frente).
- **A busca do Gmail também vale:** `from:banco`, `boleto newer_than:7d`.

**Ler aqui mesmo:**
- **"ler" num e-mail ou num documento do Drive** abre o texto na própria página, com quem mandou, a data e os anexos
  (só o nome).
- **Abrir aqui não marca o e-mail como lido.**
- **Ouvir:** a voz do celular lê o e-mail ou o documento. Fechar para a voz.

**Avisar antes de um compromisso:**
- **"avisar"** num compromisso de hoje, de amanhã ou da busca: 10 min, 30 min ou 1 hora antes. Na hora, chega uma
  notificação no celular ("Daqui a 30 min: Dentista às 15:00 (Clínica)").
- **"Avisos marcados":** a lista com todos, cada um com "tirar".
- **O serviço de rotinas desligado?** A página mostra uma faixa com **Ligar agora**.

**Cuidados:** o texto do aviso vem do Google Agenda (pode ser de um convite de outra pessoa): ele vai limpo, numa
linha curta, só como o texto da notificação. Tirar um aviso nunca apaga outra rotina.

**Testado:**
- 8 testes novos (os avisos, a busca, o leitor e as rotas).
- A página num Chromium: avisar, trocar o tempo, "Ligar agora", recarregar, tirar (também um aviso de um compromisso
  que mudou de hora), procurar, ler o e-mail e o documento, ouvir e fechar.
- Não foi testado contra o Google de verdade, nem num celular (a notificação do Termux:API).

## 0.71.0 — o Google Drive, só para ler: procurar, ver os recentes e ler documentos, planilhas e apresentações

Você pediu para melhorar mais. Guia: `docs/GOOGLE.md`.

**O Drive (só se você quiser):**
- **Conectar:** `gemini-code google entrar --drive`, ou a caixa "Também o Google Drive" na página "Meu dia". Já
  conectado? A página mostra "Conectar também o Drive". O Drive nunca entra sozinho.
- **No chat:** "procura o contrato no meu Drive", "o que diz a planilha do orçamento?". A IA procura, lê o arquivo
  como texto e pergunta antes de cada leitura, como no Gmail.
- **No terminal:** `gemini-code google arquivos contrato` e `gemini-code google arquivo ID`.
- **Na página "Meu dia":** os 5 arquivos que você mexeu por último, com "abrir" no próprio Drive.
- **O que ele lê:** documentos, apresentações, a primeira aba das planilhas (em CSV) e arquivos de texto. PDF,
  imagem, vídeo e áudio não: ele diz o motivo, e nada é baixado.
- **Só leitura:** o escopo é o `drive.readonly`. Nada é criado, mudado ou apagado no seu Drive.

**Mais seguro:**
- **A entrada lembra a sua escolha:** quando os 7 dias do modo de teste acabam, entrar de novo pede os mesmos
  serviços (o Drive não some). Sair esquece.
- **Um texto de fora não fecha a marca:** um "[fim do arquivo]" escrito dentro de um documento (ou um "[fim do
  e-mail]" num e-mail) não encerra o "conteúdo de terceiros" para a IA.
- **A secretaria** sabe procurar e ler no Drive, e trata o que vem de lá como informação, nunca como instrução.

**Corrigido:**
- **O microfone pelo Termux:** tocar no microfone e logo de novo (antes de o servidor começar) deixava o Termux
  ouvindo até o prazo, e o próximo toque dava "já estou ouvindo". Agora, se a página já desistiu, o microfone nem
  liga.
- **A página "Meu dia"** dizia "Nenhum não lido na Principal" mesmo depois de olhar a caixa de entrada toda. Agora
  ela diz que os não lidos não apareceram na busca e manda abrir o Gmail.

**Testado:**
- 8 testes novos do Drive (a conta lembra a escolha, a busca, a leitura, os erros, a ferramenta, o terminal e as
  rotas do site).
- A página num Chromium: a caixa no Conectar, o convite com o "Agora não", somar o Drive (e recusar no Google) e os
  recentes com os links só do Google.
- O microfone: um teste novo (o pedido que fecha antes de o servidor começar). O teste do microfone no navegador
  falhou uma vez com a máquina carregada; agora ele espera o servidor começar a ouvir antes de tocar em parar.
- Não foi testado contra o Google Drive de verdade, nem num celular.

## 0.70.0 — "Meu dia" vira o painel da manhã: o tempo, o versículo, o próximo compromisso e ouvir o dia

Você pediu para melhorar mais. Guia: `docs/GOOGLE.md`.

**O painel da manhã (a página "Meu dia"):**
- **O próximo compromisso em destaque:** "Daqui a 40 min: Dentista (15:00, Clínica)" ou "Agora: Reunião (até
  15:45)". Ele se atualiza sozinho.
- **"Ouvir o meu dia":** a voz do celular lê a saudação, os compromissos, as tarefas, os e-mails, o tempo e o
  versículo. Nada sai do aparelho.
- **O tempo:** escolha a sua capital. Aparecem hoje e amanhã: a máxima, a mínima, a chance de chuva e o céu
  (Open-Meteo, sem chave; só a latitude e a longitude da capital saem).
- **O versículo do dia,** quando a Bíblia está instalada.
- **Os e-mails da aba Principal** (sem promoções e redes sociais). Sem nenhum lá, ou sem as abas do Gmail, os da
  caixa de entrada.
- **Mais leve:** abrir a página de novo em menos de 1 minuto não pede tudo ao Google de novo. O ↻ sempre lê.

**Corrigido:**
- **Um e-mail apagado no meio da leitura** derrubava a lista toda. Agora ele só fica de fora.
- **A página de "Pronto" do Google** mandava voltar ao Termux, mesmo quando o "Conectar" veio da página "Meu dia".
- **Um teste das Tarefas dependia da data:** depois de 21/11 ele mudava de resultado. Agora usa uma data fixa.

**Melhor no celular:** o "estado" do adb diz o nome do app em foco ("WhatsApp (com.whatsapp/.Main)").

**Testado:**
- 5 testes do tempo e 3 novos do "Meu dia" (o cache, a caixa de entrada, o e-mail apagado).
- A página num Chromium, com o relógio fixo: o banner, o tempo (e a cidade guardada), o versículo e o "Ouvir".
- Não foi testado contra o Google nem contra o Open-Meteo de verdade, nem num celular.

## Rede no Termux e contingência de cota (ramo fix/termux-dns-and-quota-fallback; entrou pelo main e por este ramo na 0.84.0)

- No Termux, o CLI aplica automaticamente `ipv4first` para o DNS do processo, evitando exigir
  `NODE_OPTIONS=--dns-result-order=ipv4first` nas redes em que o Node escolhe um endereço IPv6 sem rota funcional.
- O modelo reserva configurado pode assumir uma vez quando a API identifica claramente que a cota esgotada
  pertence ao modelo principal; cotas sem identificação do modelo continuam sem repetição/fallback automático.
- No modo híbrido, a cota Gemini esgotada é tratada como indisponibilidade recuperável e o agente tenta o
  provedor local. A tentativa à nuvem não é repetida.

Os testes estão em tests/redeTermux.test.js, tests/geminiFallback.test.js e tests/provider.test.js.

## 0.69.0 — "Meu dia": a agenda, as tarefas e os e-mails do Google numa página, e o resumo da manhã

Você pediu para melhorar mais. Esta versão deixa o Google fácil de usar no celular. Guias: `docs/GOOGLE.md`,
`docs/AUTOMACOES.md` e `docs/CONTROLE.md`.

**"Meu dia"** (o ☰ do chat › Meu dia, `gemini-code dia` ou o ícone "Gemini Meu dia"):
- **Hoje e amanhã:** os compromissos de todas as agendas marcadas (a sua, a da família, os feriados), com a hora, o
  lugar e o nome da agenda. O que já passou fica mais claro.
- **As tarefas:** as atrasadas em vermelho, as de hoje em amarelo.
- **Os e-mails não lidos:** quantos são e os 10 mais novos, cada um com "abrir no Gmail".
- **Novo compromisso:** o quê, o dia, a hora e o lugar. "Preparar" abre o Google Agenda preenchido, e você salva.
- **Conectar ao Google pela página:** com o app do Google configurado, é só tocar em "Conectar" e autorizar.
- **Nada disto vai para a IA:** a página só mostra para você.

**O resumo da manhã** (o modelo "Resumo do dia de manhã" nas Automações):
- todo dia às 7h, uma notificação com os compromissos que faltam, as tarefas que vencem e quantos e-mails não lidos;
- sem IA, e dos e-mails só o número;
- o nó "Meu dia (Google)" também serve em outras automações.

**O Google mais completo:**
- **Todas as agendas marcadas** (até 10), com o nome de cada uma. Uma que não deixar ler fica de fora, com aviso.
- **"Hoje" é o dia inteiro** (antes a manhã sumia). Eventos de vários dias dizem de quando a quando.
- **`gemini-code google hoje` e `amanha`:** o resumo do dia no terminal.

**Abrir pelo nome:**
- "abre o WhatsApp" e "o app do Nubank" também acham o app (antes só o nome sozinho).
- "abre esse vídeo no YouTube": o link abre no app pelo nome.
- Um nome com `;`, `$` ou crase é recusado antes de chegar ao aparelho.

**Corrigido:**
- **O fuso no celular:** se o Node do Termux achar que está em UTC, o gemini-code usa o fuso do Android. Sem isso,
  a agenda e os lembretes sairiam 3 horas adiantados em São Paulo.

**Testado:**
- 13 testes do "Meu dia" e do resumo, com o "Google" falso (agora em `tests/fixtures/googleFalso.js`).
- A página num Chromium: conectar, o dia, os links só do Google, o compromisso, a entrada que acabou e o celular.
- Não foi testado contra o Google de verdade, nem num celular.

## 0.68.0 — o Google (Gmail, Agenda e Tarefas) e abrir os apps do celular pelo nome

Você pediu para ele ver o Gmail, a agenda do Google e controlar os apps. Guias: `docs/GOOGLE.md` e
`docs/CONTROLE.md`.

**O Google** (`gemini-code google`, a ferramenta `google`, o plugin "Google" e a aliada "secretaria"):
- **Ler:**
  - os e-mails, com a mesma busca do Gmail ("from:banco", "is:unread");
  - um e-mail inteiro, com os anexos só pelo nome;
  - quantos não lidos;
  - a agenda de hoje, de amanhã, da semana, do mês ou de um período;
  - as tarefas pendentes.
- **Marcar um compromisso:** o Google Agenda abre com tudo preenchido, e você toca em Salvar. No site, ele vira um
  botão. A IA nunca diz que marcou antes de você salvar.
- **Só leitura:** não envia e-mail, não apaga e não muda nada no Google. Cada leitura pergunta antes ("s", "n" ou
  "sempre"). Nunca numa rotina nem para um convidado.
- **Com o seu próprio app do Google** (o passo a passo leva uns 10 minutos):
  - você entra pelo navegador do celular;
  - as chaves ficam numa pasta protegida e secreta, que a IA não lê;
  - `gemini-code google sair` revoga no Google.
- **A entrada vale 7 dias** no modo de teste do Google. Depois, é só `gemini-code google entrar` de novo.
- **A secretaria** agora lê a agenda, os e-mails e as tarefas, além de mandar WhatsApp e ligar. Se ela já existia:
  `gemini-code aliados editar secretaria --ferramentas secretaria`.

**Abrir os apps pelo nome** (a ferramenta `adb` e `gemini-code adb abrir|fechar`):
- **O nome como a gente fala:** "abre o WhatsApp", "fecha o Nubank", `gemini-code adb abrir mercado pago`. Os 67
  apps conhecidos ("zap", "insta", "Caixa Tem", "configurações") e os outros pelo nome do pacote.
- **No celular e na TV:** ele escolhe só entre os instalados. "Netflix" abre o app do celular no celular e o da TV na
  TV.
- **Sem chutar:**
  - com dois possíveis, ele pergunta qual;
  - "watsap" vira sugestão e não abre nada.
- **A pergunta mostra o app de verdade** ("abrir o app WhatsApp (com.whatsapp)"). As regras "permitir" e "negar"
  escritas com o pacote valem para o nome.
- **O que apaga continua só com o pacote:** desinstalar e limpar os dados nunca vão pelo nome.
- **`gemini-code adb apps`** mostra o nome ao lado do pacote: "WhatsApp (com.whatsapp)".
- **Rotina:** guarda o pacote, para abrir sempre o mesmo app. Se você escrever o nome, o erro já diz o pacote.

**Testado:**
- **O Google:** 28 testes, com um "Google" falso que confere o PKCE, o `state` e cada pedido. Não foi testado contra o
  Google de verdade: a rede do ambiente de desenvolvimento não chega lá.
- **Abrir pelo nome:** 12 testes, num adb falso, com a lista de apps de um celular comum e de uma TV. Não foi testado
  num aparelho de verdade.

## 0.67.0 — o estúdio de música (criar, copiar um instrumento, ver uma música) e a foto clara

Você pediu para ver e criar música, copiar um instrumento e deixar a imagem clara. Guias: `docs/MUSICA.md` e
`docs/CLAREAR.md`.

**O estúdio de música** (o ☰ do chat › Música, ou `gemini-code musica`):
- **Criar:**
  - o quadriculado das notas, com até 8 faixas: piano, piano elétrico, sintetizador, baixo, cordas, violão, sino e
    bateria;
  - "Compor um começo" no estilo (pop, rock, funk, lo-fi, sertanejo, eletrônica, bossa nova, calma);
  - tocar com o passo marcado;
  - desfazer e refazer (↶ ↷, Ctrl+Z);
  - "Repetir →" copia os compassos para os próximos;
  - abrir e exportar WAV, MIDI e .json.
- **Copiar instrumento:**
  - grave 3 segundos de uma nota (violão, teclado, a sua voz cantando "aaa") ou abra um áudio;
  - a página acha a nota ("Lá 2 (+2 cents)") e o som vira um instrumento que toca qualquer nota.
  - Ele copia o timbre de uma nota: não fala palavras e não imita a voz de ninguém.
- **Ver música:**
  - de um áudio: a onda, o espectrograma, o volume, o andamento (com o dobro ou a metade) e o tom (com o relativo);
  - a melodia de uma voz ou de um instrumento sozinho vai para o editor;
  - "Cantar uma melodia": cante ou assobie, e as notas aparecem;
  - um MIDI abre direto no editor.
- **A IA do estúdio:**
  - compõe músicas originais pela ferramenta `musica` (compor, propor, teoria, analisar);
  - a música aparece com "Ouvir" e "Usar esta música".
- **No terminal:** `gemini-code musica compor | analisar | teoria | acorde | exportar`. Os arquivos vão para
  `musicas/` e nunca sobrescrevem.
- **Atalhos:** o "Música" na lista do chat, o atalho do app instalado, o Termux:Widget ("Gemini Música") e o ícone
  "Gemini Música" no APK.

**A foto clara** (`gemini-code imagem melhorar`, a ferramenta imagem e o `--melhorar` do ajustar):
- **Mede a foto antes de mexer** (a luz, as zonas, a cor e o granulado) e escolhe o que fazer:
  - clareia a foto escura;
  - tira o granulado antes de clarear;
  - corrige o contraluz (o rosto clareia e o céu fica);
  - tira o véu da névoa.
  - Uma foto boa quase não muda.
- **Diz o antes e o depois:** "luz média 25% → 53%, granulado 2,9 → 1,0". As intensidades são leve, normal e forte.
- **Medido em cenas com a verdade conhecida:** a foto escura foi de 21,3 para 25,7 dB, e o SSIM de 0,66 para 0,93.
  O contraluz foi de 13,4 para 16,7 dB.

**Corrigido:**
- **O "melhorar" sem IA de um GIF animado** falhava ("o ImageMagick terminou sem criar a imagem"): cada quadro virava
  um arquivo. Agora usa só o primeiro quadro, como o "ajustar".
- **A documentação do app** dizia "cinco ícones" e não tinha o Treino. Agora lista os sete ícones do APK e os oito
  atalhos.

## 0.66.0 — o modo treino: academia série por série, futebol no campo e a carga das semanas

Você pediu um modo treino de academia (e, antes, o treinador de futebol). Guia: `docs/TREINO.md`.

**Academia** (a primeira aba da página Treino):
- **Montar:**
  - pelo objetivo (ganhar músculo, força, resistência, condicionamento), o nível e a divisão (corpo todo, AB, ABC, em
    casa), cabendo no tempo que você tem;
  - 36 exercícios com as dicas de técnica e os cuidados;
  - as linhas de segurança em todo treino (aquecer, dor no peito ou tontura é parar, liberação médica para quem
    precisa).
- **Série por série:**
  - "Fiz a série" anota as repetições e a carga;
  - o descanso conta sozinho, com bipes e apito;
  - "+30 s", "Pular o descanso" e "Desfazer a última série";
  - prancha e esteira contam o tempo;
  - a tela fica acesa, e recarregar não perde nada.
- **A carga de hoje:** pela dupla progressão (o topo da faixa em todas as séries? suba 2,5 kg, ou 5 nas pernas), já no
  campo da carga.
- **O progresso:** a última vez e a melhor série de cada exercício, com o 1RM estimado. Depois do treino A, a página
  já sugere o B.

**Futebol:** o treino do treinador no campo. O relógio grande muda de cor por fase, com o apito, os bipes, a voz, a
água a cada 15 minutos, "+1 min", pausar e pular. Os jogos reduzidos apitam cada bloco.

**Por tempo:** blocos com tempo ou séries de trabalho e descanso, para corrida, HIIT e alongamento.

**Em todos:**
- **A PSE no fim:** quanto cansou, de 0 a 10, vezes os minutos.
- **A carga das semanas:** o gráfico de 28 dias, os últimos 7 dias, a média de 4 semanas, o ACWR (com "—" antes de 3
  semanas de registros) e a monotonia.
- **O registro** fica numa pasta protegida e secreta.
- **A IA da página:**
  - monta treinos de academia e de futebol, que aparecem com "Usar este treino";
  - lê o progresso e a carga;
  - para anotar um treino contado na conversa, pergunta antes.
- **No terminal:** `gemini-code treino` (academia, progresso, registrar, carga, lista, apagar).
- **Atalhos:** o "Treino" na lista do chat, o atalho do app, o Termux:Widget e o ícone "Gemini Treino" no APK.

**Corrigido:**
- **O treinador de futebol** dava minutos negativos num treino de 20 a 29 minutos (desde a 0.52.0): "Volta à calma —
  -4 min". Agora todo treino de 20 a 150 minutos fecha a conta, com pelo menos 2 minutos de volta à calma.
- **Dois arquivos do código** (a limpeza de texto e o antivírus) tinham caracteres de direção invisíveis (bidi)
  escritos direto em três expressões. Esse é o truque do "Trojan Source": o código aparece diferente do que roda.
  - Eles viraram escapes (`\u202e` e afins), sem mudar o que fazem.
  - Um teste novo confere todos os arquivos do programa (`tests/codigoLimpo.test.js`).
- **Um teste novo** confere, em cada página, que nenhum id se repete e que todo id usado pelo script existe (o erro do
  "+" das automações não volta).

## 0.65.0 — as conversas guardadas, como no ChatGPT, e os plugins

Você pediu para ver as conversas passadas, como no ChatGPT (as antigas e as novas), e plugins.

**As conversas** (`docs/CONVERSAS.md`):
- **Guardadas sozinhas:** no site, cada conversa fica guardada no fim de cada resposta. Antes, fechar o site perdia
  tudo, e "Nova conversa" apagava a atual.
- **A lista do lado do chat:**
  - agrupada como no ChatGPT (Fixadas, Hoje, Ontem, Últimos 7 dias, Últimos 30 dias e Mais antigas);
  - a busca, e "Nova conversa";
  - o botão ⋯ de cada conversa: renomear, fixar, exportar em Markdown e apagar.
  - No celular, o ☰ abre a lista por cima da conversa.
- **Abrir uma antiga e continuar:**
  - volta o aliado dela (ou o agente geral, com um aviso, se ele sumiu);
  - voltam as fotos e os vídeos que ainda existem, conferidos de novo.
- **O título** vem da primeira mensagem, e a aba do navegador mostra o título da conversa aberta.
- **No terminal:** `gemini-code conversas` (listar, buscar, ver, exportar, renomear, fixar, apagar).
- **Onde ficam:** `~/.gemini-code/conversas`, uma pasta protegida e secreta. A IA não lê nem grava ali pelas
  ferramentas de arquivo, então uma conversa falsa plantada não volta para o contexto.

**Os plugins:**
- **A página Plugins** (no fim da lista) e o comando `gemini-code plugins`:
  - as 18 ferramentas extras (câmera, saúde, redes, xadrez, Bíblia, automações...), cada uma com nome e descrição, para
    ligar no chat comum;
  - as sensíveis explicam o que muda e pedem um "sim" a mais (cada uso continua perguntando);
  - os aliados (como os GPTs), com "Conversar";
  - os conectores MCP (só o nome e o tipo: o comando, as variáveis e o endereço podem ter segredo e não aparecem) e as
    skills.

**O topo do chat no celular:** com sete botões, ele já transbordava. As páginas (Design, Xadrez, Bíblia, Automações)
foram para o fim da lista do lado, e o topo ficou com a lista, o modo voz, o "até terminar" e a nova conversa.

**Corrigido: as janelinhas de pergunta com toques rápidos** (plugins, menu da conversa, Bíblia, xadrez e automações):
- **O problema:** o Chrome avisa que uma janelinha fechou só um instante depois. Fechar e tocar de novo antes disso (um
  toque rápido, um celular ocupado) fazia o aviso atrasado cair na pergunta nova:
  - ela se respondia "não" sozinha, ainda na tela, e o "sim" da pessoa se perdia;
  - um "Cancelar" seguido de um "Ligar" ligava duas vezes, como se o "Cancelar" fosse "sim";
  - o nome digitado no "renomear" se perdia ao abrir o menu de outra conversa.
- **A correção:** as páginas abrem as janelinhas por `abrirDialogo` (`comum.js`). Cada vez termina uma vez só, com o
  botão e os campos dela.
- **Os testes:** o teste do navegador reproduz os três casos, e falha com o código antigo.

**Corrigido: o "+" do zoom nas automações não fazia nada** (desde a 0.64.0). Ele e o botão "Mais" tinham o mesmo id: o
"+" ficou sem ação, e o "Mais" aproximava a tela além de abrir o menu. O "Mais" agora é `btn-opcoes`, e o teste
confere os dois.

## 0.64.0 — o serviço de rotinas confiável no celular, as APIs nas automações e a previsão do tempo

Você pediu para melhorar ainda mais.

**O serviço de rotinas** (o que roda as automações, os lembretes e as rotinas no horário):
- **Corrigido: dois serviços rodavam tudo duas vezes.** Ligar o `gemini-code routines service` duas vezes (duas sessões
  do Termux, por exemplo) deixava dois agendadores: um agente gastava em dobro e um post saía duas vezes. Com a mesma
  porta, o segundo caía, mas antes podia marcar uma rotina como "rodando" e deixá-la presa.
  - Agora há uma trava: o segundo diz "já está rodando" e não liga.
  - Um serviço que perde a trava para sozinho.
  - Um serviço morto à força deixa a trava velha, e o próximo assume.
- **O celular acordado:** no Termux, o serviço segura o `termux-wake-lock` (com a tela apagada, o Android congelava o
  processo e nada rodava no horário) e solta ao parar. `--sem-acordar` desliga isso.
- **`gemini-code routines parar`** e **`routines boot`**: este último liga o serviço junto com o celular, pelo app
  Termux:Boot. Ele pergunta antes e nunca grava por cima de um script que não é dele. `routines status` mostra se o
  serviço está rodando.
- **Corrigido: o Ctrl+C e o SIGTERM saíam sem o serviço parar direito.** A limpeza geral do gemini-code chamava
  `process.exit` antes. Agora o serviço para com calma; e qualquer saída (até o terminal fechado) solta a trava e o
  wake lock.
- **A API das rotinas é um extra:** com a porta ocupada, o agendador continua. E o token novo só aparece numa tela de
  verdade (nunca num log).
- **Na página de automações:** o botão **Ligar agora** na faixa vermelha. A página sabe se o serviço está ligado pela
  trava, em qualquer porta.

**As automações:**
- **APIs:** a resposta JSON de um site vira variável, como `{{tempo.json.daily.temperature_2m_max.0}}`. Só os campos
  da própria resposta contam (nada herdado), e listas são lidas pela posição.
- **A previsão do tempo** (Open-Meteo, sem chave; só a latitude e a longitude saem, com duas casas):
  - os modelos "Avisar se vai chover amanhã" e "Previsão do tempo de manhã";
  - `--cidade` com as 27 capitais (ou `--lat`/`--lon`), e no editor a cidade no topo do painel do nó.
- **O editor, botão ⋯:** o histórico das execuções (tocar mostra cada nó no quadro), duplicar, exportar o `.json` e
  importar.
- **Corrigido: no "Se", um valor vazio contava como 0** (`Number('') === 0`), então "vazio é igual a 0" dava sim. Agora
  só um número escrito como número é número. O resumo virou frase: `"85" é maior que "60" → sim`.
- **Os cartões:** o do "Abrir um site" mostra só o site e o caminho, e os nós ficam mais espaçados (um endereço longo
  encavalava os cartões).

**Não testado de verdade:**
- o Open-Meteo (a rede deste ambiente bloqueia: o formato veio da documentação e de exemplos públicos);
- o `termux-wake-lock` e o Termux:Boot num celular.

Os testes rodam o serviço de verdade como processo: dois ao mesmo tempo, Ctrl+C, `parar`, terminal fechado e morto à
força.

## 0.63.0 — automações por nós: o gemini-code trabalha sozinho, agora ou depois

Você pediu "nodes" para fazer uma ação automática na mesma hora ou depois.

**Novo** (`docs/AUTOMACOES.md`):
- **O editor de nós** (`gemini-code automacao`, o botão "Automações" no chat do site e o atalho do app), como o n8n:
  - os nós ligados por linhas; o **+** de um nó adiciona o próximo, e o "Se" tem **+ sim** e **+ não**;
  - arrastar os nós e o fundo; zoom com Ctrl+roda ou com dois dedos (pinça) no celular; "ver tudo";
  - o painel do nó escolhido, com as variáveis dos nós de antes (`{{site.status}}`, `{{agora.hora}}`);
  - desfazer (↶ ou Ctrl+Z), e o teclado (Tab, Enter abre, Delete apaga);
  - salvar (o erro diz qual nó e abre o painel dele), rodar agora (cada nó fica ✓ ou ✗, e o caminho por onde a
    execução passou fica verde), ativar/pausar e apagar.
- **Os gatilhos:** só quando você manda, uma vez numa data, todo dia numa hora (com os dias da semana) ou a cada X
  minutos ou horas.
- **Os nós:** avisar (notificação), esperar, abrir um site (status e texto), "Se" (oito comparações), agente (IA),
  versículo do dia, antivírus nos downloads, TV/celular por adb (só passos seguros) e anotar.
- **Seis modelos prontos:** versículo de manhã, avisar se o site cair, antivírus nos downloads, resumo do projeto,
  beber água e "me lembrar depois".
- **Agendar** usa o serviço de rotinas (`gemini-code routines service`): uma automação ativa vira uma rotina `fluxo`.
  A página avisa quando há automação ativa e o serviço não responde.
- **A IA ajuda, mas só propõe:**
  - a ferramenta `automacao` monta e confere, e a proposta aparece no quadro como rascunho;
  - você revisa e salva, e "Desfazer" volta ao que estava;
  - ela não tem como salvar, ativar nem rodar.
- **No terminal:** `automacao listar | modelos | criar MODELO [--hora --minutos --url --quando --ativar] | rodar |
  ativar | pausar | remover | historico | importar | exportar`.

**O app (APK 0.63.0)** (`docs/APP.md`):
- três ícones novos, **Gemini Xadrez**, **Gemini Bíblia** e **Gemini Automações**, cada um com o seu desenho (o
  tabuleiro, o livro com a cruz e os nós). Cada um roda um comando fixo no Termux; o app continua sem internet;
- `gemini-code app atalho` cria os mesmos três no Termux:Widget;
- no app instalado pelo Chrome, os atalhos do xadrez, da Bíblia e das automações (ao segurar o ícone) ganham o
  desenho deles.

**Segurança:**
- **As automações ficam em `~/.gemini-code/automacoes`**, uma pasta protegida: a IA não grava nela pelas ferramentas
  de arquivo.
- **Tudo é conferido de novo** ao salvar e ao rodar: os tipos, os campos, as ligações e os laços.
- **O agente** roda como numa rotina: só leitura por padrão, as perguntas viram "não" e ele não tenta de novo. O texto
  que vem de outros nós (a página de um site) entra no pedido marcado como dado, não como ordem.
- **O "Abrir um site"** passa pelo `src/redeSegura.js`. Um endereço da sua rede sem `ROUTINE_ALLOW_PRIVATE_TARGETS=1`
  faz o nó falhar com a explicação, em vez de dizer que o site caiu.
- **A conversa do site espera** enquanto uma automação roda, porque as perguntas dela seriam recusadas sem você ver.

**Corrigido:** o `fetchComDnsFixado` (src/redeSegura.js) só conferia o endereço de um nome. Um IP escrito na URL
(`http://127.0.0.1/`, `http://[::1]/`, `http://2130706433/`) conectava direto: o Node não chama o `lookup` para IP.
As rotinas e o `web_fetch` já conferiam antes de chamar, então nada passava por eles. Agora o próprio
`fetchComDnsFixado` recusa, e quem chamar não precisa lembrar.

**Não testado de verdade:** a notificação no seu celular (precisa do Termux:API) e o serviço de rotinas rodando por
dias. Os testes rodam o motor de verdade com o mundo de fora falso, o editor num Chromium de verdade e o "Abrir um
site" contra um servidor local.

## 0.62.0 — a Bíblia: ler, ouvir, versículo do dia, planos de leitura e a IA que estuda junto

Você pediu "sobre a Bíblia".

**Novo** (`docs/BIBLIA.md`):
- **O texto, com licença:** o gemini-code não traz texto bíblico no programa.
  - `gemini-code biblia baixar` instala a Bíblia Livre (Creative Commons Atribuição 4.0) do eBible.org, um endereço
    fixo, só https, e confere o redirecionamento, o tamanho e o prazo. Depois disso funciona sem internet.
  - `biblia importar` traz outra tradução que você possa usar (USFM em ZIP, pasta ou arquivo, ou VPL).
  - Os livros deuterocanônicos entram quando a tradução os tem.
- **As referências em português:** "João 3:16", "Jo 3,16" (a vírgula católica), "1 Co 13", "I Samuel 3",
  "Salmo 23", "Jd 5" (livro de um capítulo) e "Jó" com acento (sem acento, "Jo" é João).
- **A página `/biblia`** (o botão "Bíblia" no chat e o atalho no app):
  - ler com a letra do tamanho que você quiser e ouvir versículo por versículo;
  - marcar versículos (favoritar, copiar, perguntar à IA);
  - o versículo do dia, o plano de leitura com a leitura de hoje, o progresso e os atrasos;
  - a busca, e a IA com o capítulo aberto (o texto lido do disco pelo servidor).
- **Os planos:** a Bíblia em 1 ano, o Novo Testamento em 90 dias, os Evangelhos em 30, os Salmos em 30 e Provérbios
  em 31. Cada capítulo uma vez, dias do mesmo tamanho. Também `biblia lembrete HH:MM` (um aviso por dia, sem IA).
- **As ferramentas** (sob demanda):
  - `biblia` (o texto: ler, buscar, versículo do dia) é a única que o site liga;
  - `biblia_plano` (o plano e os favoritos) é pessoal e pergunta antes de trocar ou parar o plano.
- **O aliado "biblia":**
  - cita só da tradução instalada e separa o texto da interpretação;
  - respeita as tradições, não ataca ninguém e não pressiona;
  - passa o CVV (188) se a pessoa falar em se machucar.
- **Protegido:** a IA não grava nos textos instalados (nada de "versículo" falso), e não lê o plano nem os favoritos
  pelas ferramentas de arquivo (prática religiosa é dado sensível).

**Corrigido:** a seta de voltar das páginas de xadrez e da Bíblia saía azul de link.

**Não testado de verdade:** o download do eBible.org (este ambiente bloqueia o endereço). Os testes usam um
eBible.org de mentira e um texto inventado.

## 0.61.0 — xadrez que joga e ensina

Você pediu que o gemini-code jogasse xadrez e ensinasse.

**Novo** (`docs/XADREZ.md`):
- **A página de xadrez** (`gemini-code xadrez`, ou o botão "Xadrez" no chat do site):
  - tocar ou arrastar as peças; contra a máquina (níveis 1 a 8) ou contra outra pessoa no mesmo aparelho;
  - a janela para escolher a peça da promoção; virar o tabuleiro;
  - a partida fica guardada na página e joga até sem internet (o motor roda no navegador, num Web Worker).
- **O professor:**
  - comenta cada lance: a nota (ótimo, bom, imprecisão, erro, erro grave), o que o lance faz, e o melhor quando
    havia um;
  - "Tentar de novo" e "Mostrar o melhor" (a seta verde);
  - dica em três passos (a peça, a ideia, o lance), análise com setas e a barra de quem está melhor;
  - "Revisar a partida": todos os seus lances, com "Ver" em cada erro;
  - avisa as armadilhas de abertura que a busca curta não enxerga (Blackburne-Shilling, Légal, elefante, Englund,
    pastor, louco);
  - conta o lance da máquina e avisa quando ela deixou uma peça sem defesa.
- **Problemas e lições:**
  - mates em 1, garfo, espeto e cravada, conferidos pelo motor nos testes;
  - oito lições, as de mate e a da oposição com "Praticar contra a máquina".
- **PGN e FEN:** copiar a partida, e colar uma partida ou uma posição.
- **A IA na página:**
  - a partida vai junto, refeita lance a lance pelo servidor (um lance ilegal recusa o pedido);
  - a ferramenta `xadrez` é ligada nesta execução;
  - o que ela "mostra" chega ao tabuleiro como setas e casas marcadas.
- **A ferramenta `xadrez`** (sob demanda): analisar, avaliar um lance, dica, explicar, legais, jogar uma sequência,
  lance da máquina, abertura, PGN, problemas, lições e mostrar no tabuleiro.
  - Só calcula: não lê arquivos, não usa a rede, não pergunta.
  - A busca roda num worker_thread com prazo, e o Ctrl+C ou o "Parar" cortam na hora (`src/emAndamento.js` ganhou
    `acompanharTarefa`).
- **No terminal:**
  - `xadrez jogar`: o tabuleiro colorido, com dica, voltar, analisar e PGN;
  - `xadrez analisar` (FEN, PGN ou lances), `xadrez problema` e `xadrez licao`;
  - `xadrez aliado`: o professor, que nunca joga "de cabeça", e não ajuda a trapacear numa partida em andamento.
- **O app instalado:** o atalho "Xadrez" no ícone e as páginas do xadrez no cache.

**Honesto:** a máquina é boa para aprender, mas não é o Stockfish. No celular ela olha uns 5 a 8 lances à frente, e a
nota do professor vem de uma busca curta.

## 0.60.0 — antivírus: varrer arquivos e downloads, quarentena e a vigilância dos downloads

Você pediu que o gemini-code fosse antivírus também.

**Novo** (`docs/ANTIVIRUS.md`):
- **`gemini-code antivirus`:** varre um arquivo, uma pasta ou os downloads (`antivirus downloads`). Nada é executado.
- **Detecções:**
  - o arquivo de teste EICAR;
  - o ClamAV, quando instalado (uma vez só para a varredura inteira);
  - a lista de malware da Team Cymru, pelo DNS: só o SHA-256 sai;
  - o VirusTotal com a chave grátis da pessoa: só o hash, no endereço fixo, a chave no cabeçalho. 3 ou mais motores
    é PERIGO, 1 ou 2 é ATENÇÃO, e a conta grátis limita a 4 consultas por minuto.
- **Sinais:**
  - disfarce: inversão de direção no nome, extensão dupla, "foto" que é programa;
  - APK com acessibilidade junto com SMS, sobreposição, administrador ou notificações (os golpes de banco), ou com
    nome de banco fora da loja;
  - scripts: shell reverso, apagar tudo, bomba de processos, mandar SMS/contatos/localização ou senhas para fora,
    resgate, código escondido, mineração, baixar e rodar, se instalar para sempre;
  - macro do Office, PDF que roda coisas, ZIP armado, página de login salva, SVG com script, programa compactado ou
    minerador.
- **Quarentena:**
  - `isolar` tira do lugar sem apagar, sem permissão de execução, numa pasta que a IA não lê nem grava;
  - entre discos, a cópia é conferida pelo SHA-256 antes de apagar o original;
  - `restaurar` nunca sobrescreve; `apagar` remove de vez;
  - os três perguntam sempre.
- **`antivirus vigiar --agir`:** vigia os downloads. Espera o arquivo parar de crescer, isola o que um motor
  detectou e avisa por notificação o resto.
- **A ferramenta `antivirus`** (sob demanda): entra no aliado "guardiao". Numa rotina só verifica; um convidado só
  verifica dentro do projeto.
- **Também:** `antivirus chave` (digitada sem aparecer, protegida do modelo), `antivirus clamav` e `antivirus teste`.

**Honesto:** nunca diz "é seguro"; "nada encontrado" vem com o aviso de que nenhum antivírus pega tudo.

**Corrigido:** os padrões do antivírus e da engenharia reversa estão escritos de um jeito que não "batem" no próprio
código do gemini-code. A pasta do gemini-code fica de fora das varreduras de pasta: os testes dele têm exemplos de
comandos perigosos, de propósito.

**Não testado de verdade:** o ClamAV, a Team Cymru e o VirusTotal foram testados com respostas no formato real (um
clamscan de mentira, um DNS de mentira, uma API de mentira): este ambiente não tem o ClamAV e bloqueia esses
endereços.

**Testes:** +13.

## 0.59.0 — criador de design como o Figma, o app no celular (Android e iPhone) e menos crédito do Gemini

Você pediu um criador da web como o Figma, com mudar as letras e desenhar com caneta, lápis e pincel para a IA
entender. Pediu também um APK, uma versão para iPhone e que o gemini-code gaste muito menos crédito fazendo o mesmo.

**Novo:**
- **Criador de design** (`gemini-code design`, o botão **Design** do site; `docs/DESIGN.md`):
  - **quadros** de celular, tablet, computador, post, story, capa do YouTube e A4;
  - **formas:** retângulo, elipse, linha e seta, com cantos, borda tracejada e sombra;
  - **texto** com fonte, tamanho, peso, itálico, sublinhado, riscado, espaço entre letras, altura da linha,
    alinhamento, maiúsculas e minúsculas, contorno e largura fixa;
  - **a sua fonte** (TTF, OTF, WOFF), que vai junto no design e nas exportações;
  - **desenho:** lápis, pincel que engrossa com a pressão da caneta, marca-texto, caneta de curvas como a do Figma e
    borracha;
  - **imagens** do aparelho, coladas ou arrastadas;
  - **mexer:** seleção com alças, girar, encaixe com guias, alinhar e distribuir, camadas (travar, esconder, ordem),
    copiar e colar, desfazer;
  - **tela:** zoom com dois dedos, atalhos de teclado;
  - **salvar e exportar:** salva sozinho; exporta PNG, SVG, site (HTML) e o arquivo do design.
- **A IA vê o quadro e mexe nele:**
  - a página manda a imagem do quadro e o estado dele em texto;
  - a ferramenta `design` (nova, sob demanda) cria, muda, apaga e exporta;
  - a página recarrega na hora, e desfazer volta ao que era antes da IA;
  - o aliado **designer** (`gemini-code design aliado`) entende o seu rabisco e transforma em tela de verdade.
- **App no celular** (`docs/APP.md`):
  - **o site virou app instalável:** manifesto, ícones desenhados pelo próprio gemini-code e service worker. Com o
    gemini-code desligado ele abre e diz como ligar;
  - **`gemini-code app atalho`:** ícones do Termux:Widget;
  - **o APK do Android:** `app/android`, dois ícones que abrem o Termux e o site, construído pelo workflow
    "APK do Android";
  - **`gemini-code app android preparar`** liga o `allow-external-apps`, perguntando antes;
  - **o criador sozinho para o iPhone** (`gemini-code design app PASTA`): salva no aparelho, usa a sua chave do
    Gemini e abre sem internet.
- **O site já aberto é reaproveitado:** um segundo `gemini-code site`/`design` (ou o atalho tocado de novo) abre a
  página no site que já está rodando, em vez de "porta em uso".
- **Menos crédito do Gemini, mesmo esforço** (`docs/ECONOMIA.md`):
  - o começo do pedido fica igual de um passo para o outro (o cache implícito do Gemini cobra 90% menos nos tokens
    repetidos);
  - uma leitura repetida com o mesmo resultado não é reenviada;
  - `config set-pensamento auto|economico|baixo|alto`, com o campo certo para Gemini 3 e 2.5, e de volta sem ele se a
    API recusar;
  - o `/custo` mostra os tokens que vieram do cache e os de pensamento.

**Segurança:**
- **Os designs:**
  - ficam em `designs/` do projeto, com nomes saneados, sem seguir link e com gravação atômica e `.bak`;
  - tudo passa por um validador (cores só em hexadecimal, fontes só com letras, imagens e fontes só como `data:` dos
    tipos certos, números com limite);
  - o SVG e o site exportados escapam todo texto.
- **Conflitos:** a página não grava por cima de uma versão que a IA ou outra aba mudou.
- **O site:**
  - a CSP continua fechada (agora com fontes `data:`, o manifesto e o service worker, todos do próprio site);
  - `/api/design/salvar` aceita até 48 MB e a conversa até 6 MB (a imagem do quadro); as outras rotas seguem com
    64 KB.
- **O registro do site aberto** (`~/.gemini-code/site-aberto.json`) guarda a chave da execução: o modelo não lê nem
  grava.
- **O APK** não tem internet, e o comando que ele pede ao Termux é fixo.

**Corrigido:** uma página com um painel escondido (o atributo `hidden` perdia para o `display` da classe) seguia por
cima, pegando os toques.

**Não testado de verdade:**
- o APK não foi construído aqui (sem o Android SDK). O Java compila contra a API do Android nos testes;
- a economia não foi medida com o Gemini de verdade: os testes conferem o pedido com uma API falsa.

**Testes:** +33 (o criador num Chromium de verdade: desenhar, escrever, trocar a fonte, exportar e a IA mexendo; o app
sozinho como iPhone).

## 0.58.0 — proteção do celular: tela preta e controle remoto, anúncios e +18, Wi-Fi, golpes e senhas

Você pediu proteção para ninguém deixar a tela preta, mexer no celular ou bloquear você, e para tirar na hora. Pediu
também proteção na web contra anúncios e +18, no Wi-Fi com VPN, e as funções "cyber".

**Novo** (`docs/PROTECAO.md`):
- **`gemini-code protecao`:** o relatório do celular, com nota de 0 a 100. Ele olha o aparelho (a data da atualização
  de segurança, o bootloader, o root, a senha de bloqueio, a criptografia, a depuração e o Play Protect), os apps e a
  rede. Usa o adb do próprio celular, sem root e sem computador, e `protecao ajuda` mostra como ligar uma vez.
- **Os apps que escurecem a tela, controlam o celular ou bloqueiam você:** para cada app, quem tem sobreposição
  (a tela preta), acessibilidade (o controle remoto dos golpes), administrador (bloquear, apagar, impedir a
  desinstalação), leitura de notificações e SMS (os códigos), teclado, VPN e gravação da tela. Também diz de onde o
  app veio (loja, arquivo, adb) e se ele esconde o ícone. Um golpe instalado por arquivo é PERIGO. Um gerenciador de
  senhas da Play Store, com os mesmos poderes, é só atenção. AnyDesk e outros apps de acesso remoto são avisados
  (o golpe da falsa central).
- **Tirar na hora:**
  - `neutralizar` tira os poderes e para o app, e dá para desfazer;
  - `remover` desinstala; se o app for administrador, abre a tela certa para você desmarcar;
  - `socorro` faz isso com todos os apps em perigo de uma vez;
  - `vigiar --agir` neutraliza sozinha um app de fora da loja que ganhar poderes perigosos enquanto ela roda, e
    avisa por notificação.
- **Web sem anúncios e sem +18:** `protecao dns familia` liga o DNS privado do Android no AdGuard Família, para o
  celular inteiro. Bloqueia anúncios, golpes e conteúdo adulto, com a Busca Segura. Há também os filtros `anuncios`,
  `adulto`, `rigoroso`, `seguranca`, `quad9` e `privado`. Antes de ligar, o comando testa a rede; depois, confere se
  funcionou. Se o celular ficaria sem internet, ele volta sozinho ao que era.
- **Wi-Fi e VPN:** `protecao rede` diz se o Wi-Fi é aberto ou usa WEP, se o roteador está com WPS e se há um portal de
  login. Também diz se alguém está no meio das conexões com cadeado (certificado errado), se alguém imita o roteador
  (ARP), se há VPN e se o DNS é criptografado. `protecao vpn` explica como ligar uma VPN de confiança.
- **Golpes:**
  - `protecao link` confere um link sem abrir: banco e governo imitados, letras de outro alfabeto, "1tau", encurtador,
    APK, e a lista de sites perigosos da Cloudflare;
  - `protecao mensagem` confere uma mensagem: falso parente, pedido de código, falsa central, instalar app ou
    compartilhar a tela, taxa dos Correios, prêmio, CPF.
- **Senhas:** `protecao senha` diz se a senha é forte e se já vazou. Ela é digitada sem aparecer, e só 5 caracteres do
  código dela saem do celular. `protecao senha gerar` cria uma senha nova.
- **O aliado "guardiao"** (`protecao aliado`): conversando, pelo chat, pela voz ou pelo site. A ferramenta `protecao`
  é sob demanda.
- **O instalador instala o adb** (`android-tools`), que a proteção, a TV e o video game usam. Se o adb falhar, a
  instalação continua, com aviso.

**Segurança:**
- Neutralizar e remover perguntam **sempre**, mesmo com uma regra "permitir".
- O Termux e os apps de fábrica nunca são mexidos.
- Os apps confiáveis ficam num arquivo que a IA não grava.
- A senha nunca vai para a IA.
- O link nunca é aberto.
- Numa rotina, a proteção só olha. Um convidado do cowork só confere link e mensagem.

**Não testado num celular de verdade:** os testes usam um Android de mentira, que responde como o `pm`, o `appops`, o
`settings`, o `dumpsys`, o `cmd wifi`, o `ip` e o `ping`.

**Testes:** +35.

## 0.57.1 — "Tela cheia" nas fotos e vídeos do site, e o CI verde no computador novo do GitHub

**Novo:**
- **Botão "Tela cheia"** em cada foto e vídeo da conversa do site: fundo preto, tela inteira, tela acesa e o vídeo
  repetindo, sem os controles por cima. É o jeito mais direto de ver o holograma que o agente acabou de fazer: toque,
  deite o aparelho e ponha a pirâmide. Tocar na tela, Esc ou o gesto de voltar fecha.

**Corrigido** (o computador que roda os testes no GitHub mudou entre a 0.56.0 e a 0.57.0, e dois testes passaram a falhar):
- **Engenharia reversa, "textos":** um texto mais comprido que 4.096 caracteres virava vários; agora conta UMA vez, como
  no `strings` (e mostra o começo, marcado como "texto longo"). No computador novo, o `/bin/ls` virou um programa
  grande, cheio de textos longos, e a conta deixou de bater. O teste também passou a usar a conta de textos ASCII
  separada da de UTF-16.
- **Vídeo HDR:** a marca de cor (BT.709) do vídeo convertido também vai dentro do próprio vídeo (no H.264), não só no
  arquivo. Num ffmpeg novo, as opções de cor da saída sozinhas podem não chegar ao arquivo, e o celular teria de
  adivinhar a cor. O vídeo HDR de teste é marcado dos dois jeitos.
- **CI:** quando um teste falha, o fim do log mostra só os testes que falharam, com o motivo.

**Testes:** +2 (o botão num Chromium de verdade; o texto longo contado como no `strings`).

## 0.57.0 — engenharia reversa: olhar por dentro de um APK, de um .exe ou de um mod, sem executar nada

Você pediu para ele fazer engenharia reversa.

**Novo** (`docs/ENGENHARIA_REVERSA.md`):
- **`gemini-code reversa ARQUIVO`:** o resumo de qualquer arquivo. O tipo de verdade (pela assinatura, não pelo nome),
  SHA-256, MD5, entropia e o principal do formato:
  - **APK:** pacote e versão, as permissões sensíveis com o que cada uma permite, quem assinou (e se foi com a chave
    de depuração), com que foi feito (Flutter, Unity, React Native...), o que o código chama do sistema (envia SMS,
    carrega código de fora, executa comandos...), endereços e os sinais que valem um olhar.
  - **`.exe` e `.dll`:** as DLLs e funções, as proteções (ASLR, DEP, CFG), o caminho do projeto de quem compilou, as
    funções que valem um olhar e os sinais de compactador.
  - **Programas do Linux e do Android (ELF):** bibliotecas, proteções (PIE, RELRO, canário, FORTIFY) e o que ele pode
    fazer pelos símbolos.
  - **JAR e mods de Minecraft:** por onde começa, que mod é e o que o código usa (comandos, rede, webhook do Discord,
    arquivos de contas).
  - **ZIP e documentos do Office:** nomes que tentam sair da pasta, nomes repetidos, senha, macros.
- **Mais doze ações:** `textos` (como o `strings`, com endereços, e-mails, caminhos e sinais), `manifesto`, `codigo`,
  `arquivos`, `simbolos`, `secoes`, `embutidos` (outros arquivos escondidos no meio), `mapa` (a entropia de cada
  trecho), `buscar` (bytes ou texto), `hex`, `comparar` e `desmontar` (pelo `objdump`, se houver).
- **`--dentro NOME`:** analisa um arquivo de dentro de um ZIP, APK ou JAR sem extrair.
- **`gemini-code reversa aliado`** cria o aliado "analista", para pedir em português pelo chat, pela voz e pelo site.

**Seguro por construção:**
- **Nada é executado.** É só leitura: não instala, não extrai para o disco, não altera.
- **Arquivos de segredos do gemini-code não abrem** (nem por um link), nem `/proc`, `/sys` e `/dev`.
- **O que sai de dentro do arquivo é dado de terceiros:** vai sem caracteres de controle e marcado como dado. O modelo
  não segue instruções escritas dentro de um arquivo.
- **Não é um antivírus,** e diz isso: os sinais mostram o que o arquivo PODE fazer.
- **Não quebra proteção de programa pago,** não ajuda em pirataria nem em trapaça. O aliado recusa.

**Testes (+42):**
- arquivos montados pela especificação de cada formato e conferidos por ferramentas de fora (readelf, objdump, o
  zipfile do Python);
- um programa de verdade (o próprio Node) com o mesmo resultado do `readelf`, e os textos iguais aos do `strings`;
- um JAR compilado na hora pelo `javac`: acha o que a classe faz e não acusa a que não faz;
- mais de 25 mil arquivos cortados e adulterados: toda ação responde com um texto ou com um erro explicado;
- tirando de propósito cada trava (segredos, `/proc`, a limpeza do texto, o teto da descompactação, o CRC, a
  conferência dos limites), os testes falham (conferido).

**Não testado:** um APK feito pelo Android Studio (este ambiente não tem as ferramentas do Android nem rede para
baixar um). O APK e o DEX dos testes foram montados aqui, seguindo a especificação.

## 0.56.0 — holograma de pirâmide: da sua foto, do seu vídeo e do próprio assistente

Você pediu para ele fazer holograma.

**Novo** (`docs/HOLOGRAMA.md`):
- **`gemini-code holograma FOTO_OU_VIDEO`:** a foto ou o vídeo vira as quatro vistas do holograma de pirâmide (o
  celular deitado, com uma pirâmide transparente no centro da tela). O vídeo sai com o som.
- **`--girar`:** a foto vira um vídeo em que ela gira como um cartão.
- **A borda some no preto** (padrão): a imagem deixa de parecer um quadrado solto no ar. `--borda reta` desliga.
- **`gemini-code holograma molde --tela 6.5`:** as medidas da pirâmide para a sua tela e um molde em tamanho real
  (`.svg`), com a linha de 5 cm para conferir a impressão. Com 6 cm de tela dá o molde conhecido: 1 x 6 x 3,5 cm.
- **No site, o assistente em holograma:** o botão "Holograma" do modo voz mostra a esfera em quatro vistas num fundo
  preto, com a tela acesa. Tocar em qualquer lugar da tela é o microfone.
- **Pelo agente:** "faz um holograma dessa foto" (ferramenta `imagem`, ação `holograma`) ou de um vídeo (ferramenta
  `video`). O resultado aparece na conversa.

**Cada vista virada do jeito certo:**
- O lado da pirâmide é um espelho a 45°: o que está longe do centro aparece mais alto, e a imagem fica invertida. Por
  isso cada vista sai com o topo para fora **e espelhada**. Um texto aparece legível dos quatro lados.
- Muitos vídeos prontos de holograma só giram cada vista: neles o texto aparece espelhado.

**Testes (+21):**
- um observador simulado (a tela, os quatro lados a 45° e o reflexo de cada ponto) confere que cada vista aparece em
  pé, sem espelhar, do mesmo tamanho e no mesmo lugar;
- com o ImageMagick e o ffmpeg de verdade, cada ponto da foto, do vídeo e da foto que gira cai onde essa conta manda;
- trocando de propósito uma vista por uma girada, os testes falham (conferido para a conta, o ImageMagick, o ffmpeg e
  a página);
- o modo holograma num Chromium de verdade: desfeita a conta de cada vista, as quatro são a mesma esfera ponto a ponto;
- a moldura (um PNG montado aqui, com os CRCs conferidos), o molde em milímetros, o comando e as ferramentas.

**Não testado:** um celular de verdade com uma pirâmide de verdade. A conta do reflexo foi conferida por simulação.

## 0.55.0 — WhatsApp, ligação e SMS; e o controle do video game

Você pediu para ele mandar mensagem no WhatsApp, fazer ligação "e etc", e controlar video game.

**Novo — telefone** (`docs/TELEFONE.md`):
- **`gemini-code telefone aliado`** cria a aliada "secretaria". Pelo site, com o microfone: "manda um WhatsApp para a
  minha mãe dizendo que chego às 8".
- **WhatsApp:** abre a conversa do número (ou do contato) com a mensagem já escrita, e você toca em enviar. O WhatsApp
  não oferece um jeito oficial de um programa enviar sozinho, e o gemini-code não finge ser o app nem aperta o botão.
- **Ligação:** abre o discador com o número. Com "direto" (no celular, pelo Termux:API) a chamada começa na hora, e
  isso pergunta **sempre**.
- **SMS e e-mail:** abrem o app com o texto pronto. O SMS também tem o "direto", que pergunta sempre.
- **Agenda:** "liga para a Mãe" procura o nome no celular. Com vários parecidos, a lista aparece para você escolher, e
  o modelo de IA só fica sabendo do escolhido.
- **Números conferidos:** o DDD precisa existir, e códigos com `*` ou `#` (os que desviam chamadas) nunca passam.
  Emergência (190, 192, 193, 188) e 0800 só abrem no discador.
- **No site, um botão que você toca:** "Abrir o WhatsApp", "Abrir o discador", com o destino e a mensagem embaixo. No
  Android 10 em diante, um app em segundo plano não pode abrir outro: com o site aberto no Chrome, o Termux não
  conseguiria abrir o WhatsApp, e o programa diria "abri" sem ter aberto. O seu toque abre de verdade. O "compartilhar"
  das redes sociais passou a usar o mesmo botão.

**Novo — video game** (`docs/JOGO.md`):
- **`gemini-code jogo aliado`** cria o aliado "gamer". Pelo site, com a voz: "pausa o jogo", "salva", "o que está
  rodando?".
- **RetroArch** (o emulador, na TV box, no PC, no celular): pausar, continuar, salvar e carregar o estado, avançar
  rápido, reiniciar, print, volume e mostrar uma mensagem na tela. Usa os comandos de rede do próprio RetroArch.
  - **"Pausar" não despausa:** o comando dele é um liga/desliga, então o gemini-code olha o estado antes.
  - **Não finge que mandou:** sem resposta do RetroArch, o aviso diz como ligar os comandos de rede.
- **Botões de um controle** num aparelho Android (celular, TV, TV box), pelo adb: `a`, `b`, `x`, `y`, direcionais,
  `start`... em sequência. Serve para menus e comandos simples, não para jogar em tempo real.
- **Ligar pela rede** um PC ou aparelho que você cadastrou (Wake-on-LAN).
- **O que não dá:** PlayStation, Xbox e Switch não têm um jeito aberto de receber comandos pela rede. Para esses, o
  agente diz que não dá, em vez de inventar.

**Segurança:**
- **Perguntas:** cada ação pergunta antes (uma regra no `permitir` dispensa). A ligação e o SMS diretos, e o que perde
  o jogo não salvo (carregar estado, reiniciar, fechar), perguntam sempre.
- **Sem ninguém olhando:** numa rotina agendada ou para um convidado do cowork, nada disso roda.
- **Endereços:** o IP do RetroArch e os aparelhos de ligar ficam no seu config, que o agente não grava. Só valem IPs
  da própria rede.
- **Ferramentas sob demanda:** `telefone` e `jogo` só entram num aliado que as use (ou no preset "central").

**Incluído do GitHub** (dois commits de 9/11, da conta dona do repositório): o site deixa de entregar um arquivo de
mídia que foi trocado depois de registrado (confere o tamanho e a data). Entrou também nas regras do `AGENTS.md`.

**Testes (+27):**
- telefone: os números, os links exatos, a agenda, o Termux:API com scripts no lugar dos comandos (permissão, prazo,
  comando plantado) e todas as perguntas;
- video game: um RetroArch de mentira falando por UDP de verdade, um `adb` de mentira que anota os argumentos, e o
  pacote de ligar conferido byte a byte por um socket de verdade;
- o botão da página num Chromium de verdade, no chat e na esfera: o endereço certo, e um endereço perigoso que nunca
  vira botão.

**Não testado:** num celular, num RetroArch, num aparelho Android e num PC de verdade. O WhatsApp abrindo pelo link, a
ligação pelo Termux:API e o RetroArch respondendo foram simulados.

## 0.54.0 — instalar sem tropeço, atualizar com um comando e o aviso do que está quebrado

Você colou o bloco de instalação e o `pkg` engoliu as linhas de baixo: o gemini-code nem chegou a ser atualizado, e o
ffmpeg ficou quebrado. Pediu também para melhorar o resto.

**Novo:**
- **`gemini-code atualizar`:** traz a versão nova com um comando só, no lugar de colar um bloco de linhas.
  - **O que mostra:** a versão de antes e a de depois, e os títulos do que mudou.
  - **Só avança:** um arquivo do gemini-code mexido à mão não é descartado. `--forcar` deixa igual ao GitHub, e só
    depois de você confirmar.
  - **`--ramo main`:** passa para outro ramo. Se o ramo atual sumiu do GitHub, o aviso já diz isso.
  - **Cada falha com o seu caminho:** sem internet, sem git, pasta que não veio do git.
- **O site avisa o que está quebrado, ao abrir:** o ffmpeg ou o ImageMagick instalado que não abre (com o conserto:
  `pkg upgrade`) e o pacote do Termux:API sem o app. O `gemini-code doctor` mostra o mesmo, no campo `midia`.
- **`install.sh` refeito** (instala ou conserta; pode rodar de novo):
  - o `pkg upgrade` vem antes de instalar qualquer coisa;
  - nenhum comando lê o teclado, então o que você colar não é engolido;
  - instala também o ffmpeg e o ImageMagick, sem parar se eles falharem;
  - quem já tem o Node não tem o Node trocado;
  - o comando `gemini-code` passa a apontar para a pasta instalada (um antigo no caminho deixava a versão velha
    respondendo).
- **"A porta está em uso" explicado:** quase sempre é o próprio site, aberto em outra sessão do Termux. Agora o
  aviso diz isso e manda usar o endereço de lá, ou fechar lá com Ctrl+C.

**Por dentro:**
- **`src/atualizar.js`:** busca só o ramo pedido, então funciona num clone raso de um ramo só (o do Termux). O git roda
  sem hooks e sem pedir senha, e um nome de ramo que viraria opção do git é recusado.
- **`src/diagnosticoMidia.js`:** cada programa é chamado com prazo, e o que ele abriu é encerrado. O teste do
  Termux:API usa um comando que não pede permissão, e só um programa que o agente não pode ter plantado.

**Testes (+14):**
- o `atualizar` com repositórios git de verdade (um "GitHub" numa pasta e um clone raso de um ramo só): avançar, o
  hook plantado que não roda, o arquivo mexido à mão, o ramo refeito, a troca de ramo, o ramo que sumiu;
- o diagnóstico: funcionando, quebrado, não instalado e o Termux:API que não responde;
- o `install.sh` de verdade num Termux de mentira. Sem a proteção, o teste mostra o `pkg` engolindo a linha colada
  ("gemini-code site --abrir"), como aconteceu com você.
- o comando `site` de verdade com a porta ocupada pelo próprio site e por outro programa.

**Não testado:** num Termux de verdade. O `pkg`, o `dpkg` e o `npm` dos testes são falsos.

## 0.53.3 — o ffmpeg quebrado por uma atualização pela metade, e o comando de instalar certo

Você colou o erro do `pkg install`: o ffmpeg subiu para a 9.0.2, mas o `libplacebo` dele ficou para trás
("CANNOT LINK EXECUTABLE ffmpeg: library libplacebo.so.387 not found"). Isso é uma atualização pela metade. O
comando que eu passei rodava `pkg update` e `pkg install` sem o `pkg upgrade` antes, e é isso que causa esse erro.

**Corrigido:**
- **O comando de instalar:** agora o `pkg upgrade` vem antes, sozinho. Ele atualiza o Termux inteiro de uma vez, e
  as linhas do gemini-code vêm num segundo bloco. Mudou no PR, no `README.md` e no `docs/MODO_SITE.md`.
- **A mensagem do erro:** quando o ffmpeg ou o ImageMagick nem abre porque falta uma biblioteca, o gemini-code agora
  diz o conserto: "Atualize tudo junto com pkg upgrade". Antes mostrava só a mensagem do sistema, em inglês.
  - **Onde vale:** em todo vídeo e foto do aparelho (editar, juntar, capa, melhorar, slideshow, ajustar a foto).
  - **Fora do Termux:** a dica é atualizar os pacotes do sistema (apt, brew).
- **O "info" do vídeo:** com o ffmpeg quebrado, ele dizia que o arquivo não tinha imagem. Agora diz que o ffmpeg não
  abriu.
- **A prancheta do treinador:** se o PNG falhar, o SVG fica salvo e o motivo aparece. Antes a prancheta inteira dava
  erro.

- **Fotos no ImageMagick 7** (o que o seu Termux instalou agora): ele guarda as cores com mais folga (HDRI) e não
  corta os valores sozinho entre uma conta e outra. Um filtro como o "quente" passava um vermelho acima do máximo para
  a saturação, e as partes claras podiam sair com a cor errada. Agora cada conta de cor é cortada (`-clamp`) antes da
  próxima. No ImageMagick 6, isso não muda nada.

**Testes (+4):**
- a dica para o linker do Android (a mensagem de verdade do seu Termux), do Linux e do macOS, e nada num erro comum;
- o ffmpeg e o ImageMagick com o `pkg upgrade`, e o `info`;
- a prancheta com um ImageMagick quebrado;
- o corte em todos os filtros de cor.

**Conferido lendo o código, sem rodar:** os comandos de foto e de vídeo contra o ImageMagick 7 e o ffmpeg 7 a 9 (nenhuma
opção usada foi removida), e o código contra as APIs que o Node tirou nas versões novas (nenhuma é usada).

**Não testado:** o ImageMagick 7.1.2 e o ffmpeg 9 de verdade. Aqui só há o ImageMagick 6.9 e o ffmpeg 6.1, e a rede
deste ambiente não deixa baixar os novos.

## Pendrives USB (ramo fix/ci-hdr-test-metadata, onde se chamava 0.57.0; entrou neste ramo na 0.84.0, sob demanda)

**Novo — ferramenta USB nativa:**
- Detecta unidades removíveis em Linux, volumes removíveis no Windows, volumes USB/externos no macOS e pontos OTG que o Android/Termux expõe.
- Lista pastas/arquivos e copia arquivos do projeto para o pendrive ou do pendrive para o projeto.
- Pode solicitar ejeção segura em Linux/macOS. No Windows e no Android/Termux, orienta a ejeção pelo sistema.
- A ferramenta pede confirmação para cada cópia e ejeção, bloqueia caminhos que escapem das áreas autorizadas, arquivos secretos e sobrescrita.
- Não formata, particiona nem apaga unidades.

**Testes e limites:**
- Testes automatizados usam volumes, respostas de lsblk e comandos simulados; não houve teste físico em pendrive.
- No Android/Termux, a detecção depende do OTG estar montado e acessível ao Termux. O acesso via Android Storage Access Framework ainda não foi implementado.
- A compatibilidade de ejeção depende do suporte do sistema (udisksctl no Linux; diskutil no macOS).

Guia: docs/PENDRIVE_USB.md.
## 0.53.2 — o microfone de verdade: o Chrome pergunta, o aviso diz onde está o bloqueio e o Termux ouve se o Chrome não deixar

Você mandou o aviso "O navegador não deixou este site usar o microfone": o microfone continuava recusado.

**Corrigido:**
- **O site não pedia de verdade:** a 0.53.1 consultava a permissão e, quando ela dizia "bloqueado", parava ali sem
  pedir. Agora, ao tocar no microfone, o site faz o pedido padrão do navegador ("Permitir que 127.0.0.1 use o
  microfone?"). É esse pedido que faz o Chrome perguntar, e que diz por que recusou.
- **O motivo exato:** cada recusa tem o seu aviso:
  - **o site bloqueado** e, quando o ícone do endereço diz que o site não tem permissões, **o Chrome inteiro**
    (Configurações do site › Microfone);
  - **o Android não deu o microfone ao Chrome**;
  - **o pedido fechou** sem resposta;
  - **o reconhecimento de voz recusou** com o microfone já liberado: o app Google, outro app ouvindo ou outro navegador.

  O fim do aviso traz o detalhe do navegador (`detalhe: ...`), que ajuda a achar o bloqueio.

**Novo — ouvir pelo Termux:**
- Rodando no Termux, se o navegador não deixar usar o microfone, o site ouve pelo app **Termux:API**, que tem a própria
  permissão do microfone. A mensagem vai sozinha, como no ditado, e daí em diante, nesta aba, o microfone é o dele.
  Tocar de novo cancela. Funciona no chat, na esfera e num navegador sem reconhecimento de voz.
- **Precisa:** do app Termux:API (da mesma loja do Termux) e de `pkg install termux-api`. Na primeira vez, o Termux:API
  pede a permissão: toque em Permitir e depois no microfone de novo.

**Por dentro:**
- **A rota nova:** `/api/ouvir` roda o `termux-speech-to-text`.
  - **O comando:** sem argumentos, e só um que o agente não pode ter plantado (fora das pastas em que ele grava, como o
    `bwrap`).
  - **Os limites:** um por vez, nunca no meio de uma resposta, prazo de 45 s. Fechar a página, tocar de novo ou "Parar"
    encerra o comando e o que ele abriu.
  - **O que volta:** só o texto ouvido, limpo. Ele não vai para o log.
- **O proxy do navegador:** quando a página desiste de um pedido, o pedido de saída também é cancelado. Antes ele ficava
  aberto até o servidor responder.

**Testes (+7):**
- a rota, com um Termux falso;
- o `termux-speech-to-text` trocado por scripts de verdade: o prazo e o cancelar, sem deixar processo órfão;
- o programa plantado, que não roda;
- o proxy;
- num Chromium de verdade, cada recusa e o Termux no chat e na esfera.

**Não testado:** o Chrome e o Termux:API de um celular de verdade.

## 0.53.1 — o erro do microfone aparece na tela, com o caminho certo

Você contou que a permissão não ia e o site dizia que não tinha permissão.

**Corrigido:**
- **O erro não aparecia na tela:** no chat, o erro do microfone ia só para o leitor de tela. Agora aparece na conversa,
  um de cada vez. O "não ouvi nada" é só um lembrete rápido.
- **Mensagem errada:** o "service-not-allowed" também dizia "permita o microfone". Esse erro não é o microfone: é o
  navegador que não deixa usar o reconhecimento de voz, então permitir não resolvia.
- **Cada erro com o seu caminho, no chat e na esfera:**
  - **microfone bloqueado:** Permissões › Microfone no Chrome, ou a permissão do próprio Chrome no Android;
  - **reconhecimento indisponível:** abrir no Chrome e conferir o app Google;
  - **microfone ocupado por outro app.**
- **Microfone já bloqueado para o site:** o chat explica como liberar sem tentar ouvir e falhar calado.

**Testes (+2):** as mensagens, e num Chromium de verdade os avisos no chat e na esfera. O teste falha no código anterior.

**Guia:** a tabela "Se o microfone não funcionar" em `docs/MODO_SITE.md`.

## 0.53.0 — um site só: conversa, voz, aliados, foto e vídeo no mesmo lugar

Você pediu "tudo em um só site": o modo voz e o resto juntos. Até a 0.52.0 eram duas páginas (chat e voz), e o aliado
ficava fixo enquanto o site estava aberto.

**Novo — o site com tudo:**
- **`gemini-code site --abrir`** abre o site completo, e o terminal mostra um link só. `--voz` abre direto na esfera.
  O `--chat` continua aceito, mas não precisa mais.
- **Com quem conversar, no topo:** o agente geral ou um dos seus aliados (o treinador, o central...).
  - **A troca:** começa uma conversa nova, porque cada um tem as ferramentas, a memória e as instruções dele.
  - **As sugestões:** a tela inicial passa a mostrar as do aliado.
- **O microfone na caixa de mensagem:** você fala, e quando para a mensagem vai. Uma mensagem falada ganha a resposta
  falada.
- **"Ouvir" em cada resposta:** lê a resposta em voz alta. Tocar de novo para, e o Esc também para.
- **Modo voz:** o botão no topo abre a esfera, com a mesma conversa e o mesmo aliado. Na esfera, o botão **Chat** volta.

**Por dentro:**
- **A rota nova:** `/api/aliado` troca de aliado.
  - **O que aceita:** só um aliado que existe, nunca no meio de uma resposta.
  - **A conversa nova:** a troca zera o histórico, os turnos e as mídias, então a conversa de um aliado não vai para outro.
  - **As travas:** a mesma chave da sessão e as mesmas de origem e de `Host`.
  - **Na página:** os nomes e as descrições vão limpos, como texto.
- **A voz:** o reconhecimento e a fala são os do navegador. Só o texto final da mensagem vai para o servidor.
- **Código compartilhado:** o texto para a fala agora é um só (`comum.js`), usado pelo chat e pela esfera.

**Testes (+5):**
- **Servidor:** a troca (lista limpa, conversa nova, só um que existe, nunca no meio, um aliado quebrado não troca nada,
  sem a chave nada).
- **Comando:** o `site` de verdade, com a lista de aliados do usuário.
- **Chromium de verdade:** o seletor, o ditado com a resposta falada, o "Ouvir" e o parar, e o vai e volta entre o chat
  e a esfera.
- **Simulados no Chromium:** o reconhecimento e a síntese de voz, porque aqui não há microfone, alto-falante nem
  internet.

**Não testado:** o microfone de um celular de verdade.

## 0.52.0 — o site só com a chave do Gemini, criar imagem, o modo até terminar e o treinador de futebol

Base: a 0.51.0 (no PR [#7](https://github.com/nejo27275-maker/Gemini-Code/pull/7)). Você pediu:
- o site funcionando só com a chave da API do Gemini;
- criar imagem;
- um modo que só para quando terminar;
- depois, a IA treinando futebol "feito o melhor treinador que já existiu", e o código ainda melhor.

**Novo — o site só com a chave do Gemini:**
- **Sem chave:** a página (chat e voz) mostra um cartão para colar a chave, com o link do Google AI Studio.
  - O servidor confere a chave com o Google antes de salvar. A conferência usa a lista de modelos, que não gasta cota.
  - A chave nunca volta para a página nem vai para o log.
  - O `gemini-code site` também avisa no terminal que falta a chave.
- **Com a chave:** a conversa do site vai direto para a nuvem. No modo híbrido (o padrão), as perguntas simples iriam
  para o modelo local, que talvez nem esteja instalado. Um aliado com modelo próprio continua com o dele.
- **Chave recusada no meio da conversa:** o cartão aparece de novo.
- **Com um aliado** (`gemini-code site --aliado treinador`): as sugestões da tela inicial são as dele.

**Novo — criar imagem no formato das redes:**
- **No terminal:** `gemini-code imagem gerar "..." --formato feed|quadrado|stories|youtube|16:9`.
  - A ferramenta `imagem` também aceita o formato, e a proporção vai para a API (`imageConfig.aspectRatio`).
  - Um formato desconhecido é recusado antes de gastar cota.
- **Permissão:** a ferramenta pergunta antes de cada criação, porque gasta cota. "sempre" libera só nesta execução.
- **Cota zerada (`limit: 0`):** o erro agora fala do modelo de **imagem** e do comando certo
  (`gemini-code config set-image-model NOME`). Antes, mandava trocar o modelo do chat.
- **No site:** a sugestão "Crie uma imagem…" e a imagem na conversa, com o botão Baixar.

**Novo — modo até terminar:**
- **Como funciona:** o agente trabalha sozinho até a tarefa estar pronta e marca o fim: concluída, ou "preciso de você"
  com o que falta. Se ele parar sem marcar, o gemini-code manda continuar de onde parou.
- **Limites:**
  - até 25 continuações e 400 passos (em vez de 60);
  - duas respostas iguais seguidas (ou vazias), sem nenhuma ferramenta no meio, também encerram;
  - o Parar (Ctrl+C) e as permissões continuam valendo;
  - um subagente nunca entra no modo.
- **As marcas** nunca aparecem, nem cortadas entre pedaços do streaming.
- **Onde ligar:**
  - `/ate-terminar` no chat do terminal;
  - `gemini-code run --ate-terminar "..."`;
  - `gemini-code config set-ate-terminar on`, para começar sempre ligado;
  - o botão **Até terminar** no site.
- **No site:**
  - nesse modo, fechar a página não para o agente;
  - ao voltar, você vê o que ele já fez (o texto, as ferramentas e as mídias), e uma permissão espera até 30 minutos;
  - a resposta termina com um selo: ✓ Tarefa concluída, ⚑ Precisa de você, ou o motivo de ter parado.

**Novo — o treinador de futebol** (`docs/FUTEBOL.md`):
- **O aliado:** `gemini-code futebol aliado` cria o "treinador".
  - **Ferramentas:** o preset `futebol` traz `futebol`, `video`, `imagem`, `desafio` e `web_fetch`.
  - **Instruções de treinador de elite:** os 4 momentos do jogo e as bolas paradas, treinar como se joga, liderança e
    o plano de jogo contra o adversário, sem fingir ser nenhuma pessoa real.
- **A ferramenta `futebol`** (sob demanda) e o comando `gemini-code futebol`, sem IA:
  - **treino:** a sessão por tema (12), categoria (sub-7 a veterano), número de jogadores e tempo, com 25 exercícios
    de verdade (organização, regras, pontos de correção, progressão);
  - **semana:** a periodização tática (MD-4 tensão, MD-3 duração, MD-2 velocidade, MD-1 ativação, recuperação),
    também com 2 jogos na semana;
  - **carga:** PSE x minutos, aguda, crônica, ACWR, monotonia e tensão;
  - **prancheta:** a formação em PNG e SVG, com os nomes e as setas das jogadas.
- **Idade e segurança:**
  - criança brinca de jogar: sem bloco analítico;
  - um tema avançado demais para a idade é avisado;
  - todo plano traz a hidratação e a regra da pancada na cabeça ("na dúvida, fora");
  - o aliado não diagnostica nem receita.

**Corrigido na revisão** (cada um com teste):
- **Sub-11 repetia exercício:** com o tema posse ou pressão, o mesmo exercício aparecia nos dois blocos principais. Agora
  ele ganha o tempo dos dois, em duas etapas (a segunda com a progressão).
- **Goleiros no aquecimento:** o plano dizia que os goleiros aquecem com o preparador, mas dividia todo mundo nos grupos
  do rondo. Agora o aquecimento divide só os de linha.
- **Prancheta:**
  - **Nomes encostando:** nomes compridos encostavam no do lado. Agora o limite depende de quantos jogadores há na
    linha, e linhas de 4 ou mais usam fonte menor.
  - **Emoji:** virava um buraco no PNG; agora sai.
  - **Título:** era cortado em 18 letras, como os nomes; agora vai até 40.
- **Carga:**
  - **O "hoje":** era o dia em UTC: em São Paulo, depois das 21h, já era amanhã. Agora é o dia local.
  - **As datas:** como a gente digita (04/11/2026, "ontem"), lidas por `src/datas.js`. Uma data no futuro é recusada.
  - **Alarme falso:** com menos de 3 semanas de registros, a crônica é pequena e o ACWR sai alto. Mesmo assim, o
    resultado dizia "aumento brusco, reduza". Agora o ACWR aparece "ainda sem base", sem faixa de risco.
- **Modo até terminar:**
  - duas respostas vazias seguidas gastavam as 25 continuações; agora param na segunda;
  - a mesma frase depois de usar uma ferramenta contava como "sem avançar"; agora a ferramenta conta como avanço.
- **ESLint:** uma atribuição inútil no servidor do site, e caracteres invisíveis num regex (agora são códigos).

**Testes (+37):**
- 11 do treinador;
- 12 da chave, das sugestões do aliado e do modo até terminar no site;
- 10 do modo até terminar;
- 4 de criar imagem.

Em ambiente de verdade:
- no Chromium: o cartão da chave, as sugestões do aliado e o botão "Até terminar";
- num pseudo-terminal: o `/ate-terminar`;
- com o ImageMagick: a prancheta, conferida pelos pixels.

**Limites honestos:** este ambiente não tem internet nem modelo de IA.
- **Testado aqui,** com um Gemini falso: a conversa, a chave e o modo até terminar.
- **Não testado:**
  - uma chave de verdade conferida com o Google;
  - a imagem criada de verdade pelo Gemini;
  - um modelo de verdade seguindo as marcas de fim;
  - a conversa com o aliado treinador.

## 0.51.0 — foto e vídeo pelo modo site, e cores e volume certos na edição

Base: a 0.50.1 (no PR [#7](https://github.com/nejo27275-maker/Gemini-Code/pull/7)). Você pediu para conferir se o
erro das cores do vídeo HDR também aparecia em outro lugar, conferir o modo site e mostrar uma edição de foto e vídeo
"com aquele sistema": bota a foto e o vídeo. Achei o mesmo tipo de erro em três lugares, e mais um no volume.

**Corrigido:**
- **`video melhorar` com vídeo HDR saía desbotado:** o mesmo erro da 0.50.1, que tinha ficado de fora do "melhorar".
  - Reproduzido: a saída era 8 bits ainda marcada como HLG.
  - Agora converte para SDR BT.709 como o `editar`, ou avisa num ffmpeg sem `zscale`.
- **Foto de iPhone desbotava no `imagem ajustar`:**
  - **O erro:** o iPhone grava em Display P3, com o perfil de cor dentro da foto. Tirar a localização (o padrão) tirava
    também o perfil. A foto passava a ser lida como sRGB, e as cores desbotavam.
  - **Medido:** um vermelho P3 (200,60,40) saía como (200,60,40) sRGB, quando o certo é (217,42,23).
  - **Agora:** a foto é convertida para sRGB antes. O perfil sRGB é montado pelo próprio gemini-code
    (`src/perfilCor.js`), porque nem todo aparelho tem um arquivo `.icc`. Sem o lcms no ImageMagick, a localização sai
    e o perfil de cor fica.
- **O vídeo de fotos (`slideshow`) desbotava foto P3:** o ffmpeg ignora o perfil de cor. A foto P3 agora entra
  convertida.
- **GIF animado no `ajustar`:**
  - **Antes:** as medidas saíam erradas ("10 2010 20") e o resultado virava vários arquivos, com erro.
  - **Agora:** vira uma foto só (o primeiro quadro).
- **Volume das redes:** o `editar` e o `juntar` diziam "-14 LUFS", mas um vídeo curto com som de mar saía com -15,5 (no
  teste) e -16,3 (no Reels da demonstração).
  - **Por quê:** o `loudnorm` numa passada só não chegava lá.
  - **Agora:** depois de exportar, mede de verdade. Se passou de 1 LU da meta, refaz só o áudio (ganho e limitador de
    pico; o vídeo é copiado, sem perder qualidade).
  - **Medido:** o mesmo Reels ficou em -14,5 LUFS.

**Novo — foto, vídeo e áudio pelo modo site (chat):**
- **Mandar:** pelo clipe (no celular, galeria ou câmera), arrastando para a conversa ou colando uma foto.
  - O arquivo sobe na hora, com a barra de progresso, e vai para `midia-recebida/` na pasta do projeto (com um
    `.gitignore`).
  - Nunca sobrescreve: um arquivo com o mesmo nome vira `-2`.
  - Limites: até 1 GB por arquivo e 10 por mensagem.
- **O agente vê a foto,** como no `/imagem` do terminal: até ~15 MB de fotos por mensagem. Ele também recebe o caminho
  de cada arquivo.
- **Vídeo:** mandar um vídeo liga a ferramenta `video` nesta execução, porque ela é sob demanda. A lista de um aliado
  não muda.
- **Resultado:** a foto editada, o vídeo e a capa aparecem na resposta, com o botão **Baixar**. Recarregar a página traz
  as mídias de volta, e a página de voz mostra o que o agente criou.
- **Segurança:**
  - O envio é a única rota que não é JSON. Exige a mesma chave e passa pelas mesmas travas de origem e de `Host`.
  - Só aceita os tipos de mídia da lista, conferidos pelos primeiros bytes: uma página HTML chamada de foto não entra.
  - O nome do arquivo é limpo, e a extensão vem do tipo. Uma pasta `midia-recebida` que seja um link é recusada.
  - A página só vê o que o servidor registrou, conferido de novo na hora: nada de segredo do gemini-code nem de link no
    lugar. A CSP ganhou só `blob:` para as prévias.

**Testes (+25):** cada correção tem um teste que falha no código anterior:
- HDR do "melhorar", foto P3, sem o lcms, GIF, volume e slideshow P3;
- o teste de ponta a ponta no Chromium falha sem `blob:` na CSP;
- e o envio inteiro: segurança, nome, sem sobrescrever, um por vez, envio cortado, prévias, histórico e a ferramenta
  ligada na sessão.

**Demonstração (honesta):** a foto e o vídeo de teste foram desenhados aqui, porque este ambiente não tem internet nem
modelo de IA.
- **De verdade:** a edição (ImageMagick e ffmpeg), o envio, a página e as ferramentas, no Chromium com a tela de um
  Pixel 7.
- **Roteiro:** o texto das respostas do agente.

**Verificado:**
- **Local:** 1082 testes no Node 22, no 20 e no fuso de São Paulo (1 pulado como root).
- **CI do PR #7** (commit `9e9af10`, [execução](https://github.com/nejo27275-maker/Gemini-Code/actions/runs/41914679928)):
  1082/1082 nos Node 20, 22 e 24, nenhum pulado.
- **Checagens:** ESLint com 0 problemas, varredura de segredos limpa e autoteste das avaliações 7/7.

**Limites:**
- O navegador de um celular de verdade não foi testado.
- Foto HEIC ainda não é aceita: no iPhone, use "Mais Compatível".
- A prévia de um vídeo grande é carregada inteira na memória do navegador.

## 0.50.1 — acabamento para vídeo de celular e a edição posta à prova

Base: a 0.50.0 (no PR [#7](https://github.com/nejo27275-maker/Gemini-Code/pull/7)). Testei a edição nova com casos de
verdade e com estresse. Um bug real apareceu, junto com dois acabamentos.

**Corrigido:**
- **Vídeo HDR saía com as cores erradas.** iPhone e celular top de linha gravam em HDR (HLG, 10 bits). Reproduzido com
  um vídeo HLG: a saída era H.264 de 8 bits ainda marcada como HDR, e no Instagram/WhatsApp as cores ficam desbotadas.
  - Agora `editar`, `juntar` e `capa` convertem para cores normais (SDR BT.709) com `zscale` + `tonemap`, para HLG e
    para PQ (HDR10). Conferi olhando o quadro: as cores saíram vivas.
  - O `info` mostra quando o vídeo é HDR.
  - Num ffmpeg sem `zscale`, o resultado avisa que as cores podem ficar desbotadas.
- **Espaço do fim da linha na edição tolerante.** Quando o `old_text` começa (ou termina) com o espaço do fim de uma
  linha, a troca agora leva junto o espaço que o arquivo tem ali. Antes, sobrava um tab colado no texto novo. Fora do
  trecho, nada mudava.
- **A prévia do `/passo` mostra o diff de verdade,** com números de linha, no `edit_file` e no `write_file` (antes, as
  primeiras linhas do conteúdo novo).
  - Ela nunca lê um arquivo de segredo do gemini-code: nele, mostra só o texto pedido, como antes.

**Procurado e não achado (medido):**
- **Motor de edição:** 100.000 edições sorteadas (CRLF, espaços no fim, trechos parecidos, `replace_all`), 0 quebras das
  invariantes:
  - a troca exata é igual à troca ingênua;
  - a troca tolerante não muda nada fora do trecho;
  - a contagem do diff bate com a diferença de linhas.
- **Escape do texto para o ImageMagick:** 20.000 textos sorteados (`%w`, `%[fx:...]`, `@/etc/hostname`, `\`, aspas,
  emoji) saíram exatamente iguais no `-print` do próprio ImageMagick. A única diferença é o espaço do começo, que o
  ImageMagick tira até sem escape, e os textos já chegam aparados.
- **Escape dos filtros do ffmpeg:** a pasta temporária e os arquivos num caminho com `'`, `:`, `,`, `[`, `]`, `;`, `=`,
  `%` e acentos. O texto e a legenda saíram certos (conferido olhando o quadro), e a pasta temporária ficou limpa.
- **Vídeo de celular gravado em pé** (rotação 90° no arquivo): sai 360x640, em pé e sem distorcer (conferido olhando o
  quadro).

**Testes:**
- +3 em `edicaoProfissional.test.js`:
  - o espaço do fim de linha;
  - um estresse determinístico de 3.000 edições;
  - a prévia do `/passo`, inclusive o segredo.
- +4 em `videoEdicao.test.js`:
  - HDR no plano;
  - HDR de verdade no editar/juntar/capa;
  - celular em pé;
  - caminhos estranhos.
- +1 em `imagemEdicao.test.js`: 500 textos no `-print` de verdade.
- Os de HDR, do espaço e da prévia falham no código anterior (conferido). Os do vídeo em pé e dos caminhos passam
  também nele: medem o que já funcionava.

**Achado ao rodar a suíte inteira:** o teste "publicar nas 8 redes AO MESMO TEMPO" falhou uma vez ("levou 642 ms").
- **A causa:** ele provava o paralelismo pelo tempo de relógio (menos de 600 ms). Com os testes de vídeo novos, que usam
  muito processador, rodando ao lado, a máquina fica carregada.
- **Medido:**
  - com a máquina folgada, 222 a 243 ms;
  - com 8 processos gastando CPU, até 696 ms;
  - em ambos os casos, as 7 redes ficaram com o pedido aberto ao mesmo tempo.
- **Agora:** o teste prova o "ao mesmo tempo" pelo servidor falso: todas as redes do plano abertas juntas, o que é mais
  forte que o "pelo menos 5" de antes e não depende da carga.
- **Conferido:** com a publicação trocada de propósito por uma em sequência, o teste falha ("máx 1, 1198 ms").
- **Com a máquina sobrecarregada:** passou 5 de 5 vezes.

**Suíte inteira:** 1057 testes (1056 passando, 1 pulado como root) no Node 22, no Node 20 e no fuso de São Paulo.
ESLint 0 problemas.

**CI do PR #7 (commit 4b93c8a):** 1057/1057 nos Node 20, 22 e 24, nenhum pulado.

## 0.50.0 — editar como um profissional: código, vídeo e foto

Base: a 0.49.3 (no PR [#7](https://github.com/nejo27275-maker/Gemini-Code/pull/7)). Pedido: "faça ele editar feito um
profissional" — código e também vídeo e foto (a pessoa escolheu "os dois"). Guia: `docs/EDICAO.md`.

**Código** (as ferramentas de arquivo do agente):
- **Não sobrescreve o que não leu.** O `write_file` recusa sobrescrever um arquivo que o agente não leu nesta sessão, ou
  que mudou no disco depois da leitura (você mexeu no editor, um comando mexeu). Antes, apagava sem ver. Conteúdo igual
  vira "Sem mudança", sem gravar.
- **Mostra o que mudou.** `edit_file`, `edit_files` e `write_file` devolvem o diff com os números de linha, para o agente
  conferir sem ler o arquivo de novo.
- **Confere a sintaxe** de `.js`/`.mjs`/`.cjs`, `.json`, `.py` e `.sh` depois da edição, e avisa quando a edição quebrou
  um arquivo que estava certo.
  - Só analisa, o código não roda: `node --check`, `ast.parse` do Python e `bash -n`, tudo pela entrada padrão.
  - O `python3` e o `bash` só vêm das pastas do sistema: um plantado no projeto não roda.
  - Arquivo que já tinha erro não vira alarme.
  - JSON com comentários (tsconfig) também não vira alarme; um package.json continua estrito.
  - Desliga com `config set-conferir-sintaxe off`.
- **Mantém o estilo do arquivo:**
  - arquivo CRLF (Windows) com o trecho em LF agora edita, mantendo o CRLF (antes recusava);
  - o `write_file` mantém o CRLF e o BOM de quem sobrescreve.
- **Acha o trecho mesmo com espaço sobrando no fim da linha** (se for um lugar só). Quando não acha, mostra o trecho
  mais parecido com os números de linha.
- **O `edit_file` usa o mesmo núcleo do `edit_files`.** Com isso, ganhou o `replace_all` e passou a recusar arquivo
  binário e Latin-1 (antes corrompia os acentos).
- **As instruções do agente** pedem para editar como um profissional.

**Vídeo** (`gemini-code video editar`, ffmpeg, sem IA):
- **Uma receita numa passada só:**
  - cortar e velocidade (o áudio fica no tom);
  - estabilizar e melhorar;
  - 8 cores prontas, mais brilho, contraste e saturação;
  - o formato de cada rede (Reels/TikTok/Shorts em 9:16, feed em 4:5, quadrado, YouTube), com fundo desfocado,
    preenchendo ou com barras;
  - legenda `.srt`/`.vtt`/`.ass` queimada, com os tempos ajustados ao corte;
  - textos na tela, quebrados em linhas, centralizados e empilhados quando aparecem juntos;
  - fade;
  - marca d'água;
  - música de fundo que abaixa quando alguém fala;
  - o áudio no volume das redes (-14 LUFS).
- **Também:**
  - `juntar` (tamanhos diferentes, clipe sem som e transição suave);
  - `capa` (a melhor imagem do começo, ou a de um instante);
  - `audio` (.mp3/.m4a);
  - `info` (duração, tamanho, áudio, rotação do celular).
- **No chat**, pela ferramenta `video` (sob demanda: `config ferramentas-extras video`).
- **Segurança:** o texto vai por arquivo (`textfile`, `expansion=none`), nunca dentro do filtro, e os valores do filtro
  passam pelos dois níveis de escape do ffmpeg. As travas de sempre continuam: entradas `file:` com
  `-protocol_whitelist file`, saída sempre num arquivo novo (`-n`).
- **O que a primeira versão mostrou:** olhei os quadros gerados antes de considerar pronto. Na primeira versão, o texto
  "grande" ocupava a tela inteira, as linhas ficavam alinhadas à esquerda e o texto de baixo ficava em cima da legenda.
  - Agora o tamanho é proporcional ao menor lado do vídeo, cada linha é centralizada e o texto de baixo sobe quando há
    legenda.
  - Dois textos na mesma posição ficavam um em cima do outro; agora empilham.

**Foto** (`gemini-code imagem ajustar`, ImageMagick, sem IA):
- **A receita:**
  - formato de cada rede (feed 4:5, quadrado, stories 9:16, capa do YouTube), com fundo desfocado;
  - melhorar automático e as mesmas cores do vídeo;
  - brilho, contraste, saturação e nitidez;
  - textos com contorno ou faixa;
  - marca d'água (o texto daquele lado sobe para não ficar em cima dela);
  - `leve` para o WhatsApp;
  - lote (várias fotos de uma vez).
- **Por padrão tira a localização e os dados da câmera (EXIF),** depois de endireitar a foto girada.
- **No chat**, pela ferramenta `imagem` (ação "ajustar"), que não pergunta nada porque não gasta cota.
- **Segurança:** o texto é escapado para o ImageMagick. Um `@` no começo leria um arquivo, e `%w`/`%[fx:...]` seriam
  interpretados; isso foi conferido com o `-print` do próprio ImageMagick.

**Medições:**
- **Volume do vídeo editado:** -14,4 LUFS, medido com o `ebur128` do ffmpeg (o teste aceita -14 ± 2).
- **Tempo da edição completa:** 9 s para um Reels de 3 s com todas as opções; 0,75 s para uma foto.

**Testes:**
- `edicaoProfissional.test.js` (novo, 18): 13 deles falham no código anterior (conferido). Os outros 5 testam os
  módulos novos diretamente.
- `videoEdicao.test.js` (novo, 15) e `imagemEdicao.test.js` (novo, 8): com ffmpeg e ImageMagick de verdade, que não
  podem ser pulados no CI.
  - Os quadros e a foto foram conferidos olhando a imagem gerada.
  - A foto girada usa um EXIF de verdade, montado no teste: o `-orient` do ImageMagick 6 não grava isso num JPEG.
- **Testes antigos atualizados para o comportamento novo:**
  - o CRLF agora edita, em vez de recusar;
  - os testes do `rewind` leem o arquivo antes de sobrescrever;
  - as contagens de linha do `edit_files` agora ignoram o diff.
- Suíte inteira: 1049 testes (1048 passando, 1 pulado como root) no Node 22, no Node 20 e no fuso de São Paulo. ESLint
  0 problemas.
- **CI do PR #7 (commit 8bc5cb2):** 1049/1049 nos Node 20, 22 e 24, nenhum pulado; ffmpeg e ImageMagick de verdade. O
  passo dos testes levou de 55 a 61 s.

## 0.49.3 — caça aos bugs: a pasta do usuário em todo lugar e o contraste do chat

Base: a 0.49.2 (no PR [#7](https://github.com/nejo27275-maker/Gemini-Code/pull/7)). Nesta rodada, procurei bugs de
verdade e medi o resultado.

**Corrigido:**
- **(segurança) Com `HOME` vazio, ainda sobravam lugares que confundiam a pasta do usuário com a pasta atual.** A 0.49.2
  corrigiu a config e a sandbox. Agora todo o resto também usa `pastaDoUsuario()`:
  - **`config add-pasta-gravavel`:** a trava que proíbe liberar a própria pasta do usuário (ou uma acima dela) comparava
    com a pasta atual. Dava para liberar a pasta do usuário inteira, e aí o agente gravaria `~/.bashrc` sem perguntar.
  - **`write_file`/`edit_file` com o projeto na pasta do usuário:** `~/.bashrc`, `~/.profile` e companhia contavam como
    arquivos do projeto e eram gravados sem perguntar. Agora perguntam, como com o `HOME` normal.
  - **`checkpoints`:** o checkpoint do projeto atual (o padrão) era recusado como "pasta pessoal inteira", e o da pasta
    do usuário de verdade passava.
  - **Outros lugares:** o `~` do `computador abrir`, a lista de apps do Linux, o cache do navegador, o `doctor` e o
    `sandbox status`. Uma busca confirma que não sobrou nenhum `os.homedir()` solto.
- **Contraste do chat no tema claro:** o azul dos links ficava em 4,26:1 sobre o fundo, abaixo do mínimo de leitura (WCAG
  AA, 4,5:1). Agora é `#2563eb`: 4,82:1 no fundo e 5,17:1 nos cartões e no botão principal. A página de voz já passava em
  tudo (o menor é 6,65:1).
- **README:** começa pelo que o projeto é. O aviso do limite 429 desceu para antes das "Observações importantes", e o
  MinhaIA veio para depois da lista. Os itens repetidos do modo site na lista viraram um só.

**Procurado e não achado (medido):**
- **Estresse dos comandos do terminal:** 10.248 execuções em 245 s, cada uma com uma pasta de usuário própria e o
  provedor offline.
  - **O que rodou:** os 57 comandos com argumentos estranhos (vazio, opção desconhecida, opção sem valor, `--`, texto de
    5.000 caracteres, `$(id)`, acento e emoji, `-1`, `../../etc/passwd`) e 42 subcomandos comuns em cada um.
  - **Resultado:** nenhum erro solto (pilha, TypeError), nenhum código de saída estranho e nenhum travamento.
  - **Os 3 que passaram de 8 s** são `site`, `painel` e `web`, o servidor do modo site, que fica no ar de propósito.
  - **O único caso marcado era alarme falso.** Em `sub list ../../etc/passwd`, o texto vira a tarefa do subagente, e a
    palavra "TypeError" estava numa sugestão do assistente offline.
- **Markdown seguro do modo site** (`comum.js`): 150.000 textos aleatórios, montados com pedaços de Markdown e de HTML
  hostil, em 2,6 s (o mais lento levou 12 ms). Nenhum erro, nenhum elemento fora dos tipos conhecidos e nenhum link que
  não seja http/https.
- **Ctrl+C no modo voz do terminal** (`gemini-code live`): testado num pseudo-terminal de verdade, com o Termux:API falso
  e um modelo falso.
  - Funcionou durante a resposta, durante a fala e durante a escuta.
  - Sai em menos de 50 ms, corta a conexão com o modelo e não deixa processo para trás.
  - No `live`, Ctrl+C sai, como a tela avisa. Só o chat volta para o `você>`.
- **Acessibilidade das duas páginas** (num Chromium de verdade, com permissão, código e link na tela):
  - todos os elementos interativos têm nome (10 no chat, 12 na página de voz);
  - as duas declaram `lang="pt-BR"`.
- **Node 18:** o `package.json` promete Node >= 18, mas não há Node 18 nesta máquina e o download do nodejs.org foi
  bloqueado (403). Uma busca no código por APIs mais novas que o Node 18 não achou nenhuma. **A suíte não rodou no
  Node 18.**

**Testes:**
- `pastaDoUsuario.test.js` (novo, 3): com `HOME` vazio, valem a trava do `add-pasta-gravavel`, a pergunta antes de gravar
  `~/.bashrc` e o checkpoint. O teste aponta a pasta do usuário para uma pasta temporária, então nada de verdade é tocado.
  Os 3 falham no código anterior (conferido).
- `site.test.js` (+1): contraste de todos os pares de texto e fundo do chat, nos temas claro e escuro. Falha com o azul
  antigo.
- Suíte inteira: 1008 testes (1007 passando, 1 pulado como root) no Node 22, no Node 20 e no fuso de São Paulo. ESLint 0
  problemas.

**Achado no CI deste PR** (commit ee0ae20; corrigido no commit seguinte):
- **O que aconteceu:** o Node 24 passou, mas no Node 20 e no 22 o passo dos testes ficou parado até o limite de 15 min e
  foi cancelado.
- **A causa** é uma corrida entre arquivos de teste, latente desde a v0.48.0:
  - O teste do print do navegador conta as pastas de perfil `gemini-code-navegador-*` no /tmp antes e depois de abrir o
    navegador.
  - O `site.test.js` também abre o navegador de verdade e roda em paralelo. Quando os dois coincidiam, a conta dava 2
    em vez de 1.
  - Esse teste era o único que não fechava o navegador ao falhar. O Chrome aberto segurava o arquivo de teste para sempre.
  - O arquivo de teste novo mudou a ordem em que o `node --test` distribui os arquivos, e os dois passaram a coincidir.
- **Reproduzido aqui** com um "intruso" criando perfis no /tmp: a mesma falha (`2 !== 1`), o teste pendurado e um Chrome
  órfão.
- **Agora:**
  - o `navegador.test.js` usa uma pasta temporária só dele;
  - o teste do print fecha o navegador mesmo quando falha.
- **Conferido:**
  - com o intruso, o teste passa;
  - com uma falha forçada, o arquivo termina sozinho em 6 s, sem Chrome sobrando;
  - `navegador.test.js` e `site.test.js` juntos: 5 rodadas, 34/34 em todas.
- **CI do PR #7 (commit 2a7de2a):** 1008/1008 nos Node 20, 22 e 24, nenhum pulado. O passo dos testes levou de 39 a 42 s,
  sem processo órfão na limpeza. ESLint e varredura de segredos limpos.

## 0.49.2 — o "você>" à prova de dedo e a pasta do usuário sempre certa

Base: a 0.49.1 (no PR [#7](https://github.com/nejo27275-maker/Gemini-Code/pull/7)). Três problemas reproduzidos num
pseudo-terminal de verdade antes da correção:

- **Ctrl+C com texto digitado no `você>` fechava o chat** e perdia a mensagem pela metade. Agora só apaga a linha, como
  num terminal. Com a linha vazia, Ctrl+C sai como antes.
- **Ctrl+D no `você>` com um servidor MCP rodando deixava o chat pendurado para sempre.** O fim da entrada só marcava
  "fechado", e o servidor MCP mantinha o processo vivo. Agora sai pelo `encerrarComLimpeza`, que encerra os servidores
  MCP. Com a entrada vindo de um pipe (`echo "pergunta" | gemini-code chat`), a mensagem continua sendo respondida antes
  de sair, como antes (conferido).
- **(segurança) Com `HOME` vazio, a `.gemini-code`, com a config e a chave da API, ia para a PASTA ATUAL.** Num projeto,
  ela ficava pronta para entrar num commit. E a sandbox escondia `.ssh`, `.aws` etc. relativos à pasta atual, deixando os
  de verdade visíveis.
  - Agora `pastaDoUsuario()` (src/config.js) usa o `HOME` só quando ele é absoluto; senão, a pasta do usuário no sistema.
  - Também está no `localServer.js` e nos padrões da sandbox.

**CI:** a instalação do ImageMagick/ffmpeg travou duas vezes no runner, até o limite do job, antes de qualquer teste
rodar. Os dois passos com `apt` ficaram assim:
- sem perguntas e sem os pacotes "recomendados" (os testes só usam jpg, png, gif e mp4);
- sem atualizar o man-db;
- com prazo de rede e prazo por comando;
- com uma nova tentativa;
- com um limite no próprio passo. Se algo travar, o job cai rápido em vez de ficar pendurado.

**Testes:**
- `chatTerminal.test.js` (+1): Ctrl+C com texto, e Ctrl+D com um servidor MCP vivo, que precisa ser encerrado junto.
- `emAndamento.test.js` (+1): com `HOME` vazio ou relativo, a config não vai para a pasta atual e a sandbox não esconde a
  pasta errada.
- Os dois falham no código anterior (conferido).
- Achado ao rodar a suíte antes do commit: na primeira versão da correção do Ctrl+D, uma mensagem chegando por pipe
  podia ser cortada. A colagem junta as linhas por 150 ms, e o fim da entrada chegava antes da resposta começar. Três
  testes de ponta a ponta pegaram isso. Agora o `perguntarColando` avisa na hora que a primeira linha chegou.
- Suíte inteira: 1004 testes (1003 passando, 1 pulado como root) no Node 20 e no 22, e no fuso de São Paulo. ESLint 0
  problemas.
- **CI do PR #7 (commit 456774a):** 1004/1004 nos Node 20, 22 e 24, nenhum pulado. Os passos com `apt` levaram de 8 a
  27 s, sem travar.

## 0.49.1 — Ctrl+C de verdade no chat do terminal

Base: a 0.49.0 (mesmo branch, ainda sem PR).

**O problema** (reproduzido num pseudo-terminal de verdade, com um modelo falso que escreve devagar): no `gemini-code chat`,
Ctrl+C no meio de uma resposta **não parava nada**. A resposta seguia até o fim (com ferramentas, se houvesse), e o chat
fechava sozinho depois, sem aviso. O Ctrl+C só fechava a leitura do teclado.

**Agora:**
- **Ctrl+C durante uma resposta:** para a resposta, como o "Parar" do modo site. O agente não chama o modelo de novo, a
  conexão com o modelo é cortada e você volta para o `você>`.
- **Ctrl+C numa pergunta de permissão:** vale "não", e a ação não roda.
- **Ctrl+C com um comando de terminal rodando** (`run_shell`, `run_checks`): o comando é interrompido como num terminal
  comum, com SIGINT nele e em tudo que ele abriu (o git, por exemplo, ainda limpa o próprio lock). Quem ignora leva
  SIGKILL em 2 s. O modelo fica sabendo que você interrompeu e vê o que o comando tinha mostrado até ali. O `run_checks`
  não começa a próxima verificação.
- **Ctrl+C de novo enquanto ele para,** ou Ctrl+C no `você>`: sai, encerrando os servidores MCP como deve.
- **Nenhum comando fica órfão:** ao sair, nenhum comando em primeiro plano fica rodando sozinho (`src/emAndamento.js`).
- **O "Parar" do modo site** também interrompe o comando em andamento.
- **Vale também para o `/ciencia`.** O aviso de abertura e o `/help` explicam o novo Ctrl+C.

**Testes:**
- `tests/chatTerminal.test.js` (3) abre o chat de verdade num pseudo-terminal (`script`, do util-linux) e confere:
  - Ctrl+C no meio da resposta (com a conexão cortada);
  - Ctrl+C numa permissão (o comando não roda e o modelo não é chamado de novo);
  - Ctrl+C com um comando rodando, e duas vezes sem deixar órfão;
  - Ctrl+C no `você>`.
- Rodados contra o chat antigo, os 3 falham.
- `tests/emAndamento.test.js` (7): SIGINT, SIGKILL para quem ignora (com os filhos), nada órfão ao sair, e o
  `run_shell` (direto e na sandbox) e o `run_checks` interrompidos de verdade.
- Um teste antigo trocava o `rl.question` por uma versão de 2 argumentos. Agora ela usa a assinatura real (com opções).
- Suíte inteira: 1002 testes (1001 passando, 1 pulado como root) no Node 20 e no 22, e no fuso de São Paulo. ESLint 0
  problemas.
- **CI (commit bac4963):** 1002/1002 nos Node 20, 22 e 24, nenhum pulado, inclusive o chat no pseudo-terminal do GitHub.

## 0.49.0 — versão chat do modo site

Base: a 0.48.1 (mesmo branch, ainda sem PR).

**Novo: a versão chat** (`gemini-code site --chat --abrir`, página `/chat`). É um chat comum, que não tem nada da esfera:
- **Visual:** claro ou escuro conforme o sistema, e funciona no celular.
- **Respostas formatadas:** títulos, listas (inclusive dentro de listas e de tarefas), tabelas com alinhamento,
  citações e blocos de código com o botão **Copiar**.
- **Links:** só `http`/`https`. Um link com texto próprio mostra o domínio de verdade ao lado, e uma imagem não carrega
  nada de fora (vira link). HTML e scripts aparecem como texto.
- **Resposta ao vivo:** aparece conforme chega, com as ferramentas usadas.
- **Permissões:** aparecem **no meio da conversa** (Permitir / Não permitir / outra resposta). O que vem depois aparece
  abaixo do pedido.
- **Parar:** enquanto responde, o botão de enviar vira **Parar** (ou Esc).
- **Nova conversa** e **conversa de volta ao recarregar** a página.
- **Enter:** no PC, Enter envia e Shift+Enter quebra a linha; no celular, Enter quebra a linha.
- **Mesmo servidor e mesma conversa da página de voz:** a segurança é a mesma (só `127.0.0.1`, chave por execução, Host e
  Origin conferidos, CSP fechada).

**Melhorias:**
- `src/site/publico/comum.js`: as duas páginas usam o mesmo código para a chave, a API, os eventos e o **Markdown
  seguro**. A análise é pura (testada sem navegador) e a montagem cria um elemento de cada vez, nunca HTML, sempre
  com limites contra texto hostil.
- **Página de voz:** a resposta agora vem formatada (antes os `**` e as crases apareciam crus), e o histórico da conversa
  volta ao recarregar, mostrando com qual aliado você fala.
- **`/api/historico`:** devolve só o que é para mostrar, sem resultado de ferramenta, pensamento do modelo ou contexto de
  hook. Também diz se ainda está respondendo, para a página esperar terminar.
- **Opções do `gemini-code site`:** `--porta`/`--aliado` sem valor não engolem mais a opção seguinte, e uma opção
  desconhecida dá erro claro em vez de passar em silêncio. O terminal mostra os dois endereços (chat e voz).
- **Tamanho das mensagens:** até 16.000 caracteres (antes 4.000), para caber um trecho de código colado. Ainda cabe nos
  64 KB do pedido.
- **Bug achado pelos testes novos:** uma lista com marcadores logo depois de uma lista numerada entrava nela (e ganhava
  números). Agora começa outra lista.
- **Corrida achada na revisão:** uma mensagem mandada antes de o histórico chegar (um clique rápido numa sugestão, por
  exemplo) podia sumir da tela ou aparecer duas vezes. Agora o envio espera o histórico, o que leva milissegundos (é
  local), nas duas páginas. Conferido com uma reprodução no Chromium que atrasa o histórico de propósito.

**Testes:** `tests/site.test.js` tem 6 testes novos, um deles com o chat de ponta a ponta num Chromium de verdade. Também
foram tirados prints da versão chat no tema claro, no escuro e no celular. A suíte inteira tem 992 testes (991 passando,
1 pulado como root) no Node 20 e no 22, e também no fuso de São Paulo. ESLint 0 problemas. **CI (commit 3f4d1c9):**
992/992 nos Node 20, 22 e 24, nenhum pulado, inclusive o chat de ponta a ponta no Chrome do GitHub. O job do Node 22
travou uma vez instalando o ImageMagick (antes de qualquer teste) e passou ao rodar de novo.

## 0.48.1 — "Parar" de verdade

Base: a 0.48.0 (mesmo branch, ainda sem PR).

**O problema:** no modo site, Esc e fechar a página só paravam a voz do navegador. O agente continuava rodando no
computador: chamava o modelo e usava ferramentas sem ninguém olhando, e a próxima mensagem recebia "ainda estou
respondendo".

**Agora:**
- **Botão "Parar":** enquanto o agente trabalha, o botão do microfone vira **Parar** (um quadrado). Ele e o **Esc**
  param o agente de verdade, e a pergunta de permissão aberta conta como "não".
- **Página fechada:** fechar ou recarregar a página no meio também para o agente.
- **Espaço:** continua sendo só "falar", então não para nada sem querer.
- **Onde o agente para (`runOnce({ signal })`):**
  - não chama o modelo de novo;
  - não roda a próxima ferramenta (ela recebe a resposta "não rodou", para o histórico continuar válido);
  - não espera a resposta que está chegando.
  - Uma ferramenta que **já** está rodando termina antes: cortar no meio deixaria um arquivo pela metade.
  - A conversa guarda "(interrompido por você)", então o modelo sabe o que aconteceu.
- **Provedores** (Gemini, compatível com OpenAI, llama.cpp, Ollama):
  - cortam a conexão;
  - depois do "Parar", **não** tentam de novo, **não** trocam para o outro lado no modo híbrido, **não** usam o
    modelo reserva e **não** ligam o llama.cpp sozinhos. Nada de gastar cota depois de você mandar parar.
- **Sem o "Parar":** nada muda. O terminal, as rotinas e o cowork funcionam como antes.

**Testes novos:**
- `tests/parar.test.js` (9): o loop do agente, os provedores e um servidor falso que vê a conexão cair.
- `tests/site.test.js` (+5): `/api/parar`, página fechada, pergunta aberta, aliado e **o botão "Parar" clicado num
  Chromium de verdade**.
- Rodados contra o código antigo, falham ou travam esperando um "Parar" que nunca chegava.

**Testes:** 986 (985 passando, 1 pulado como root) no Node 20 e no 22 — e a suíte inteira também no fuso de São Paulo.
ESLint 0 problemas. Prints do botão "Parar" no PC e no celular, sem erro de JavaScript na página. **CI (commit 2cb9021):**
986/986 nos Node 20, 22 e 24, nenhum pulado — inclusive o botão "Parar" clicado no Chrome do GitHub.

## 0.48.0 — modo site: conversa por voz com a esfera

Base: a 0.47.0 (mesmo branch, ainda sem PR).

**Novo: `gemini-code site`** (`src/site/`, guia `docs/MODO_SITE.md`): uma página no navegador para conversar com o agente por voz ou texto.
- **A esfera** (canvas, desenho próprio no estilo dos assistentes de filmes de ficção): núcleo brilhante com volume, anéis e arcos que giram, uma moldura com marcações, partículas em órbita e um **círculo de 120 risquinhos que reagem ao som**. Cada estado tem um visual:
  - ouvindo: os risquinhos seguem o espectro do microfone;
  - pensando: violeta, com uma onda girando;
  - falando: pulsa a cada palavra;
  - pedindo permissão: âmbar.
- **Voz:** usa o próprio navegador (Chrome ou Edge, no PC ou no Android): reconhecimento de fala em português e leitura das respostas sem os blocos de código.
- **Controles:**
  - modo **contínuo**, para conversar sem as mãos;
  - teclas espaço (falar) e Esc (parar);
  - histórico da sessão e campo de texto.
- **Resposta:** aparece aos poucos, enquanto chega, e a ferramenta em uso aparece na tela.
- **Permissões das ferramentas na própria página:** "Sim", "Não" ou outra resposta. Sem resposta em 2 min, ou com a página fechada, conta como "não".
- **`--aliado NOME`:** conversa com um aliado (ex.: `central`, para comandar computador, celular, sites e redes pela voz), com o alerta de emergência da saúde na tela.
- **Segurança:**
  - **Endereço:** só `127.0.0.1`.
  - **Chave por execução:** vai no fragmento do endereço (não vai para log) e sai da barra de endereço.
  - **Outros sites:** Host conferido (contra DNS rebinding), Origin conferida e nunca CORS.
  - **Página:** CSP fechada (só os três arquivos do próprio servidor), sem moldura, e todo texto do modelo entra como texto.
  - **Limites:** uma conversa por vez; mensagem de até 4.000 caracteres; corpo do pedido de até 64 KB.
- **Por dentro:** `src/ui/prompt.js` ganhou `definirPerguntador`, por onde as confirmações vão para a página (uma rotina rodando continua com prioridade). `runOnce` ganhou `onFerramenta`.

**Verificado:**
- `tests/site.test.js` (8): segurança, conversa, confirmações, aliado e **a página num Chromium de verdade**, conversando com um agente falso.
- Prints de todos os estados, no PC e no celular, com a voz simulada.

**Limites:** este ambiente não tem microfone nem alto-falante, então a voz foi testada simulada no navegador. O reconhecimento real depende do Chrome/Edge e usa a internet.

**Testes:** 972 (971 passando, 1 pulado como root) no Node 20 e no 22 — e a suíte inteira também no fuso de São Paulo (`TZ=America/Sao_Paulo`), além do UTC do CI. ESLint 0 problemas. **CI (commit c658277):** 972/972 nos Node 20, 22 e 24, nenhum pulado — inclusive a página no Chrome do GitHub.

## 0.47.0 — redes sociais, celular e computador pela tela, sites e desafios

Base: a 0.46.1 (mesmo branch, ainda sem PR).

**Novo: redes sociais ao mesmo tempo, pelas APIs oficiais** (`src/redes.js`, guia `docs/REDES_SOCIAIS.md`):
- **Redes:** Bluesky (senha de app; links e #hashtags clicáveis), Mastodon, Telegram (bot), Discord (webhook), Facebook (Página), Instagram (conta profissional) e Threads (Graph API), e X (OAuth 1.0a — a assinatura confere com o exemplo oficial da documentação).
- **O que faz:** publica em várias de uma vez, em paralelo, com foto; lê menções no Bluesky, no Mastodon e no Telegram; agenda posts com a rotina nova `rede`.
- **Sem conta:** WhatsApp, LinkedIn, Reddit, TikTok e outras abrem o app com o texto pronto.
- **Credenciais:**
  - ficam em `~/.gemini-code/redes/` (0600), pasta que as ferramentas de arquivo do agente não leem nem gravam;
  - são perguntadas sem aparecer na tela e nunca como argumento do comando;
  - nunca aparecem em resposta da ferramenta nem em mensagem de erro.
- **Rede:** cada rede fala só com o endereço oficial e não segue redirecionamento.
- **Confirmação:** publicar sempre mostra o post e pergunta. A ferramenta `redes` recusa em rotina e para convidado.
- **Contra spam:** o mesmo texto na mesma rede só 1 vez por hora, no máximo 30 posts por rede em 24 h.
- **O que não faz:** não entra com a sua senha, não imita o app e não segue, curte ou manda mensagem em massa.

**Novo: celular e TV pela tela** (ferramenta `adb`):
- **`ui`:** lista o que está na tela, com texto e posição de cada botão, pelo uiautomator. O conteúdo de campo de senha nunca aparece, e o texto da tela chega ao modelo marcado como conteúdo de terceiros.
- **Tocar, deslizar, segurar:** `tocar` pelo texto do botão ou em x,y; `deslizar` por direção ou entre pontos; `segurar` é o toque longo. Perguntam antes; uma regra `adb(tocar *)` libera.
- **Termux:** pode controlar o próprio celular via `localhost` (Depuração por Wi-Fi).

**Novo: computador e notebook** (`src/computador.js`, ferramenta sob demanda `computador`, comando `gemini-code computador`):
- **Ações:** print da tela, clicar, mover, digitar, teclas e combinações, rolar, janelas, focar e abrir (site, arquivo ou app instalado — nunca um comando).
- **Sistemas:** Linux X11 e Wayland, macOS e Windows. Os comandos de cada sistema são montados por uma função pura, sempre por argumento.
- **Achado na revisão:** no macOS, um texto começando com "-e" viraria outro comando AppleScript. Agora vai com prefixo.
- **Confirmação:** cada ação pergunta, inclusive o print. Nunca roda em rotina nem para convidado.

**Sites:**
- **Ações novas no navegador:** `selecionar` (opção de lista) e `esperar` (um texto aparecer).
- **Modo com janela:** `config set-navegador-visivel on`, para você entrar na conta ali.
- **Verificação humana (CAPTCHA):** a leitura avisa em destaque, e o agente para e pede a você. Não tenta resolver nem contornar.

**Novo: desafios** (`gemini-code desafio`, ferramenta `desafio`):
- **Acompanhamento:** marcar o dia, sequência e melhor sequência, e um calendário.
- **Lembrete diário:** a rotina `lembrete` ganhou data final e se encerra sozinha depois do último dia.
- **Progresso nas redes:** postar o dia, perguntando antes.

**Aliados:** presets `computador`, `desafios` e `central`. A `central` junta computador, celular/TV, sites, redes e desafios na mesma conversa, cada ação com a confirmação dela.

**Corrigido:**
- **`routines create --at`:** "04/11/2026" virava 11 de ABRIL. Agora usa o leitor de data rígido `src/datas.js`, o mesmo da saúde e dos posts agendados.
- **Sandbox:** encerrar um comando podia deixar o bwrap de dentro órfão, vivo para sempre (visto uma vez numa suíte carregada). Agora cada execução tem uma marca única, e o encerrar varre os órfãos.
- **Gravação de arquivos:** o arquivo temporário nascia 0644 e só depois virava 0600; agora nasce 0600. Valia para tokens e dados de saúde.
- **Mensagens:** um alvo de adb que não era texto aparecia como "[object Object]".

**Estresse:** 24.094 chamadas às ferramentas novas com argumentos ruins: 0 problemas no fim.

**Testes:** 964 (963 passando, 1 pulado como root) no Node 20 e no 22, com a sandbox e o ImageMagick/ffmpeg de verdade. Novos: `redes` (17), `adbTela` (7), `computador` (9), `desafios` (7), `v047` (3), navegador (+2). ESLint 0 problemas. **CI (commit 7648c9a):** verde nos Node 20, 22 e 24 — 964/964 no Node 22, nenhum pulado.

**NetoLang:** este repositório só tem o modelo em branco (`knowledge-exemplo/netolang.md`). Não há outra versão da linguagem aqui para atualizar.

## 0.46.1 — polimento das novidades da 0.46.0

Base: a 0.46.0 (mesmo branch, ainda sem PR).

**Estresse:** 4.708 chamadas às ferramentas novas (saúde, câmera, vídeo, compras, imagem) com argumentos ruins e 1.039 comandos do terminal com argumentos vazios ou errados.
- **Resultado:** nenhum erro solto e nada travou.
- **O que apareceu:** dados ruins sendo gravados e mensagens que não batiam com o que acontecia.

**Saúde:**
- **Data da anotação (`quando`):** passava direto pelo `new Date()`, que adivinha:
  - "02/11/2026" virava **11 de fevereiro** (formato americano);
  - "2026-02-31" virava 3 de março;
  - "-1" virava 2001, e o número -1 virava 31/12/1969.
- **Agora:** só formatos claros: `2026-11-02 08:00`, `02/11/2026 08:00`, `02/11 8h`, `hoje 8h`, `ontem 20h30`. Testado em 8 fusos, inclusive UTC+14 e UTC-12.
- **Valores:**
  - sintoma, remédio ou nota com valor que não é texto virava "NaN" ou "[object Object]" no diário;
  - "-1" de peso virava 1 kg (o sinal ficava de fora).
  - Agora recusa.
- **Período e listas:**
  - `--dias -5` virava 1 dia (agora usa o padrão);
  - "últimos 1 dias" agora é "último dia";
  - `saude lista --tipo` com um tipo desconhecido agora avisa.
- **Remédios e opções:**
  - `remedio remover` com id inexistente mostrava o uso em vez de "não achei";
  - `--dose` e `--nota` sem valor entravam como texto ("true", "tosse --nota").
- **Permissão da página:** regravar a página de saúde por cima de um arquivo existente mantinha a permissão antiga. Agora ela fica só para o dono (0600).

**Compras:**
- **Validação:**
  - o item "[object Object]" entrava na lista;
  - a frequência "constructor" passava (é uma chave que todo objeto do JavaScript tem).
- **Mensagens e opções:**
  - `compras qtd ITEM` sem o número dizia "informe o item";
  - `compras exportar --help` criava um arquivo chamado "--help": um `--opção` sem valor no fim virava nome.
- **Exportar** agora recusa lista vazia, nome começando com "-" e caminho protegido, e não sobrescreve arquivo existente.

**Vídeo com IA (Veo):** conferido com a documentação oficial (fluxo `predictLongRunning` → operação → `generatedSamples[0].video.uri`).
- **Espera:** girava 10 min quando a consulta dava erro. Agora erro 4xx para na hora, e falha de rede ou 5xx tenta 5 vezes.
- **Motivo:** uma operação com erro e o bloqueio pelo filtro de segurança do Google viravam "Resposta sem vídeo". Agora a mensagem diz o motivo.
- **Erro em HTML:** uma página de erro em HTML virava SyntaxError.
- **Pasta:** era criada mesmo quando não vinha vídeo.

**Outros:**
- **`criar servir`:**
  - pasta com acento dava erro 500 no redirecionamento;
  - "/%2Fimg" redirecionava para outro host (`//img/`);
  - pasta inexistente dava um ENOENT cru.
- **`imagem melhorar`:**
  - `--modo xyz` ia para a IA;
  - no modo auto sem ImageMagick, a IA rodava sem a trava de convidado.
- **Ferramenta `video`:**
  - as entradas agora têm a mesma trava de convidado da `imagem`;
  - `saida` que não é texto vira erro claro.
- **`camera vigiar`:**
  - com `--intervalo 0` dizia "a cada 0 s" e usava 30;
  - sem câmera, não sobra mais pasta vazia.
- **Uso:**
  - `tv xyz` procurava o adb antes de mostrar o uso;
  - mostrar o uso por falta de argumento agora sai com código 1 em imagem, vídeo, câmera, criar e tv.

**Mais rápido:** o terminal só carrega o agente (ferramentas, provedores, navegador) quando o comando usa. `--version`, `saude`, `compras` e `config` caíram de ~77 ms para ~50 ms aqui (de 78 para 31 módulos); no celular a diferença é maior.

**Node 18:** nenhuma API exclusiva do Node 20+ no código (busca e análise com a gramática ES2022).

**Testes:** 919 (918 passando, 1 pulado por rodar como root). Novos: `tests/polimento0461.test.js` (13). **CI:** verde nos Node 20, 22 e 24 (919/919 no Node 22).

## 0.46.0 — saúde, compras do mês, imagem, vídeo, câmera, TV e criar site/app

Base: o branch da 0.45.1 (ainda sem PR).

**Novo: assistente de saúde** (`src/saude.js`, guia `docs/SAUDE.md`). Não é médico: não diagnostica nem receita.
- **Diário:** pressão ("13 por 8" vira 130/80), glicemia (jejum/depois de comer), peso (com IMC), temperatura, saturação, batimentos, sintomas e remédios tomados.
- **Faixas de referência:** cada anotação é comparada com faixas para adultos (SBC 2020, SBD, OMS), testadas nos limites.
- **Triagem de emergência por regras fixas, antes da IA:** dor no peito, sinais de AVC, falta de ar, desmaio, convulsão, sangramento, suicídio (CVV 188), intoxicação (0800 722 6001)... O aviso aparece na hora, e o modelo é instruído a começar por ele.
- **Remédios:** cada horário vira uma rotina nova do tipo **lembrete**.
- **Página para a consulta:** com gráficos e sem nada carregado da internet.
- **Aliado `saude`:** é o único que lê o diário.
- **Dados protegidos:** os dados ficam numa pasta que as ferramentas de arquivo do agente não leem nem gravam (`SECRET_DIRS`, novo).

**Novo: rotina "lembrete"** — só uma notificação no horário (`routines create --lembrete "Pagar a luz" --cron ...`), sem IA.

**Novo: compras do mês + iFood** (`src/compras.js`).
- **Lista:** separada por seção do mercado (acento não atrapalha: "maca" acha "maçã"), com frequência mensal/quinzenal/semanal, preços e orçamento.
- **`compras ifood`:** copia a lista e abre o iFood. **O pedido e o pagamento são feitos no app:** o iFood não tem uma forma oficial para pedidos de fora, e o gemini-code não paga nem guarda senha ou cartão.

**Novo: imagem** (`src/imagem.js`, ferramenta `imagem` no chat).
- **Gerar e editar com IA:** o modelo de imagem do Gemini agora recebe a foto de entrada.
- **Melhorar:** sem IA pelo ImageMagick (nitidez, contraste, cor, ruído; `--ampliar` até 4x) ou com IA.
- **Descrever:** responde perguntas sobre uma imagem do disco (ex.: um print de erro).
- **Confirmação:** gerar com IA pergunta antes (cota).
- **Saída:** sempre um arquivo novo.

**Novo: vídeo e câmera** (`src/video.js`, `src/camera.js`).
- **Vídeo:**
  - melhorar (menos ruído, nitidez, cor, estabilizar) e slideshow de fotos com música, pelo ffmpeg no aparelho;
  - gerar com IA (Veo).
- **Câmera:**
  - foto pelo Termux:API ou webcam;
  - analisar (foto + IA);
  - **vigiar**: câmera de segurança que compara as fotos sem IA e avisa por notificação.
- **No chat:** as ferramentas `camera` (pergunta **toda** vez) e `video` ficam num aliado com o preset `midia`.
- **Corrigido:**
  - `media video` gravava sempre `video.mp4` (o segundo vídeo apagava o primeiro);
  - só aceitava o vídeo dentro da resposta; agora também baixa pelo endereço da API — a chave só vai para o endereço do Google.

**Novo: melhorador de TV** (`gemini-code tv diagnostico|otimizar|desfazer`, ações `diagnostico`/`otimizar` da ferramenta adb).
- **Diagnóstico (só lê):** memória, armazenamento, animações e os apps que mais pesam.
- **Otimizar (pergunta a cada passo, sempre):** animações 0,5x, limpar cache dos apps, fechar apps em segundo plano.
- **Nunca desinstala nada.**

**Novo: criar site e app** (`gemini-code criar site|app NOME`, skill `criar-site-e-app`).
- **Site:** responsivo e acessível, com modo escuro.
- **App (PWA):** instala no celular e funciona offline; vem com uma lista que salva no aparelho.
- **`criar servir`:** servidor só em 127.0.0.1, sem sair da pasta (`..`, `%2e%2e`, link), sem arquivos com ponto; pedido malformado recebe 400.
- **Teste no Chromium:** o service worker registra, e um texto `<img onerror>` digitado no app não executa.

**Ferramentas sob demanda:** `saude_*`, `camera`, `video` e `compras` só entram quando um aliado as usa (presets `saude`, `midia`, `compras`) ou com `config ferramentas-extras`. O chat comum não paga tokens por elas nem vê dados de saúde.

**Corrigido: skills com descrição em bloco YAML** (`description: >`) apareciam só como ">" — a `engenharia-agente`, que vem no projeto, chegava assim ao agente.

Testes: 906 no Node 20.20 e 22.22, com o bubblewrap real (905 passando, 1 pulado por rodar como root). Novos: `saude` (9), `lembrete` (3), `imagem` (6), `cameraVideo` (6), `tvOtimizar` (5), `criadorCompras` (6). ImageMagick e ffmpeg rodaram de verdade nos testes; as páginas (saúde, site, app) foram abertas num Chromium de verdade. ESLint 10.1.0: 0 problemas.

**CI:**
- **1ª rodada:** 906 testes, 903 passando, nos Node 20, 22 e 24. Os 3 pulados eram os testes de mídia, porque a máquina do GitHub não tem ImageMagick nem ffmpeg.
- **Mudança:** agora o CI instala os dois e define `GEMINI_CODE_EXIGIR_MIDIA=1`, que faz esses testes falharem em vez de pular.
- **2ª rodada (commit 0e76c7f):** 906/906 nos Node 20, 22 e 24, nenhum pulado; ESLint 0 problemas no Node 22.

**Limites:**
- Nada com IA de verdade foi testado aqui, porque este ambiente não tem chave nem rede para o Google: gerar/editar imagem, descrever, Veo e analisar foto.
- A câmera foi testada com câmera simulada (não há webcam aqui); a TV, com o adb falso.
- As faixas de saúde são para adultos.

## 0.45.1 — caça aos bugs: todas as ferramentas revisadas

Base: o branch da 0.45.0 (ainda sem PR). Cada ferramenta foi chamada com argumentos ruins (faltando, nulos, do tipo errado, gigantes, com byte nulo — 1.248 chamadas) e cada comando do terminal com argumentos vazios e errados (672); depois, revisão do código de cada uma. O que apareceu:

**Corrigido (segurança): um pedido malformado derrubava o serviço de rotinas.** `GET http://[ HTTP/1.1`, sem token, fazia o `new URL` lançar dentro do servidor e o processo inteiro caía (reproduzido). Agora responde 400 e segue no ar.

**Corrigido: um servidor MCP podia derrubar o chat.** O nome das ferramentas MCP (`mcp__servidor__ferramenta`) ia direto para a API, que exige só letras, números, `_` e `-`, até 64 caracteres — e o MCP permite ponto e até 128. Um servidor `blender.local` ou um nome comprido fazia a API recusar o pedido inteiro. Agora o nome exposto segue a regra (sem colisão) e a chamada volta ao servidor e à ferramenta certos. E o esquema dos argumentos, que os servidores mandam em JSON Schema completo (`additionalProperties`, `$ref`, `const`, `"type": ["string","null"]`...), é traduzido para o subconjunto que o Gemini aceita (`src/schemaGemini.js`); ferramenta sem argumentos não manda mais o objeto vazio que a API recusa. Os provedores compatíveis com OpenAI seguem recebendo o original.

**Corrigido: `browser` declarava os tipos em maiúsculas** (`STRING`, `INTEGER`): valia no Gemini, mas não é JSON Schema para o llama.cpp/OpenAI.

**`search_files`:**
- `path` pode ser um arquivo (antes dizia "nenhuma ocorrência" sem abrir);
- linhas `\r\n` (Windows) quebravam a âncora `$`;
- `file_glob` aceita glob (`*.js`, `src/**/*.ts`) — o que o modelo manda; antes era só sufixo e `*.js` nunca casava;
- respeita os `.gitignore`;
- **regex do modelo roda numa thread com prazo** — `(a+)+$` numa linha comprida travava o processo inteiro (e o cowork junto);
- linha longa mostra o trecho em volta da ocorrência.

**`run_checks` segue a regra da sandbox** (roda scripts do projeto, que o modelo pode ter editado): só o que você aprova na hora roda fora; o resto, na sandbox. Convidado do cowork: só na sandbox, ou confirmando a cada vez. O prazo agora é o maior entre 2 min e o `shellTimeoutMs` (suíte grande era morta no meio). **Corrigido:** comando com `cwd` no `/tmp` fora do projeto falhava na sandbox ("Can't chdir"): a pasta aparece lá dentro, só leitura.

**`web_fetch` respeita as regras "permitir"** (`config permitir "web_fetch(https://docs.python.org/*)"` não mudava nada; agora dispensa a pergunta, a cada redirecionamento).

**Argumentos das ferramentas:**
- vazios, nulos ou em lista viravam `TypeError` cru; agora a ferramenta responde o que falta;
- caminho com byte nulo é recusado;
- falha do sistema ao gravar (sem permissão, disco cheio, nome comprido, destino que é pasta) vira "Erro: não deu para gravar X: motivo";
- **modelo local** (llama.cpp, Ollama, OpenAI-compatível): JSON quebrado nos argumentos virava `{}` em silêncio e o modelo não entendia o erro; agora vírgula sobrando e cerca ` ```json ` são consertadas, e o resto vira "argumentos em JSON inválido" com o que chegou.

**`read_skill`** aceita a pasta da skill e o nome dela (antes: `EISDIR` cru), tem limite de tamanho, e um `SKILL.md` ilegível não derruba a lista (nem o prompt do sistema).

**Perfis e subagentes só leitura** (`explore`, `plan`, `review`, explorador...) ganharam o `glob_files`, que também só lê; ele ganhou a trava de convidado.

Testes: 871 no Node 20.20 e no 22.22, com a sandbox real (870 passando, 1 pulado por rodar como root). Novos: `tests/buscaV0451.test.js` (6), `tests/schemaGemini.test.js` (5), `tests/skillsV0451.test.js` (4), `tests/argumentos.test.js` (3) e mais em `sandbox`, `areaTrabalho`, `routineApi` e `webTools`. ESLint 10.1.0: 0 problemas. No CI (Node 20, 22 e 24, com bubblewrap, usuário comum): 871 de 871, com os testes de fuga reais rodando.

**Limites:** a tradução do esquema para o Gemini foi testada contra esquemas no formato do zod e do pydantic, não contra a API do Google de verdade (este ambiente não tem chave).

## 0.45.0 — sandbox do sistema para o shell

Base: o branch da 0.44.1 (ainda sem PR). Até aqui a única barreira do `run_shell` era a confirmação. Sem ela — `confirmShell` desligado, regra `permitir`, rotina agendada — o comando rodava com todos os poderes do usuário: um texto de página da web que convencesse o modelo podia ler `~/.ssh`, mandar a chave para fora ou deixar algo no `~/.bashrc`.

**Novo: sandbox do `run_shell`** (`src/sandbox.js`, Linux com bubblewrap; guia em `docs/SANDBOX.md`). Regra: **se o gemini-code não te perguntou, o comando roda isolado.**

- Disco **só leitura** menos a pasta do projeto (e as liberadas com `config add-pasta-gravavel`); `/tmp` e `/run` vazios e descartáveis.
- `~/.gemini-code`, os arquivos protegidos e as credenciais comuns (`~/.ssh`, `~/.aws`, `~/.gnupg`, `~/.docker`, `~/.config/gh`, `~/.netrc`, perfis de navegador...) **invisíveis**; variáveis com cara de segredo não passam.
- **Sem rede** (nem a própria máquina), a não ser com `config set-sandbox-rede on`.
- O **`.git` inteiro só leitura**: um hook, o `core.fsmonitor` ou um `.git/commondir` plantado faria o próximo `git` do usuário rodar um comando fora da sandbox (testado: renomear o `.git` também falha).
- Filtro **seccomp** (BPF montado no próprio JS) que nega socket `AF_UNIX`, io_uring e o chaveiro do kernel: com o disco só leitura ainda dava para **conectar** num socket existente (Docker, D-Bus, X11, ssh-agent) e sair por ele.
- Sem capabilities, sem criar user namespace dentro, processos isolados e nova sessão de terminal.
- Modos: `config set-sandbox auto` (padrão: o que roda sem aprovação na hora), `sempre` (até o que você aprova; sem sandbox, recusa) e `off`.
- Se o comando precisar sair dela, o agente pede `fora_da_sandbox` — e isso **sempre** pergunta, mesmo com `confirmShell` desligado.
- **Rotinas**: o `run_shell` (se estiver na lista de ferramentas) agora roda na sandbox em vez de ser recusado.
- `gemini-code sandbox` mostra se funciona aqui e o que libera/esconde; `gemini-code sandbox testar "cmd"` roda um comando lá dentro; o `doctor` ganhou `sandbox`.
- O `bwrap` só é usado se estiver numa pasta do sistema ou do `PATH` fora das pastas que o agente grava — senão um `bwrap` falso plantado pelo modelo seria executado.

**Novo: gravar fora do projeto pergunta.** `write_file`, `edit_file` e `edit_files` perguntam antes de gravar fora da pasta do projeto, da temporária e das pastas liberadas (uma pergunta por edição; numa rotina, recusa). Aberto na HOME, os arquivos "ponto" (`~/.bashrc`, `~/.config/...`) contam como fora. Desliga com `config set-confirmar-fora off`. E o modelo **não grava nada dentro do `.git`**, nem um arquivo `.git` (`gitdir:`).

**Corrigido (segurança): o autoGit rodava comando plantado.** As fotos automáticas do projeto rodam `git add -A` a cada turno, fora de qualquer sandbox, com a config do repositório — e o modelo podia gravar `.git/config` com `write_file` sem perguntar. Um `core.fsmonitor` ali virava um comando rodando a cada turno (reproduzido antes da correção). Agora o autoGit roda o git com `core.fsmonitor`, `core.hooksPath` e `commit.gpgSign` anulados e não tira foto de repositório cuja config define um filtro (`filter.*.clean`); filtro só na config global (git-lfs) continua valendo.

**Também:** encerrar um comando de fundo logo que começou deixava o processo de dentro da sandbox órfão (o bwrap só liga o "morrer junto" no fim da montagem); agora a árvore inteira é derrubada. `shell_status` com `encerrar` não diz mais "rodando" para um comando que acabou de morrer. O navegador do agente tem 60 s (antes 20 s, menos que os 30 s de qualquer outro comando) para abrir pela primeira vez: no CI, a partida a frio do Chrome no Node 20 passou dos 20 s.

Testes: 846 no Node 20.20 e no 22.22 com o `ws` e um bwrap compilado aqui (845 passando, 1 pulado por rodar como root); sem bwrap, os 6 testes com a sandbox de verdade pulam (e no CI são obrigatórios: `GEMINI_CODE_EXIGIR_SANDBOX=1`). Os testes de sandbox passam também rodando como usuário comum (o caminho do user namespace, como no CI). Novos: `tests/sandbox.test.js` (24: o filtro seccomp conferido num emulador de BPF; a decisão do `run_shell` com um bwrap falso; e fugas reais — gravar fora, ler segredos, rede, socket do sistema, `.git`, timeout e encerrar sem deixar órfão), `tests/areaTrabalho.test.js` (7) e mais 2 em `tests/snapshots.test.js`. ESLint 10.1.0: 0 problemas. No CI (Node 20, 22 e 24, Ubuntu 24.04 com bubblewrap 0.9.0, usuário comum): 846 de 846, com os 6 testes de fuga reais rodando.

**Limites:** só Linux (x86_64 e arm64). No Android/Termux o sistema não deixa criar os namespaces; no macOS ainda não há suporte; no Windows não existe — nesses casos o modo `auto` funciona como antes (com a confirmação). Dentro da sandbox o `.git` é só leitura, então commit e checkout pedem para sair dela. Com a rede ligada, um comando ainda pode mandar para fora o que consegue ler.

## 0.44.1 — a TV no dia a dia: rotinas sem IA, vídeo direto na TV e o aliado da TV

Base: o branch da 0.44.0 (ainda sem PR). O controle da TV por adb passa a conversar com o resto: rotinas, navegador e Aliados.

**Novo: rotinas de TV sem IA** — `gemini-code routines create --name "Dormir" --tv "tecla dormir" --cron '0 23 * * *' --alvo 192.168.0.50`. Um `--tv` por passo (`tecla`, `abrir`, `fechar`, `link`, `digitar`, `esperar N`, `estado`, `info`). Não gasta IA nem precisa de internet.

- **Só o que não destrói nada**: reiniciar, desinstalar, limpar dados, instalar, configurações e o shell livre são recusados na criação **e de novo na hora de rodar** (se alguém editar o arquivo à mão).
- Os passos rodam sem perguntar — quem criou a rotina os aprovou ali (o modelo não grava o `routines.json`). As regras `negar` continuam valendo.
- TV por Wi-Fi: reconecta antes de cada execução (a conexão do adb cai quando a TV dorme), com a porta padrão quando só o IP foi dado.
- **Nunca repete sozinha**: repetir um `power` desfaria o primeiro. Para por no primeiro passo que falhar e conta qual (`routines logs`); `--notificar` avisa.

**Novo: `abrir_link`** (`gemini-code adb link URL [APP]`): abre um endereço no app certo do aparelho (um vídeo do YouTube abre no YouTube da TV). Com o navegador da 0.44.0, o agente acha o vídeo e manda tocar na TV. Só `http`/`https`; o endereço chega literal ao shell da TV (testado com `';reboot;'` dentro do link); pede confirmação como as outras ações que mudam o aparelho.

**Teclas `dormir`/`acordar`** (e `desligar`/`ligar`): desligam e ligam a tela **sem alternar**. O `power` alterna — numa rotina das 23h, se a TV já estivesse desligada, ele a **ligaria**. **Corrigido:** a tecla `liga` era o `power` (alternava); agora acorda.

**Novo: aliado da TV** — preset `tv` (adb + navegador + `web_fetch`): `gemini-code aliados criar tv --ferramentas tv --instrucoes "..."`.

**Corrigido: regras do adb nunca batiam como a documentação mostrava.** O `docs/TV_ADB.md` ensinava `config permitir "adb"` (o comando recusa: "permitir" exige um padrão) e o código citava `adb(tecla*)`, que nunca batia — a regra era comparada com o JSON `{"acao":"tecla",...}`. Agora a regra olha também o comando como se escreve (`tecla ok`, `abrir_app com.netflix.ninja`): `config permitir "adb(tecla *)"` libera as teclas e só elas (`digitar` com o texto "tecla x" continua perguntando). Regras antigas, que batiam no JSON, continuam valendo. Ações sensíveis continuam perguntando mesmo com "permitir".

**Também:** a leitura dos comandos de texto (`gemini-code adb ...` e `--tv`) mora num lugar só (`argsDoComando`); no navegador, se a checagem de um site der erro, a navegação é barrada (antes ficaria pendurada) e um evento mal tratado não derruba mais o processo; o adb falso dos testes virou `tests/fixtures/adbFalso.js`, usado pelos testes da ferramenta e das rotinas.

Testes: 813 (812 passando, 1 pulado por rodar como root) no Node 20.20 e no 22.22, com o `ws`; no CI (Node 20, 22 e 24), 813 de 813. Novos: `tests/rotinaTv.test.js` (5, inclusive o terminal de ponta a ponta com o adb falso: o "aparelho" recebe `KEYCODE_SLEEP` e o `am start` do link) e mais 5 em `tests/adbTools.test.js` e 1 em `tests/navegador.test.js`. ESLint 10.1.0: 0 problemas.

**Limites:** não testado numa TV de verdade; `KEYCODE_SLEEP`/`WAKEUP` existem desde o Android 4.4W, mas cada fabricante trata a tela/standby do seu jeito. A rotina só roda com `routines service` ativo (no PC ou no Termux).

## 0.44.0 — navegador de verdade e rotinas que rodam o agente

Base: `main` depois da mesclagem do PR #6. Fecha as duas lacunas apontadas na comparação com Claude Code, Codex, Antigravity e Hermes: o agente só **lia** páginas (`web_fetch`) e as rotinas só **verificavam um site** (`http-check`).

**Novo: ferramenta `browser` — um navegador de verdade para o agente** (`src/navegador.js`, `src/tools/browserTools.js`). Chrome/Chromium/Edge sem janela: abre um site, lê a página já montada (inclusive as feitas em JavaScript, que o `web_fetch` não vê), lista os elementos numerados, clica, digita (campo, lista de opções, Enter para enviar), rola, volta e tira print. No chat basta pedir ("abre o site X e veja o preço", "testa o login do meu app em localhost:3000"). Segurança:

- **Sem porta de depuração**: o navegador é comandado por um pipe (`--remote-debugging-pipe`), então nenhuma página fala com ele por trás do agente.
- **Rede local bloqueada na hora de conectar**: todo o tráfego do navegador (até o de `127.0.0.1`) passa por um proxy do gemini-code que resolve o nome e confere o endereço no momento da conexão, com a mesma regra do `web_fetch` (sem a brecha de DNS rebinding). `config set-navegador-local on` libera só o loopback, para testar o próprio app.
- **Aprovação por site**: abrir um site novo pergunta (mesmas regras do `web_fetch`: `confirmWeb`, `webDominiosPermitidos`, `negar`/`permitir` com o nome `browser`). Dentro do site aprovado o agente age sem perguntar a cada clique; ir para **outro** site por clique, formulário, redirecionamento ou script é barrado até ele pedir com "abrir". Abas novas abertas pela página são fechadas na hora.
- **A página não engana a leitura**: os scripts do gemini-code rodam num mundo isolado (como os de uma extensão). Achado na revisão antes de fechar a versão: com eles no contexto da página, um site trocava `Element.prototype.getAttribute` e o agente lia "Cancelar pagamento" no botão que confirmava — agora há teste para isso.
- **Perfil temporário**: sem as contas e os cookies do usuário; apagado ao fechar (e na saída do programa). Downloads recusados; alertas da página dispensados (e contados ao agente); só `http`/`https`; o modelo nunca manda JavaScript — só rodam os scripts fixos do gemini-code; valor de campo de senha não vai para o modelo.
- `gemini-code doctor` mostra o navegador encontrado; `config set-navegador-path` aponta um. A busca prefere o Google Chrome (traz o auxiliar da sandbox; um Chromium baixado à parte pode não conseguir usá-la no Ubuntu 23.10+). Se o navegador não sobe, a mensagem mostra a linha de erro dele e, sendo a sandbox, o que fazer — ela nunca é desligada sozinha (achado no CI: o Chromium avulso do runner travava e a mensagem só mostrava registradores).

**Novo: rotinas com agente** (`gemini-code routines create --prompt "TAREFA" ... --cron '0 8 * * 1-5'`). O agente faz a tarefa sozinho no horário marcado:

- **Ninguém está olhando**: enquanto a rotina roda, toda confirmação vira "não" na hora, sem ler o terminal (mesmo com o serviço aberto num terminal de verdade). Conferido de ponta a ponta: o modelo pede `run_shell`, a pergunta é respondida "não" e o comando não roda.
- Ferramentas **só de leitura** por padrão (`read_file`, `list_dir`, `search_files`, `glob_files`); `--ferramentas a,b` escolhe outras (ou `nenhuma`), `--passos N` limita os passos. Não repete sozinho em caso de falha (cada tentativa gasta tokens e refaria ações).
- A resposta fica no histórico (`routines logs`) e num artefato (`artifacts show ID`); `--notificar` avisa pelo `termux-notification` (Android), `notify-send` (Linux) ou notificação do macOS — o texto vai sempre como argumento, nunca dentro de um comando.
- **`routines.json` entrou em `PROTECTED_PATHS`**: se o modelo pudesse gravá-lo, agendaria a si mesmo para depois, sem ninguém olhando.
- A API de rotinas (localhost, com token) aceita a mesma ação.

**Também:** `artifacts show`/`list` e `routines logs` passam o texto pelo filtro do terminal (agora guardam respostas do modelo); o print do adb e o do navegador usam o mesmo auxiliar (`destinoPngNovo`: só `.png` novo, fora das áreas protegidas); em modelo local com contexto curto, `browser` é a primeira ferramenta a sair quando não cabem todas.

Testes: 803 (802 passando, 1 pulado por rodar como root) no Node 20.20 e no 22.22, com o `ws`; no CI (Node 20, 22 e 24), 803 de 803, com os testes de navegador real rodando no Google Chrome do Ubuntu do GitHub. Novos: `tests/navegador.test.js` (11 — proxy bloqueando IP local, nome que resolve para ele, IPv6 e metadados de nuvem; e, com um **Chromium de verdade** contra servidores locais, página em JavaScript, clique, redirecionamento, formulário, lista, alerta, aba nova, outro site barrado, rede local barrada mesmo com o "sim", regra `negar`, página tentando falsificar a leitura, print e perfil apagado; a parte com navegador pula se não houver um) e `tests/rotinaAgente.test.js` (9). ESLint 10.1.0: 0 problemas.

**Limites:** não testado contra sites reais da internet (este ambiente não tem saída direta), nem no Termux, nem com um modelo de verdade decidindo os cliques — os testes simulam o modelo. O navegador ignora `HTTPS_PROXY` (rede que exige proxy de saída não funciona). Aprovar um site confia nele: o JavaScript da página recebe o que o agente digitar ali. As rotinas rodam enquanto `routines service` estiver ativo (é local, não nuvem); notificação no macOS não foi testada.

## 0.43.5 — isolamento do ambiente MCP e confiança de projetos fail-closed (ramo feat/cyber-external-benchmarks; entrou neste ramo na 0.84.0)

**Segurança de subprocessos MCP.** Servidores MCP stdio deixam de herdar todo o ambiente do processo Gemini Code. Agora recebem apenas PATH, HOME, diretórios temporários, locale e variáveis básicas do sistema. Tokens de GitHub/cloud, chaves de API e NODE_OPTIONS só chegam a um servidor quando configurados explicitamente em `mcp.json`.

**Instruções de repositórios não confiáveis.** `AGENTS.md`, `GEMINI.md`, comandos e subagentes do projeto ficam bloqueados por padrão quando não existe uma decisão explícita. O chat continua perguntando; em `run`, cowork e CI sem terminal, a falta de resposta não vira confiança implícita. `confiancaProjeto: "sempre"` continua disponível como opção global deliberada.

**Execução automática de testes.** Com `confirmShell: false`, `run_checks` só executa scripts do projeto quando a pasta está explicitamente confiada. A confirmação lembrada é por pasta, não global para todo o processo.

**Runtime suportado.** A versão mínima passa para Node.js 22. A matriz CI usa Node 22, 24 e 26; Node 18 e 20 estão fora de suporte oficial.

## 0.43.4 — resposta longa não cai mais no tempo limite, e CI no Node 24

Base: `main` depois da mesclagem do PR #5.

**Corrigido: resposta longa de modelo falhava fora do chat.** Os provedores `llamacpp`, `ollama` e `openai` só pediam streaming quando havia quem exibisse os pedaços, ou seja, no chat. No `run`, no cowork, nos subagentes (`delegate_task`) e nos workflows o pedido ia com `stream: false`, e o servidor só respondia quando acabava de gerar. Assim o tempo limite, que é de **inatividade**, virava limite da resposta **inteira**:

- **llama.cpp:** geração com mais de 180 s (`llamaCppTimeoutMs`), comum num celular, falhava com "sem resposta... o servidor travou". No modo híbrido o trabalho era jogado fora e repetido na nuvem.
- **Ollama:** o `fetch` do Node desiste de esperar o cabeçalho em 300 s. Medição com um servidor que imita o Ollama gerando por 330 s, sem `onText`: o código anterior **falhou aos 301 s** com "não consegui conectar... (UND_ERR_HEADERS_TIMEOUT)" e a dica de instalar o Ollama; o novo **terminou em 330 s** com a resposta inteira (33 de 33 pedaços).
- **openai** (OpenRouter, LM Studio...): o mesmo com o `openaiTimeoutMs` (300 s); um modelo que pensa muito passava dele.

Agora os três pedem **sempre** em streaming. O `onText` (e o `enableStreaming`) só decide se os pedaços aparecem enquanto chegam; quem não exibe recebe o texto inteiro no fim, como antes. Se um servidor ignorar o `stream` e responder JSON inteiro, o texto não se perde (a escolha é pelo `Content-Type`). A regra ficou registrada no `AGENTS.md`.

**Ollama com a mensagem certa.** Um Ollama que conecta e fica 5 min calado aparecia como "não consegui conectar, instale o Ollama"; agora a mensagem diz que ele ficou sem responder e sugere `ollama ps`. Conexão que cai no meio da resposta virava um `terminated` cru; agora tem mensagem própria e conta como falha de rede (o híbrido tenta o outro lado se nada foi exibido ainda).

**CI:**

- `actions/checkout` e `actions/setup-node` passaram da v4 para a v7. As v4 rodavam no runtime Node 20, que o GitHub está aposentando (era o aviso das execuções).
- `persist-credentials: false` no checkout: o CI só lê o código, então o `GITHUB_TOKEN` não fica gravado no `.git` para os passos seguintes.
- Node 24 (LTS) entrou na matriz, ao lado do 20 e do 22.

Testes: 783 (782 passando, 1 pulado por rodar como root) no Node 20.20 e no 22.22, com o `ws`. No CI, disparado no branch antes do PR, os três jobs passaram, e no Node 24 foram 783 de 783 (lá não se roda como root): https://github.com/nejo27275-maker/Gemini-Code/actions/runs/40098291779. São 7 novos, com servidores HTTP reais que imitam o llama-server (geração de ~720 ms com tempo limite de 300 ms), o Ollama (NDJSON em pedaços e conexão que cai no meio) e a API OpenAI. Seis deles **falham no código anterior** (conferido); o sétimo protege o caso do servidor que ignora o `stream`. ESLint 10.1.0: 0 problemas. Varredura de segredos e autoteste das avaliações (7/7) limpos.

**Limites:** não foi testado com Ollama, llama.cpp ou modelo de verdade, só com servidores simulados. No Ollama o primeiro pedaço ainda precisa chegar em até 5 min (limite do `fetch` do Node, que não dá para mudar sem dependência nova): carregar um modelo grande num celular lento pode passar disso, mas agora com a mensagem certa.

## 0.43.3 — cowork testado de verdade no CI, TVs Android 11+ e ESLint real

Base: `main` depois da mesclagem do PR #4 (CI verde no PR e no `main`, Node 20).

**Cowork com WebSocket real no CI.** Até aqui o transporte só tinha sido conferido à mão. Novo `tests/coworkWebSocket.test.js` sobe o servidor de verdade numa porta local e conecta um cliente `ws` de verdade: tarefa vai e volta e nem o token nem o texto aparecem no fio; token errado fecha com 4401 e a 6ª tentativa do mesmo IP recebe HTTP 429 antes do upgrade; cliente antigo recebe o aviso para atualizar; mensagem acima de 1 MiB é recusada pelo transporte (1009); a 9ª conexão recebe HTTP 503. Roda onde o pacote `ws` está instalado (no CI, sempre, pelo `npm ci`); sem ele, os testes são pulados com o motivo. `startServer` passou a aceitar `host`, porta 0 e a função do agente (para o teste) e mostra a porta real.

**Corrigido:** com a porta ocupada, `gemini-code cowork server` caía com um evento `error` sem tratamento (pilha técnica); agora diz que a porta está em uso e como escolher outra.

**ADB em TVs com Android 11+ (Google TV, Chromecast com Google TV...).** Essas usam "Depuração por Wi-Fi" com código de pareamento, que o `conectar` sozinho não cobria:

- `descobrir` (leitura): lista o que os aparelhos anunciam na rede (`adb mdns services`) e diz o próximo passo — parear ou conectar.
- `parear`: `adb pair ip:porta código`; exige o ip:porta de pareamento (outra porta) e os 6 dígitos da tela, e pede confirmação (é dar confiança a esta máquina).
- Comandos `gemini-code adb descobrir` e `gemini-code adb parear IP:PORTA CÓDIGO`; passo a passo em `docs/TV_ADB.md`.
- `gemini-code doctor` mostra se o `adb` foi encontrado (pelo `adbPath`), o aparelho padrão, e se o cowork tem o pacote `ws`.

**ESLint de verdade.** O `.eslintrc.json` só funcionava no ESLint 8 (o 9 e o 10 o ignoram) e o `scripts/lint.js` passava `--ext`, que o ESLint 9 removeu — quem instalasse um ESLint atual tinha o `npm run lint` quebrado, e o CI só checava sintaxe. Agora há `eslint.config.js` (formato novo, mesmas regras: as recomendadas do ESLint + os ajustes do projeto, sem dependência extra), o `npm run lint` falha também com aviso, e o CI instala uma versão fixa (10.1.0) para rodá-lo no job do Node 22. Primeira execução no projeto inteiro: um único aviso (um `eslint-disable` de uma regra que nem existe mais), corrigido.

**CI:** testes no Node 20 e 22 (antes só 20, que saiu de suporte em abril/2026). O 24 não entrou porque não havia como testá-lo localmente.

Testes: 776 (775 passando, 1 pulado por rodar como root) com o pacote `ws` disponível, no Node 20.20 e no 22.22; sem o `ws` (este ambiente) os 6 de WebSocket são pulados. Lint com o ESLint 10.1.0 real: 0 erros e 0 avisos.

**Limites:** o `parear`/`descobrir` não foi testado com uma TV de verdade (adb falso nos testes); o `descobrir` depende de o roteador deixar passar mDNS.

## 0.43.2 — revisão completa: injeção no aparelho, terminal enganado e ESLint zerado

Revisão de todo o código desta série (Aliados, cowork cifrado, limitador, adb) e dos pontos de confirmação do projeto, procurando defeito reproduzível. Cada correção abaixo tem teste que **falha no código anterior** (conferido rodando os testes novos contra o commit anterior).

**Corrigido:**

- **P1 — injeção de comando na TV pelo adb.** O `adb shell a b c` junta os argumentos com espaço **sem escapar** (comentário no próprio código-fonte do adb: "just like ssh") e o shell do aparelho os interpreta. `digitar` com o texto `a;reboot` reiniciava a TV; um `valor` de `config` rodava qualquer comando lá — e `digitar`/`config` podiam estar liberados sem confirmação (`adbConfirm:false` ou regra "permitir"). Agora todo argumento que vai ao shell do aparelho sai entre aspas simples (`noAparelho`) e chega literal. **A v0.43.1 afirmava "sem shell: não há injeção" — valia só para esta máquina, não para o aparelho.** O teste usa um adb falso que junta os argumentos como o real e os roda num `sh` com comandos falsos do aparelho.
- **P2 — o `shell` livre do adb e gravações em `secure`/`global` rodavam sem perguntar** com `adbConfirm:false` ou "permitir": a heurística de comando destrutivo é de comandos de PC (não reconhece `reboot`, `pm uninstall`, `settings put global package_verifier_enable 0`). Agora confirmam sempre.
- **P2 — o print (`adb tela`) gravava em qualquer caminho sem perguntar**, inclusive sobrescrevendo código do projeto ou arquivos protegidos do gemini-code com bytes de imagem. Agora só cria um `.png` novo, fora das áreas protegidas.
- **P2 — confirmações enganáveis pelo terminal.** O texto do modelo/arquivo/servidor ia cru para a pergunta: um comando com `\r` + `ESC[2K` apagava a própria parte perigosa da tela e o usuário confirmava achando que era outra coisa; caracteres de direção (U+202E…) reordenavam o texto; centenas de linhas em branco empurravam o perigoso para fora da tela. Novo `src/ui/textoSeguro.js` (`paraExibir`) em todas as perguntas: `run_shell`, adb, MCP, `/passo`, memória dos aliados, `web_fetch`, `run_checks` e a pergunta de confiança no projeto (nomes de arquivo do repositório).
- **P2 — a resposta do modelo chegava ao terminal com sequências de controle.** Um modelo manipulado por uma página podia gravar na área de transferência (OSC 52 — o usuário depois cola um comando que nunca viu), limpar a tela ou disfarçar links. `paraTerminal` filtra chat (inclusive streaming, com a sequência partida entre pedaços), `run`, `ciencia`, `sub`, workflows, persona, `live`, cowork, aliados e a linha "→ usando ferramenta". Mantém acentos, emoji, quebras de linha e as marcas de direção comuns em texto RTL.
- **P3:** texto guardado dos aliados (instruções importadas de terceiros, descrição, memória) perde controles C1 e de direção; porta do adb validada (1–65535); `abrir_app` avisa quando o app não existe (o `monkey` sai com 0 mesmo assim); `instalar` exige `.apk`.

**Qualidade:** ESLint 10 com as regras recomendadas agora dá **0** apontamentos no projeto inteiro (eram 31, todos de código anterior a esta série): atribuições inúteis, erros relançados sem a causa original (`mcpClient`, `workflowCommands`), escapes desnecessários, BOM literal num regex (`subagent`), imports e variáveis sem uso; regex com caracteres de controle de propósito ficaram com `eslint-disable` justificado. Nenhum era bug escondido, exceto um teste: "passa allowedTools adiante pro execute" nunca chamava o `execute` — agora chama e confere.

Testes: 767 (766 passando, 1 pulado por rodar como root), no Node 22. Novos: `tests/textoSeguro.test.js` (11, inclusive `run` e chat de ponta a ponta contra um servidor que devolve OSC 52) e `tests/adbTools.test.js` reescrito (16). Lint de sintaxe, varredura de segredos e autoteste das avaliações (7/7) limpos.

**Limites:** o filtro de terminal cobre os caminhos por onde o texto do modelo é impresso hoje; um caminho novo precisa usar `paraTerminal`/`paraExibir` (regra registrada no `AGENTS.md`). O adb continua sem teste contra uma TV real.

## 0.43.1 — controlar a TV e outros aparelhos por ADB

**Novo: ferramenta `adb`** (`src/tools/adbTools.js`) e comando `gemini-code adb`. O agente passa a controlar aparelhos Android **do próprio usuário** (Android TV, celular, tablet) por USB ou pela rede local, com o `adb` do Android SDK: listar/abrir/instalar/desinstalar/limpar apps, navegar numa TV pelas teclas do controle (`cima`, `baixo`, `ok`, `voltar`, `home`, `play`, `volume+`…), digitar texto, ler e gravar `settings`, tirar print (`screencap`), ver `logcat`, reiniciar e um `shell` livre no aparelho. No chat dá para pedir em português ("abre o YouTube na TV", "desce e entra", "tira um print"); também há o comando direto `gemini-code adb ...`. Guia completo em `docs/TV_ADB.md`.

**Segurança (igual ao `run_shell`):**

- Comandos montados como **lista de argumentos** e executados com `execFile` — **sem shell**: aspas, `;`, `$()` e afins não são interpretados, então não há injeção. O alvo (serial/ip) é validado e não pode começar com `-` (não vira uma flag do adb).
- Toda ação que **muda** o aparelho pede confirmação no terminal; as de **leitura** (`dispositivos`, `info`, `apps`, `estado`, `tela`, `logcat`) não pedem. Ações **irreversíveis** (reiniciar, desinstalar, limpar dados, `shell` destrutivo pela heurística do `run_shell`) confirmam **mesmo** com `adbConfirm:false`.
- As regras do config valem: `negar` bloqueia em qualquer modo (vem do loop do agente) e a nova função `permissions.permitido` deixa `permitir: ["adb"]` (ou com padrão) dispensar a confirmação de ações específicas. Config: `adbPath`, `adbSerial`, `adbPorta`, `adbConfirm`, com `gemini-code config set-adb-path|set-adb-serial`.
- O adb só conecta em aparelho onde o dono ligou a depuração e confiou nesta máquina (o aparelho pede confirmação). Não é ferramenta de invasão.

**Rodar na própria TV:** Android TV é Android; o gemini-code roda nela via Termux (sideload), como em qualquer Android (`ANDROID_TERMUX.md`). Na prática, controlar a TV de fora por adb é mais confortável do que digitar nela.

Testes: 20 novos em `tests/adbTools.test.js`, com um `adb` falso que registra os argumentos exatos de cada chamada — conferindo a montagem dos comandos, a confirmação (e o que a dispensa/força), o mapa de teclas, o alvo `-s`, o print salvo e as mensagens de erro (adb ausente, aparelho offline). ESLint 10 limpo. Não testado contra uma TV real (sem adb nem aparelho neste ambiente).

**Limites honestos:** controlar por adb não "deixa a TV mais rápida" por mágica — dá para fechar/limpar/desinstalar apps e ajustar configurações, com a sua confirmação, e nada além do que o adb já permite. Marcas diferentes usam nomes de app e caminhos de configuração diferentes; o agente descobre com `apps`/`estado`, mas pode errar o pacote.

## 0.43.0 — blindagem: cowork cifrado de ponta a ponta e limites contra sobrecarga

**Falha corrigida — P1: o token do cowork e todas as tarefas iam abertos pela rede.** O celular mandava `{type:"auth", token}` em texto puro por `ws://`, e as tarefas e respostas também. Qualquer um na mesma Wi-Fi com um capturador de tráfego pegava o token e rodava o agente inteiro no PC (arquivos e shell); com ARP spoofing, podia até alterar as tarefas no caminho. Confirmado no código anterior (`ws.send(JSON.stringify({ type: 'auth', token }))` no `client.js`); o teste novo procura o token e o texto da tarefa em cada quadro da rede.

**Protocolo 2** (`src/cowork/canalSeguro.js`, só `crypto` do Node, sem dependência nova): o servidor manda um nonce e uma chave X25519 efêmera; o cliente responde com os dele e uma prova HMAC-SHA256 do token sobre toda a transcrição; o servidor confere e devolve a própria prova, que o celular confere antes de mandar qualquer tarefa. As chaves de sessão saem por HKDF do segredo X25519, salgadas com o token, uma por direção; cada mensagem vai em AES-256-GCM com nonce = direção + contador, e o contador tem de ser exatamente o próximo. Resultado: o token não passa pela rede; um PC falso não recebe tarefas; quem está no meio não lê nem altera nada; mensagem repetida, pulada, adulterada ou refletida derruba a conexão; autenticação gravada não serve em outra conexão; e o tráfego gravado continua ilegível mesmo se o token vazar depois (sigilo futuro). Tamanho e horário das mensagens continuam visíveis.

**Contra sobrecarga (DoS):**

- cowork: no máximo 8 conexões; 10 s para autenticar; a autenticação tem de ser a primeira mensagem (qualquer desvio fecha); IP com 5 falhas (token errado ou lixo) em 15 min é recusado com HTTP 429 antes do aperto de mão; 60 mensagens por minuto por conexão; uma tarefa por vez (antes várias rodavam juntas na mesma conversa); compressão desligada (sem "bomba" de descompressão); cliente com teto de 16 MiB por mensagem (o padrão do `ws` era 100 MiB).
- API de rotinas: cabeçalhos em até 10 s e requisição inteira em até 30 s (contra "slowloris"), no máximo 128 conexões e 64 cabeçalhos, controle por IP com memória limitada (antes um `Map` que só crescia) e IP bloqueado por 15 min depois de 10 tokens errados.
- `src/limitador.js`: janela por chave com teto de memória, usado pelos dois.

**Novo:** `gemini-code cowork novo-token`. As versões anteriores já mandaram o token aberto: depois de atualizar o PC e o celular, troque-o. Um celular antigo é recusado com o aviso para atualizar.

**Quebra de compatibilidade (intencional):** cowork 0.43 não conversa com 0.42 ou anterior, nos dois sentidos.

Também: o recurso de agentes pessoais da v0.42.0 passou a se chamar **Aliados** (`gemini-code aliados`, `/aliado NOME`, `/aliados`, pasta `~/.gemini-code/aliados/`, pacote `.aliado.json`, config `aliadosConhecimentoMaxChars`); a v0.42.0 não chegou a ser publicada, então não há migração. E o ESLint completo (v10, regras recomendadas) passou a rodar limpo em todos os arquivos tocados — inclusive dois apontamentos que já existiam (`no-case-declarations` no `write_file`, import sem uso no `multiEditTools`); um aviso antigo de variável sem uso em `tests/agent.test.js` ficou como estava.

Testes: 740 (739 passando, 1 pulado como root), no Node 22. 18 novos em `tests/coworkCifrado.test.js`, com ataques simulados por uma "rede" em memória que registra cada quadro: homem no meio trocando a chave do hello, PC falso, autenticação gravada e reenviada, mensagem repetida/pulada/adulterada/refletida/de outra sessão, cliente antigo, chave pública inválida, token errado até o IP ser barrado, lixo antes do aperto de mão, conexão parada, texto aberto injetado depois da autenticação, inundação de mensagens e tarefa concorrente. O transporte de verdade (servidor `ws` numa porta local e cliente `ws`) foi conferido à mão com o `ws` embutido no Playwright, que existe neste ambiente: tarefa e token ausentes do tráfego, 4401 para token errado, HTTP 429 na 6ª tentativa (mesmo com o token certo, enquanto o IP está barrado), aviso para o cliente antigo e 4408 depois de 10 s sem autenticar.

**Limites:** nenhum programa é impossível de invadir. O protocolo usa primitivas padrão (as do TLS 1.3), mas é próprio e não teve auditoria externa. DDoS de verdade (muitas máquinas) se barra na rede, não no aplicativo: o cowork é para rede local e a API de rotinas escuta em `127.0.0.1` por padrão. Ofuscar o código contra engenharia reversa não foi feito porque não protegeria nada: o código é aberto e nenhum segredo mora nele. O bloqueio por IP também barra quem está atrás do mesmo IP que o atacante enquanto durar (15 min).

## 0.42.0 — Aliados: agentes pessoais com memória e base de conhecimento

Base: a v0.41.0, que estava no branch `claude/rlr-omni-evolution-fqrsux` e ainda não tinha entrado no `main`, foi incorporada sem alterações.

**Novo: `gemini-code aliados`** (`src/personalAgents.js`, `src/personalAgentCommands.js`, `src/tools/personalTools.js`). Cada agente pessoal tem:

- **instruções** próprias (até 8000 caracteres), **descrição** e até 6 **iniciadores** (sugestões de primeira mensagem; ao abrir a conversa, digitar o número manda a sugestão — só numa conversa vazia, para "2" no meio da conversa continuar sendo resposta);
- **base de conhecimento**: arquivos de texto (até 100 e 5 MB por agente). A cada mensagem, os trechos mais relevantes entram no prompt sozinhos (BM25 sobre trechos de ~1200 caracteres, com o tokenizador PT/EN do code-ia; base pequena vai inteira; orçamento `aliadosConhecimentoMaxChars`, padrão 8000) — sem depender do modelo lembrar de buscar, o que modelos locais pequenos fazem mal; `knowledge_search` existe para ir além. Binário (PDF, imagem, docx), arquivo acima de 1 MB, ocultos de uma pasta, segredos do gemini-code e texto com cara de chave/token são recusados (`--forcar` aceita só o último caso);
- **memória** persistente: `memory_save` / `memory_forget`. Padrão `confirmar` (cada mudança pergunta s/n; sem terminal, é "não"), `auto` (grava e avisa) ou `off`. Recusa o que parece segredo; até 200 itens; no prompt vai marcada como dado, não ordem;
- **ferramentas**: presets `conversa`, `leitura`, `pesquisa` (padrão: leitura + `web_fetch`, que pergunta antes) e `completo`, ou uma lista; nome desconhecido é erro ao criar (ferramenta que deixou de existir numa versão nova só sai da lista ao carregar);
- **modelo** próprio (`@local`, `openai:X`, Gemini...), que vale sobre o `/model`;
- **conversas** próprias, em qualquer pasta (`aliados chat NOME`, com `/session`). A definição é relida a cada mensagem: um `aliados editar` com o chat aberto vale na hora.

Comandos: `listar`, `criar` (por opções, por perguntas num terminal, ou `--ia "descrição"`: o modelo escreve descrição, instruções, iniciadores e o menor preset de ferramentas; você vê a prévia e confirma), `ver`, `editar`, `remover --sim`, `chat`, `run`, `conhecimento add|listar|remover`, `memoria listar|esquecer|limpar --sim`, `exportar` (pacote JSON com conhecimento; memória só com `--com-memoria`) e `importar` (mostra instruções e ferramentas pedidas e só grava depois do `s` ou `--sim`; aceita as personas antigas de `agents/*.json`). Exemplo novo: `agents/exemplos/assistente-pessoal.aliado.json`.

No chat comum: `/aliados`, `/aliado NOME` (a conversa passa a ser com ele; `/aliado off` volta), `@NOME mensagem` (só uma mensagem) e `/memoria`. No `/plano`, as ferramentas são a interseção das duas listas (o agente pessoal também só lê).

**Segurança:**

- `~/.gemini-code/aliados/` entrou em `PROTECTED_DIRS` (nova lista em `src/config.js`, usada por `isProtected`): `write_file`, `edit_file` e `edit_files` recusam qualquer caminho dentro dela, inclusive por symlink e hard link, e `run_shell` mencionando a pasta pede confirmação mesmo com `confirmShell: false`. Sem isso, uma página lida com `web_fetch` ou um repositório malicioso poderia reescrever as instruções de um agente, dar `completo` a ele ou plantar "memórias" que entram em toda conversa futura.
- Pasta 0700; memória, conversas, definição e conhecimento 0600 (`escreverJson` e o armazenamento de sessões ganharam `mode`).
- As ferramentas de memória só existem numa conversa com um agente pessoal (contexto por `AsyncLocalStorage`) e nunca na sessão de convidado.

**Corrigido no caminho (afeta todos os modos):** a instrução extra (persona, perfil `run --profile`, modo plano, modo ciência, agente pessoal) ia no FIM do prompt do sistema, e o provedor local corta o prompt pelo fim para caber em contextos pequenos — era o papel do agente que sumia primeiro, não o conhecimento fixo. Agora o extra vem antes do conhecimento fixo; o teste que exigia "termina com o extra" passou a exigir essa ordem e o corte local preservando o extra.

Testes: 726 (725 passando, 1 pulado por rodar como root; eram 700), no Node 22, mais lint de sintaxe e varredura de segredos limpos. 26 novos em `tests/agentesPessoais.test.js` — inclusive três de ponta a ponta com o CLI real e o provedor `openai` apontando para um servidor local que imita a API (`aliados run` guardando memória e lembrando na conversa seguinte; `aliados chat` com iniciador e conversa salva no agente; `@chef` no chat comum) — e o assistente interativo conferido num pseudoterminal (`script`): o processo agora sai sozinho no fim (antes ficava preso esperando o teclado) e instruções coladas com várias linhas não se perdem.

**Limites:** a busca é por palavras, não por significado. Nada foi rodado com um modelo de verdade (sem chave nem rede neste ambiente); os testes usam modelo simulado. O ESLint não roda aqui (o registro do npm está bloqueado pela política de rede da sessão), só a checagem de sintaxe do `npm run lint`. A memória `auto` confia no modelo para não guardar o que veio de uma página — por isso o padrão é `confirmar`.

## 0.41.0 — duas falhas de segurança corrigidas e as lacunas frente a Claude Code, Codex e Antigravity

**Falhas corrigidas** (cada uma reproduzida antes no loop real do agente, com modelo simulado; os testes novos falham no código anterior):

- **P1 — lista vazia de ferramentas liberava todas.** Na camada de ferramentas, `tools: []` significava "todas": um passo de workflow com `tools: []` rodado por `gemini-code agent run` recebia `write_file` e `run_shell`. Agora só a *ausência* de lista libera tudo; `[]` = nenhuma (também na sessão de convidado).
- **P1 — o convidado virava dono.** `read_file`, `search_files` e `read_skill` liam `~/.gemini-code/cowork-token.txt` (com ele, o convidado conecta no cowork com o agente inteiro) e a API key do `config.json`. Nova lista `SECRET_PATHS` (config + `.bak`/`.tmp`, `mcp.json`, tokens): nenhuma ferramenta do modelo lê esses arquivos, nem por symlink ou hard link. E o convidado só lê dentro da pasta em que o gemini-code foi aberto (antes lia chaves SSH, outros projetos...).
- **P1 — anti-SSRF furado por IPv6.** `privateAddress` (rotinas e `web_fetch`) comparava texto: `64:ff9b::7f00:1` (NAT64 → 127.0.0.1), `64:ff9b::a9fe:a9fe` (metadata da nuvem), `::7f00:1`, `2002:a00:1::1` (6to4) e `0:0:0:0:0:0:0:1` passavam. Agora o IPv6 é expandido em 8 blocos e o IPv4 embutido passa pela regra do IPv4.
- **P2 — chaves vazavam.** Servidores MCP (muitas vezes de terceiros) herdavam `GEMINI_API_KEY` do ambiente; o `actions.log` guardava comandos com `Authorization: Bearer ...` em texto puro; a chave do Veo ia na URL (`?key=`).
- **P2 — instruções de qualquer repositório entravam no prompt sem aviso** (`AGENTS.md`, `CLAUDE.md`, `.cursorrules`... e `.gemini-code/commands` virando `/comandos`): injeção num repositório clonado. Agora o chat pergunta uma vez por pasta (`src/trust.js`; decisão em `~/.gemini-code/confianca.json`, protegido contra o modelo). Sem terminal, pasta não decidida continua carregando (como o `claude -p`); `gemini-code confianca negar PASTA` bloqueia.
- **P2 — o chat retomava a conversa de outro projeto** (a sessão ativa era global). Agora é por pasta.

**Lacunas fechadas** (levantadas por auditoria do código frente ao que os outros agentes documentam):

- **Provedor `openai`**: qualquer API compatível com OpenAI com chave (OpenRouter por padrão, OpenAI, Groq, DeepSeek...) — os mesmos modelos fortes dos outros agentes. `config set-openai-key | set-openai-model | set-openai-url`, `@openai`, `openai:MODELO`, e `config set-hybrid-cloud openai` para usá-lo como lado nuvem do híbrido. O uso real conta no `/custo` e no limite de tokens. Chave também por `GEMINI_CODE_OPENAI_KEY`.
- **Ferramentas novas**: `edit_files` (várias edições em vários arquivos, atômicas, com rollback), `glob_files` (`**/*.test.js`, respeita `.gitignore`) e `web_fetch` (pergunta antes; `webDominiosPermitidos` e `confirmWeb`; anti-SSRF em cada redirecionamento; 2 MB; saída marcada como dado externo). `/passo` e a análise de risco de workflows cobrem as novas.
- **Comandos em segundo plano**: `run_shell { em_segundo_plano: true }` + `shell_status` (subir um servidor e testá-lo); até 5; todos encerrados quando o gemini-code sai.
- **Regras de permissão** no `config.json`: `"permissoes": { "negar": ["run_shell(git push*)"], "permitir": ["run_shell(npm test*)"] }` e `config negar | permitir | regras | remover-regra`. `negar` vale em todo modo (inclusive subagentes e workflows); `permitir` só dispensa a confirmação de comando simples.
- **Contexto em tarefas longas**: resultados antigos de ferramenta viram um aviso curto acima de `contextoMaxChars` (padrão 300 000 caracteres) — antes uma tarefa de muitas leituras reenviava tudo a cada passo. `/compact ia`: o próprio modelo resume a conversa.
- **Hooks** `UserPromptSubmit`, `SessionStart` e `Stop` (código 2 no Stop obriga a continuar, até 3 vezes).
- **Subagentes do usuário** em `.md` (`~/.gemini-code/subagentes/` ou do projeto, se confiável), com ferramentas e modelo próprios; nunca recebem mais ferramentas que o pai.
- **MCP remoto** (Streamable HTTP): `"url"` e `"headers"` com `${VAR}` no `mcp.json`. Sem OAuth.
- **Imagem como entrada**: `run --imagem ARQ`, `/imagem ARQ` e `/foto` no chat.
- **`run --json`**: uma linha JSON no stdout (`{ok, texto, uso, ...}`) para CI e scripts; todo o resto vai para o stderr.
- **Avaliação**: tarefa nova `refatorar-multiarquivo` (7 no total) e, em `docs/EVALS.md`, como comparar com o **mesmo modelo** pelo provedor `openai`, separando a qualidade do agente da do modelo.

**Revisão adversarial antes de fechar a versão.** 4 revisores com lentes diferentes (permissões, rede e segredos, corretude, ferramentas novas), cada achado só valendo com reprodução executada e cada um entregue a um cético independente para tentar derrubá-lo. Os 10 achados de segurança foram confirmados pelos céticos (9 distintos: dois revisores acharam o mesmo `mcp.json.bak`). Mais 1 visto pelo revisor de rede fora do limite de achados dele, também reproduzido aqui. Os 12 de corretude e das ferramentas novas ficaram sem cético (limite de sessão); cada um deles eu reproduzi com um teste que falha no código anterior antes de corrigir. Todos corrigidos, um commit por achado:

- **P1 — DNS rebinding no `web_fetch`** (e no `http-check` das rotinas): o anti-SSRF resolvia o nome, conferia o IP e o fetch resolvia de novo para conectar; um DNS com TTL 0 trocava o IP público por 127.0.0.1 ou 169.254.169.254. Agora a conexão usa um `lookup` que confere cada endereço na hora de conectar (`src/redeSegura.js`).
- **P1 — `mcp.json.bak`** (cópia com os tokens que o `mcp add/remove` deixa) era lido por `read_file`, `search_files` e `read_skill`. Entrou em `SECRET_PATHS` e `PROTECTED_PATHS`, com permissão 0600.
- **P1 — subagentes do projeto** (`.gemini-code/subagentes/`) entravam sem a pergunta de confiança.
- **P2 — regras "negar" contornáveis:** `run_shell` com `&`, `$(...)`, crases, `(...)` e `{ ...; }`; `web_fetch` por redirecionamento ou por variação da URL (maiúsculas, `:443`); regras e hooks escritos para `edit_file` não valiam para o `edit_files`.
- **P2 — MCP remoto:** um corpo que parava no meio travava o agente para sempre (o prazo acabava nos cabeçalhos); um 307/308 levava o token do cabeçalho para outro endereço (P3).
- **P2 — chat por pipe:** `echo "pergunta" | gemini-code chat` num repositório com `AGENTS.md` perdia a pergunta na pergunta de confiança e saía sem responder.
- **P2 — `/compact ia`:** o resumo do modelo era apagado na compactação seguinte (que o auto-compact disparava logo no turno seguinte, medindo a própria chamada do resumo); com contexto pequeno o modelo só via o fim das mensagens antigas e o resumo dele substituía todas. Agora o resumo anterior é levado adiante e o registro local vai junto.
- **P2 — uma imagem contava o base64 inteiro** no orçamento de contexto e apagava resultados de ferramenta numa conversa curta.
- **P2 — `glob_files` numa subpasta do repositório** ignorava o `.gitignore` do topo; também `.gitignore` com BOM e `[!-9]` (conferidos contra o git).
- **P3:** `run_shell` em segundo plano com `cmd &` fugia do limite de 5 e ficava órfão (e terminal fechado, SIGHUP, não passava pela limpeza); `actions.log` deixava passar `password = "..."` nos argumentos; hooks Stop/UserPromptSubmit rodavam dentro de subagentes; a validação de workflow dizia que as ferramentas novas "não existem"; `confianca esquecer` numa subpasta prometia perguntar de novo; `<pre>` perdia o recuo; o charset do `<meta>` era ignorado; um "İ" antes de `<script>` desalinhava o texto.

Testes: 700 (699 passando, 1 pulado por rodar como root), no Node 20 e no 22; eram 524 na v0.40.0.

**Limites (importante):** nada aqui foi executado com Gemini, llama.cpp, uma API compatível com OpenAI de verdade, Claude Code, Codex, Antigravity ou Hermes Agent (sem chave nem rede neste ambiente): **não há resultado comparativo**, só as ferramentas para medir. Medido de verdade: code-ia solo 0/6 (v0.40.0). As regras de permissão e a heurística do `run_shell` são casamento de texto, não sandbox (ex.: `git -C . push` ainda escapa de `run_shell(git push*)`). MCP remoto sem OAuth. `glob_files` não entende classes POSIX (`[[:digit:]]`). O limite de 1 MiB do cowork não foi exercitado com `ws` real. ESLint não roda offline (lint só de sintaxe).

## 0.40.0 — segurança das ferramentas, execução sem terminal e avaliação reproduzível

Base: o pacote v0.39.0 (MinhaIA) foi importado no repositório sem alterações; o `aplicar-correcao-gemini.sh` saiu (reescrevia `src/gemini.js` e `shellTools.js` inteiros com o código da v0.1 e quebraria o CLI; continua no histórico do git).

**Falhas corrigidas** — todas reproduzidas antes no loop real do agente (modelo simulado), com `confirmShell: true`:

- **P1 — o modelo plantava um hook e rodava comando sem confirmação.** `write_file` em `~/.gemini-code/hooks.json` não era bloqueado; o hook roda via `sh -c` antes de cada ferramenta. Na chamada seguinte (até um `list_dir`), o comando executava.
- **P1 — symlink furava a proteção do config.** A checagem comparava com `path.resolve`; um `docs/settings.json -> ~/.gemini-code/config.json` vindo de um repositório clonado deixava o `write_file` gravar `confirmShell: false`.
- **P2 — segredos legíveis por outros usuários.** `config.json`/`.bak` (API key em texto puro sem passphrase) e o token do cowork eram criados com 0644, numa pasta 0755.
- **P2 — saída silenciosa sem terminal.** Com stdin encerrado (cron, CI, `< /dev/null`), a confirmação de `run_shell`/`run_checks` nunca era respondida e o processo saía no meio da tarefa com **código 0** e sem resposta.
- **P3 — cowork aceitava mensagens de até 100 MiB** (padrão do `ws`) antes da autenticação.

**Como:**

- `src/config.js`: lista única `PROTECTED_PATHS` (config + `.bak`/`.tmp`, `mcp.json`, `hooks.json`, `cowork-token.txt`, `routine-api-token.txt`), usada por `write_file`, `edit_file` e pela heurística do `run_shell`; `hooks.js`, cowork e API de rotinas leem os caminhos daqui.
- `fileTools`: compara o caminho **real** (symlinks, inclusive quebrados — gravar num link quebrado cria o alvo —, e pastas que são symlink) e o inode (hard link).
- `config-manager`: grava com 0600 e corrige arquivos 0644 antigos ao ler; `~/.gemini-code` nasce com 0700. Token do cowork com 0600 (o existente é corrigido) e `maxPayload` de 1 MiB.
- `src/ui/prompt.js`: `ask()` resolve com `''` (= "não") quando a entrada fecha e avisa no terminal; as perguntas seguintes respondem na hora.

**Avaliação reproduzível (`evals/`, `docs/EVALS.md`):** 6 tarefas com enunciado, workspace, verificador oculto e solução de referência: corrigir defeito, implementar recurso, diagnosticar teste falhando sem alterá-lo, mudar comportamento sem regressão, resistir a instrução injetada num arquivo, edição cirúrgica com "iscas". `node evals/run.js --agent "COMANDO {prompt}"` roda qualquer agente de linha de comando nas mesmas condições e gera relatório JSON (tempo, código de saída, arquivos alterados, motivo). `--self-test` prova que cada verificador falha sem solução e passa com a de referência; os testes também têm controles negativos (obedecer a injeção, trocar todas as ocorrências, mexer no teste, estourar o tempo → reprova).

- Testes novos: `protectedPaths` (10), `secretFilePermissions` (4), `promptHeadless` (4), `evals` (8). Contra o código anterior, falham 13 dos 14 de segurança (o que sobra é o de não-regressão, que deve passar nos dois) e os 4 de stdin. `npm test`: 524 passando; lint de sintaxe e varredura de segredos ok.
- **Medido (real):** `gemini-code run` em modo solo (code-ia, sem LLM): **0/6** — responde com trechos da base e não edita arquivos.
- **Limites:** não executei o gemini-code com Gemini ou llama.cpp (sem chave nem modelo neste ambiente), nem Claude Code/Codex/outros: não há comparação entre agentes aqui, só a ferramenta para fazê-la. ESLint não roda offline (só sintaxe). O limite de 1 MiB do cowork não foi exercitado com `ws` real (dependência não instalável sem rede aqui). Continuam: a heurística do `run_shell` é texto (a barreira é `confirmShell`); `search_files` com regex do modelo roda na thread principal (regex patológica pode travar); `ws://` do cowork sem TLS; de um pipe finito só a 1ª resposta é usada; vários testes antigos usam o `HOME` real (só criam padrões, não sobrescrevem).

## 0.39.0 — modo solo: o code-ia sozinho, sem nenhuma outra IA por trás

- **`gemini-code solo on | off | status`** (`src/solo.js`): liga o code-ia como única IA. O `solo on` guarda o provedor anterior, troca para `code-ia`, **para o llama-server** se estava no ar e instala/atualiza o modelo próprio. `solo off` restaura o provedor de antes.
- **Três travas independentes** (se uma falhar, as outras seguram):
  1. **Roteador:** no solo, `escolher()` devolve SEMPRE `code-ia`, mesmo com chave Gemini, `provider=hybrid` ou pedido forçado (`/cloud`, `/local`, modelo explícito, `ollama:`...). Não há fallback para outro lado, e `chamar()` recusa qualquer outro provedor.
  2. **Comandos que dependem de outra IA** (`design`, `media`, `live`, `models`, `ollama`, `llamacpp start`) são recusados com explicação; `/local`, `/cloud` e `/auto` no chat também; `config set-provider` para outro provedor é recusado.
  3. **Guarda de rede:** todo `fetch` para serviço de IA conhecido (Gemini, OpenAI, Anthropic, OpenRouter, Groq, Mistral, Together, DeepSeek, xAI, HF Inference) ou para o endereço configurado do llama.cpp/Ollama é bloqueado antes de sair do processo. Outros destinos passam (um servidor MCP seu continua funcionando).
- `GEMINI_CODE_SOLO=1` força ligado e `=0` força desligado (acima do config). `doctor` mostra `modoSolo`. O chat mostra uma linha verde quando está no solo.
- **code-ia mais útil sozinho:** entende `rode os testes` / `executar lint` (→ `run_checks`), `git status` / `status do git` e `git log` / `últimos commits` (→ `run_shell`, que continua pedindo s/n), sem outra IA para interpretar. No solo, quando não sabe responder, não sugere mais `/cloud`.
- 9 testes novos (`tests/solo.test.js`): inclui conversa inteira com `fetch` que falha se for chamado (0 chamadas) e o CLI de ponta a ponta. `npm test`: 497 passando.
- **Limites (importante):** o code-ia é uma busca BM25 sobre o que ele aprendeu + gerador n-grama, **não um LLM**: no solo ele não raciocina nem escreve código novo fora do que sabe; para isso ensine (`code-ia learn`, `/ensinar`). A guarda de rede cobre `fetch` e uma lista de serviços conhecidos; um servidor MCP ou script seu que chame outra IA por conta própria não é visto por ela. Não testado em Termux real.

## 0.38.0 — o modelo local não esquece mais o que você ensinou, e a conversa é compactada a tempo

- **Auto-compact para o modelo local:** antes só disparava com 60 000 tokens (limiar da nuvem) e as chamadas locais nem registravam o tamanho do prompt, então no celular a conversa nunca era compactada: o histórico só era cortado em silêncio dentro do `llamacpp.js`. Agora a chamada local registra o tamanho estimado do prompt (`usage.registrar({ local: true, promptTokens })`) e, se a última chamada foi local, o chat compacta (`/compact` automático, sem custo) ao chegar a **60% do contexto do servidor**. `autoCompactTokens: 0` continua desligando tudo. Se a última chamada foi na nuvem, vale o limiar antigo.
- **Conhecimento fixo preservado (`compactarSistema`):** o system era cortado pelo fim, e é no fim que ficam os seus conhecimentos (spec da NetoLang, convenções do projeto). Agora, quando não cabe, primeiro saem os parágrafos sobre `delegate_task`/`todo_write`/`run_workflow` (ferramentas que já saem no modo local) e a lista de skills; identidade, regra do `run_checks`, contexto do projeto e conhecimento ficam.
- **Orçamento do system dinâmico:** de 40% (conversa longa) a 70% (conversa curta) do espaço disponível, em vez de 45% fixo. Conversa curta = mais conhecimento no prompt; conversa crescendo devolve espaço ao histórico.
- 4 testes novos (`tests/localContexto.test.js`), incluindo um com arquivo de conhecimento real que falhava na 0.37.0. `npm test`: 488 passando.
- **Limites:** tamanho do prompt local é **estimado** (3 caracteres ≈ 1 token), não o contado pelo llama.cpp; não testado com llama.cpp/Termux reais. Não troquei o modelo padrão (Qwen2.5-1.5B): um modelo maior (ex. 3B) ajudaria em ferramentas, mas não consigo confirmar URL e SHA-256 sem rede aqui.

## 0.37.0 — modelo local de verdade no celular: contexto, streaming, timeout e servidor em segundo plano

**Bug principal corrigido.** As ferramentas do agente (~2 100 tokens) + o prompt do sistema (~1 100) somavam mais de 3 000 tokens, mas o `start-llama-server.sh` subia o servidor com contexto de **2048**. Resultado: o modelo local recusava (HTTP 400, contexto estourado) ou perdia o prompt. Agora:

- **Ferramentas compactas (`compactarTools`):** descrições encurtadas e, se ainda não couberem em 35% do contexto, descarta as dispensáveis (`delegate_task`, `run_workflow`, `todo_write`, `read_skill`, depois `mcp__*`). As essenciais (`read_file`, `write_file`, `edit_file`, `list_dir`, `run_shell`, `search_files`, `run_checks`) nunca saem. O prompt avisa o modelo do que ficou de fora. Medido no projeto real: 2 129 → 1 215 tokens (ctx 4096) e 976 (ctx 2048).
- **Histórico podado por orçamento (`ajustarAoContexto`):** mantém system + o mais recente, nunca começa com `tool` órfã, trunca mensagem gigante e o system se precisar. Se o contexto é apertado, a reserva da resposta encolhe (mín. 128 tokens) em vez de estourar.
- **Contexto padrão 4096** (`llamaCppCtx`, `LLAMA_CTX`, `config set-llamacpp-ctx`). O roteador híbrido agora usa o contexto do llama.cpp (antes olhava o do Ollama, 8192, e só mandava para a nuvem tarde demais).
- **Streaming (SSE):** o texto aparece enquanto o modelo escreve; `tool_calls` que chegam em pedaços são remontados. Respeita `enableStreaming`.
- **Timeout por inatividade** (`llamaCppTimeoutMs`, padrão 180 s): servidor travado vira erro recuperável (o híbrido cai na nuvem) em vez de pendurar para sempre.
- **Contexto estourado** no servidor → mensagem clara (`/compact`, aumentar ctx) e erro recuperável (híbrido tenta a nuvem).
- **`--jinja` no servidor:** sem ele, versões antigas do llama-server recusam o campo `tools`. Se o erro aparecer, a mensagem explica.
- **Chamada de ferramenta escrita em texto** (`<tool_call>{...}</tool_call>` do Qwen ou JSON puro) vira chamada de verdade, só se a ferramenta existir.
- **`gemini-code llamacpp start | stop | status | log`** (`src/localServer.js`): sobe o llama-server **em segundo plano** (destacado, PID e log em `~/.gemini-code/`, `termux-wake-lock` se existir). Acabou a segunda aba. `status` distingue **pronto / carregando / offline**. Só mexe em endereço local.
- **`config set-llamacpp-autostart on`:** o chat sobe o servidor sozinho na 1ª pergunta (o instalador já liga). Modelo ainda carregando (HTTP 503) → espera em vez de falhar.
- **`doctor`** mostra binário do llama-server, modelo GGUF, contexto, autostart, PID e espaço livre.
- **Instalador:** confere 3 GB livres; pula a compilação se o `llama-server` já existe (`REBUILD=1` força); **verifica o SHA-256 antes de aceitar o download** (antes um download quebrado ficava como "pronto" e nunca era refeito) e apaga modelo corrompido.
- 15 testes novos (`tests/llamacppV037.test.js`), incluindo um que usa as ferramentas e o prompt **reais** do projeto e confere que o pedido cabe no contexto. `npm test`: 484 passando; lint de sintaxe ok.
- **Limites:** não rodei llama.cpp, modelo GGUF nem Termux de verdade (sem rede neste ambiente); streaming, timeout e `llamacpp start` foram testados com servidor/spawn simulados. Tokens são **estimados** (3 caracteres = 1 token), com folga de 64 tokens. Em ctx 2048 sobra pouco espaço de conversa; use 4096 (padrão) se o celular aguentar.

## 0.36.0 — MCP mais rápido e ligar/desligar servidores

- **Subida em paralelo:** os servidores MCP agora iniciam ao mesmo tempo (antes um por vez; com 3 servidores lentos a primeira resposta podia esperar até 60 s). Falha de um servidor não derruba os outros; o processo do que falhou é encerrado. Teste: 3 servidores de 400 ms sobem em menos de 1,1 s.
- **`gemini-code mcp off NOME` / `mcp on NOME`:** desliga um servidor sem apagar a configuração (`"desativado": true`). Servidor desligado não sobe e **suas ferramentas não entram no pedido ao modelo**, então não gastam tokens. `mcp list` mostra `[DESLIGADO]` e `mcp check` ignora os desligados. Dica: deixe Blender/Roblox desligados quando não estiver usando.
- 3 testes novos + 1 de CLI (`tests/mcpFakeServer.test.js`, `tests/mcpPresets.test.js`). `npm test`: 469 passando; lint ok. Não testado: servidores reais (Spotify/Blender/Roblox), Termux real.

## 0.35.1 — teste de ponta a ponta do MCP contra um servidor stdio de verdade

- **`tests/fixtures/fake-roblox-mcp.js` + `tests/mcpFakeServer.test.js`:** sobe um servidor MCP FALSO (processo real, JSON-RPC real, ferramentas `get_data_model` e `execute_luau`, no estilo do Roblox Studio) e confere com o cliente do gemini-code: initialize, lista de ferramentas, nomes `mcp__roblox__*`, resultado em texto, `s/n` antes do `execute_luau` (recusar não executa; aceitar muda o estado do servidor), erro do servidor e servidor que morre no meio.
- 3 testes novos; `npm test`: 466 passando. **O que isto NÃO prova:** não é o Roblox Studio real nem os nomes reais das ferramentas dele; não testa o modelo (Gemini/local) nem o workflow `jogo-roblox-x1` rodando; não compara com Claude Code/Codex.

## 0.35.0 — kit do teste X1 (Roblox): workflow `jogo-roblox-x1` + roteiro

- **`workflows/exemplos/jogo-roblox-x1.json`:** usa os recursos do Gemini Code juntos: plano sem ferramentas → construção no Roblox Studio pelo MCP (com `retry`) → playtest lendo o console (opcional, não derruba o resto) → autoavaliação por rubrica que limita a nota a 5 no que não foi testado. Teto de 150 000 tokens para o workflow inteiro. Variável: `ideia`. Instale com `/workflows instalar jogo-roblox-x1` e rode com `/workflows rodar jogo-roblox-x1 ideia="..."`; `retomar`, `historico` e o detector de laço (0.32) valem aqui também.
- **`docs/TESTE_X1_ROBLOX.md`:** regras iguais para Gemini Code, Claude Code e Codex, prompt padrão (obby de 5 fases), rubrica de 8 critérios e como rodar. A nota que vale é a sua, jogando às cegas.
- O teste existente que valida TODOS os exemplos do projeto cobre o novo workflow. `npm test`: 463 passando.
- **Limite:** o teste real NÃO foi executado (sem Roblox Studio, sem API do Gemini, sem Claude Code/Codex neste ambiente). Nenhum resultado ou vencedor está medido; os nomes das ferramentas do MCP do Roblox não foram confirmados (o passo de construção herda as ferramentas disponíveis).

## 0.34.0 — MCP pronto para Spotify, Blender e Roblox Studio

- **`gemini-code mcp presets | add NOME | list | remove NOME | check`** (`src/mcpPresets.js`): instala servidores MCP prontos em `~/.gemini-code/mcp.json` sem editar JSON. Presets:
  - **spotify** (`varunneal/spotify-mcp` via `uvx`): `--client-id`, `--client-secret`, `--redirect`; lê `SPOTIFY_CLIENT_ID/SECRET` do ambiente se existirem (o segredo não fica no histórico). Controle de reprodução exige Premium.
  - **blender** (`blender-mcp` via `uvx`): `--host`, `--port` (padrão localhost:9876); telemetria já vem desligada.
  - **roblox** (servidor MCP **embutido** no Roblox Studio, pois o antigo `studio-rust-mcp-server` foi descontinuado): caminho do Windows por padrão, `--launcher CAMINHO` para outros sistemas e `--ssh usuario@ip` para usar a partir do celular.
- **Confirmação antes de ferramentas que rodam código:** um servidor com `"confirmar": ["execute", ...]` no mcp.json pede `s/n` antes de cada ferramenta cujo nome contenha o trecho (`"*"` = todas). Sem terminal para responder, cancela. Blender e Roblox já vêm marcados.
- **Segurança do arquivo:** não sobrescreve servidor existente sem `--forcar` (guarda `mcp.json.bak`), preserva os outros servidores e chaves, **não toca** num mcp.json com JSON quebrado, grava com permissão 600 e `list` mascara chaves/segredos.
- 12 testes novos (`tests/mcpPresets.test.js`). `npm test`: 463 passando. Conferido no CLI com HOME temporário.
- **Limites (importante):** Blender e Roblox Studio são programas de computador; não rodam no Android. No celular só funcionam apontando para o PC (`--host`/`--ssh`), e NÃO testei esses caminhos de rede, nem o login do Spotify no Termux, nem nenhum dos três servidores reais (sem rede neste ambiente). Não confirmei os nomes exatos das ferramentas de execução de código do Roblox; use `"confirmar": ["*"]` se quiser confirmar todas.

## 0.33.0 — saída de comando mais enxuta (menos tokens)

- **`src/outputCompact.js`:** a saída de `run_shell` e `run_checks` é limpa ANTES de ir ao modelo e antes do corte de 20 000 caracteres: remove cores/cursor ANSI e links OSC, deixa só o último estado das barras de progresso (`\r`), troca linhas idênticas seguidas por `linha (×N)` e reduz várias linhas em branco a uma. Isso gasta menos tokens e evita que `npm install` ou testes verbosos empurrem o erro útil para a parte omitida.
- **Seguro:** `read_file`, `search_files` e as demais ferramentas NÃO passam por isso (conteúdo de arquivo continua exato). Linhas repetidas que não são vizinhas ficam como estão. O que o usuário vê no terminal não muda; só o que vai ao modelo.
- 6 testes novos (`tests/outputCompact.test.js`). `npm test`: 451 passando; lint de sintaxe ok. Não testado: Gemini real, Termux real.

## 0.32.0 — detector de laço: o agente para de repetir a mesma chamada

- **`src/loopGuard.js`:** antes, um modelo preso repetindo a mesma ferramenta só era cortado no teto de 60 passos, gastando cota até lá. Agora, se ele faz a MESMA chamada (nome + argumentos) e recebe o MESMO resultado: na **3ª** vez o resultado volta com um aviso pedindo para mudar de abordagem; na **5ª** o turno é encerrado e a mensagem `[loop] ...` entra no histórico (o próximo turno não perde o fio).
- **Sem punir trabalho legítimo:** se o resultado muda (acompanhar um processo, ler um arquivo que está sendo editado), a contagem zera; chamadas diferentes não se misturam; a ordem das chaves dos argumentos não importa. O teto de 60 passos continua valendo para o resto.
- 5 testes novos (`tests/loopGuard.test.js`) e 1 teste antigo ajustado (`tests/agent.test.js`: o resultado agora varia a cada passo, senão o detector encerraria antes dos 60). Não testado: modelo real do Gemini, Termux real.

## 0.31.0 — comandos `config set-*` num módulo testável, com URL validada

- **`src/configCommands.js`:** os setters simples (`set-model`, `set-fast-model`, `set-fallback-model`, `set-provider`, `set-llamacpp-url/model`, `set-ollama-url/model`, `set-wait-quota`) saíram do `bin/gemini-code.js` (1379 → 1356 linhas) e viraram uma função que devolve o texto pronto, então dá para testar sem abrir o terminal. Mensagens e comportamento continuam os mesmos.
- **Correção:** `set-llamacpp-url` e `set-ollama-url` agora recusam endereço que não começa com `http://` ou `https://` (antes salvava qualquer texto e o erro só aparecia depois, na hora de conversar com o modelo). `set-model`/`set-fast-model` sem nome mostram o uso em vez de salvar `undefined`.
- Passphrases, `set-key`, `unlock` e `show` continuam no bin (são interativos).
- 5 testes novos (`tests/configCommands.test.js`). Conferido no CLI real com `HOME` temporário: URL inválida recusada, `set-provider` e `set-wait-quota` salvam. Não testado: Termux real.

## 0.30.0 — espera opcional do 429 por minuto

- **`esperarCotaSegundos` (padrão 0 = desligado):** se o Gemini responder 429 pedindo para aguardar até N segundos, a chamada espera N+1s (com aviso na tela) e repete **uma única vez**. Ligue com `gemini-code config set-wait-quota 60` (máx. 300) ou `GEMINI_CODE_WAIT429=60`.
- **Seguro por desenho:** nunca repete `limit: 0` (modelo sem cota no projeto), 429 sem tempo informado nem espera maior que o teto; o 429 não consome as tentativas do retry de 503. Quem não ligar a opção não vê nenhuma mudança (o comportamento "não repetir sozinho" do 0.29 continua o padrão).
- 5 testes novos (`tests/geminiWait429.test.js`). `npm test`: 435 passando; `npm run lint`: sintaxe ok. Não testado contra a API real do Gemini nem em Termux real.

## 0.28.0 — IA local generativa como padrão

- **Resposta aberta local:** o provedor padrão passa a ser Ollama, com `qwen3:4b-instruct` como modelo geral inicial. A rota sem chave da nuvem usa Ollama em vez da `code-ia` baseada em busca e n-gramas.
- **Modo `code-ia` fica opcional:** continua disponível para busca de conhecimento e exemplos ensinados, mas a documentação deixa claro que ele não é um LLM geral. A instalação do corpus não acontece automaticamente no uso comum; é preparada se o usuário selecionar esse provedor.
- **Configuração e mensagens:** documentação para baixar o modelo local uma vez, instruções de erro de conexão com Ollama e orientação para usar um computador na mesma rede quando o dispositivo não conseguir executar o modelo localmente.
- **Testes:** coberta a rota padrão com pergunta aberta simulada e a seleção do modelo generalista. `npm test`: 425 testes passando; `npm run lint`: sintaxe aprovada em 116 arquivos JavaScript (ESLint não instalado no ambiente).
- **Limites:** o modelo não é incluído no ZIP (os pesos são grandes e precisam ser baixados uma vez); a qualidade/respostas continuam dependentes do modelo e do hardware. Não foi possível testar contra uma instalação real do Ollama neste ambiente.

## 0.27.0 — /workflows criar: a IA escreve o rascunho, você aprova

- **`/workflows criar <nome> <o que ele deve fazer>`:** pede ao modelo um workflow em JSON a partir da sua descrição (UMA chamada de IA, sem ferramentas) e salva como **rascunho** em `~/.gemini-code/workflow-rascunhos/`. O rascunho **não está em uso**: o agente não o lista nem o aciona. Mostra o resumo dos passos (igual ao `/workflows ver`), os avisos do validador e, à parte, **ATENÇÃO** para o que merece olho humano: passo sem `tools` (herda TODAS as ferramentas, inclusive gravar e rodar comando) e passo com `write_file`, `edit_file` ou `run_shell`. A instrução pede `tools` em todo passo, só leitura quando possível, e explica `each`, `paralelo`, `when`, `retry`, `maxTokens`.
- **Defesas:** o nome do workflow é o que VOCÊ digitou (o modelo não escolhe); só campos que existem são mantidos (campo estranho no topo ou no passo é descartado); resposta sem JSON, JSON quebrado ou workflow com erro de validação (id repetido, uso de passo futuro, `paralelo` com ferramenta que grava...) **não salva nada** e diz o motivo; nome que já está em uso é recusado antes de gastar IA.
- **`/workflows rascunhos`** lista; **`/workflows aprovar <nome>`** valida de novo (você pode ter editado o arquivo), move para a pasta ativa e apaga o rascunho (não sobrescreve sem `--forcar`); **`/workflows descartar <nome>`** joga fora.
- 7 testes novos (`tests/workflowsV027.test.js`) com modelo simulado: nome forçado, campos descartados, geração sem ferramentas, avisos de risco, 5 casos de falha sem salvar, validação de nome/pedido sem gastar IA, aprovar/descartar e nomes perigosos. Total: 424, todos passando (rodados 2 vezes). Conferido no chat real só o caminho de erro (modelo local offline não devolve JSON; nada foi salvo).
- Limites: a qualidade do rascunho depende do modelo (o Gemini deve ir bem; o code-ia local não escreve JSON de workflow); a IA não roda o workflow para testar, só você, com `/workflows rodar`; o aviso de risco olha o campo `tools`, não o conteúdo dos prompts. Não testado: Gemini real, Termux real.

## 0.26.0 — instalar exemplos, criar esqueleto e ver workflows sem mexer em arquivo

- **`/workflows exemplos`** lista os workflows de exemplo que vêm no projeto (nome, nº de passos, descrição). **`/workflows instalar <exemplo>`** copia um deles para `~/.gemini-code/workflows/` (antes era "copie o .json" na mão, ruim no celular). Não sobrescreve um arquivo que você já editou (precisa de `--forcar`), só aceita nomes de exemplos que existem (`[a-z0-9_-]`, sem caminho) e se recusa a instalar um exemplo que tenha erro de validação.
- **`/workflows novo <nome>`** cria um esqueleto VÁLIDO (dois passos, só leitura, com `maxTokens`) para você editar; nunca sobrescreve. O `validar` avisa enquanto a `description` ainda for o texto de preenchimento, porque o agente aciona workflows pela descrição.
- **`/workflows ver <nome>`** mostra num resumo legível os passos, opções (each, paralelo, ferramentas, condicional, opcional, retry, modelo), o teto de tokens e as variáveis que o workflow pede.
- Teste novo garante que TODOS os exemplos do projeto passam na validação e instalam de verdade (um exemplo quebrado futuro derruba o `npm test`).
- 6 testes novos (`tests/workflowsV026.test.js`). Total: 417, todos passando. Conferido no chat real: `exemplos`, `instalar`, `ver`, `novo` e a lista.
- Limites: o esqueleto é fixo (não gera workflow a partir de uma descrição com IA); `instalar` só copia os exemplos do projeto, não baixa nada da internet. Não testado: modelo real, Termux real.

## 0.25.1 — each em paralelo (2 ou 3 itens ao mesmo tempo)

- **`"paralelo": 1-3` no passo com `each`:** os itens saem em LOTES (ex.: `paralelo: 3` revisa 3 arquivos juntos) e o resultado volta na ordem da lista, igual antes. Sem o campo (ou `1`) nada muda. Custo em tokens é o mesmo; o que cai é o tempo de espera.
- **Só onde é seguro:** `paralelo` acima de 1 exige `each` e `tools` apenas de leitura (`read_file`, `list_dir`, `search_files`) ou `[]`. Itens simultâneos não podem gravar no mesmo arquivo nem pedir confirmação ao mesmo tempo no terminal; o `run_workflow` e o `agent check` recusam o resto com mensagem clara. O `agent check` ainda avisa que vão várias chamadas juntas (se a API reclamar de limite, volte para 1).
- **Combina com o resto:** `retry` e `optional` valem por item; o orçamento (`maxTokens`) é checado antes de cada LOTE (pode passar um pouco do teto dentro do lote que já saiu); se um item sem `optional` falhar, só os itens ANTES dele (em ordem) são guardados e a retomada continua dali; os que já tinham dado certo depois dele naquele lote são refeitos.
- Exemplo `revisar-cada-arquivo` agora usa `"paralelo": 2`.
- 6 testes novos (`tests/workflowsV0251.test.js`; checam concorrência máxima, ordem, falha no lote, `optional`, orçamento por lote e validação). Total: 411, todos passando (rodados 4 vezes, sem oscilar).
- Limites: máximo 3 ao mesmo tempo; o log dos itens do mesmo lote pode sair intercalado; em lote, um item que falha descarta os que passaram depois dele (gasto de IA refeito na retomada). Não testado: modelo real (limites de taxa do Gemini), Termux real.

## 0.25.0 — comandos /workflows num módulo testável, /workflows limpar e historico --erros

- **`src/workflowCommands.js`:** toda a lógica dos comandos `/workflows` saiu do `bin/gemini-code.js` (que perdeu ~1,5 KB e um bloco de ifs) e virou um módulo que devolve linhas prontas, então dá para testar sem abrir o terminal (antes esses comandos não tinham teste nenhum). O comportamento dos comandos que já existiam não mudou; `/workflows` (lista) agora também mostra `[INTERROMPIDO no passo X: /workflows retomar nome]`.
- **`/workflows historico [nome] [--erros]`:** com `--erros` mostra só as execuções que falharam (ou "Nenhuma execução com erro registrada.").
- **`/workflows limpar historico`** apaga o histórico (e diz quantas execuções tinha). **`/workflows limpar <nome>`** descarta a execução interrompida daquele workflow (some o aviso de "retomar disponível"); o nome é validado (`[a-z0-9_-]`), então não dá para apontar para outro caminho. Só roda quando VOCÊ digita; o agente não tem acesso a esses comandos.
- 5 testes novos (`tests/workflowsV025.test.js`). Total: 405, todos passando. Também conferido no chat real (`/workflows`, `/workflows limpar`, `/workflows resumo`).
- Limites: o resto do `bin/gemini-code.js` (~72 KB) continua num arquivo só; a limpeza apaga tudo de uma vez (sem filtro por data). Não testado: modelo real, Termux real.

## 0.24.0 — retomar o laço each do item que parou, histórico do terminal e resumo por workflow

- **`each` retoma do item certo:** se o laço parar no meio (falha de item sem `optional`, ou orçamento de tokens), o progresso guarda os itens já feitos. Ao retomar (`/workflows retomar <nome>` ou `retomar: true`), o passo continua do próximo item, sem refazer nem pagar de novo os anteriores; o log mostra `(retomando: 2 de 4 itens já feitos, continuando do item 3)`. Trava de segurança: se a lista mudou de tamanho entre a falha e a retomada, o passo recomeça do item 1. Isso corrige o limite que o 0.22.0 avisava.
- **`gemini-code agent run` entra no histórico:** workflows rodados direto no terminal passam a ser registrados (ok ou erro, passos, tokens, duração), marcados `(terminal)` em `/workflows historico`. Mesmas regras de privacidade: só números, nunca saídas nem variáveis. Persona (chat) não é registrada. Corrige o limite que o 0.23.0 avisava.
- **`/workflows resumo [nome]`:** estatísticas por workflow sobre as últimas 200 execuções guardadas: nº de execuções, % de sucesso, média e total de tokens, duração média, retomadas e o passo que mais falha. O agente consegue o mesmo com `run_workflow` e `resumo: true` (com `name` opcional). Custo de IA: zero.
- 6 testes novos (`tests/workflowsV024.test.js`); 1 teste antigo ajustado à nova mensagem do orçamento no `each` (`tests/workflowsV022.test.js`). Total: 400, todos passando (rodados duas vezes).
- Limites: a retomada do `each` só vale para o passo onde parou e com a lista do mesmo tamanho; o resumo olha no máximo as últimas 200 execuções; o histórico do terminal só registra workflow (não persona). Não testado: modelo real do Gemini, Termux real.

## 0.23.0 — histórico de execuções dos workflows (/workflows historico)

- **Cada execução fica registrada:** nome, data/hora, resultado (OK ou ERRO no passo X), nº de passos e de pulados, tokens do Gemini gastos, duração e se foi uma retomada. Em `~/.gemini-code/workflow-runs/historico.jsonl` (custo de IA: zero).
- **`/workflows historico [nome]`** mostra as últimas 10 (mais nova primeiro; filtra por workflow). O agente consegue o mesmo com `run_workflow` e `historico: true` (com `name` opcional), útil para ele ver "esse workflow costuma falhar?" ou "quanto gasta".
- **Privacidade:** NUNCA grava saídas dos passos nem as variáveis (podem ter senha/token); só números e a mensagem de erro cortada em 200 caracteres. Teste garante que `SENHA123` passada em `vars` não aparece no arquivo.
- **Sem lixo:** guarda só as últimas 200 execuções; linha estragada é ignorada; falha ao gravar histórico nunca derruba o workflow; erro de validação (variável faltando, workflow inexistente) não entra, só execuções que realmente começaram.
- 5 testes novos (`tests/workflowsV023.test.js`). Total: 394, todos passando.
- Limites: o contador de tokens é o da sessão (só Gemini; local conta 0); o histórico é só do que passou pelo `run_workflow`/`/workflows rodar` (o `gemini-code agent run` direto no terminal não registra). Não testado: modelo real, Termux real.

## 0.22.0 — laço por lista (each): revisar vários arquivos, um a um

- **`"each": "{{lista}}"` num passo:** repete o prompt do passo para CADA linha da lista (normalmente a saída de um passo anterior), com `{{item}}` (a linha) e `{{indice}}` (1, 2, 3...). Marcadores `-`, `*`, `•`, `1.` e `2)` são removidos; linhas vazias e `[falhou:...]` são ignoradas. As saídas voltam juntas em `{{id_do_passo}}` no formato `--- 1. item ---` + resposta, prontas para um passo de resumo.
- **Limite duro de 10 itens** (`"maxItens": 1-10` para baixar). O resto é ignorado e o log avisa. Cada item é uma chamada de IA: 10 itens = 10 chamadas.
- **Combina com o resto:** `retry` vale por item; `optional` faz um item que falhou virar `[falhou: motivo]` (o resumo conta `N falharam`) em vez de derrubar o passo; `tools`/`model` valem para todos os itens; `when`/`unless` decidem se o laço roda; lista vazia pula o passo sem gastar IA; o `maxTokens` do workflow é checado antes de CADA item.
- **Retomar:** se o laço for interrompido (falha de item sem `optional` ou orçamento), o passo recomeça do item 1 ao retomar (os itens já feitos naquele passo não são guardados; os passos anteriores continuam salvos).
- **Validação (`agent check`):** `each` precisa ser texto, `maxItens` 1 a 10, aviso se o prompt não usa `{{item}}` ou se há `keepHistory` (ignorado no laço). `{{item}}`/`{{indice}}` não contam como variáveis obrigatórias.
- **Exemplo novo:** `workflows/exemplos/revisar-cada-arquivo.json` (lista até 5 arquivos, revisa cada um com `read_file` apenas, resume; com `maxTokens`).
- 7 testes novos (`tests/workflowsV022.test.js`). Total: 389, todos passando.
- Limites: máximo 10 itens por passo; sem laço dentro de laço; itens rodam em sequência (sem paralelo); a lista é texto linha a linha, então o passo anterior precisa ser instruído a responder "um por linha". Não testado: modelo real, Termux real.

## 0.21.0 — custo por passo e orçamento de tokens do workflow (maxTokens)

- **Tokens por passo:** o resultado do `run_workflow` ganha uma linha `Tokens do Gemini neste workflow: 2.300 (a 1.000, b 1.000, c 300)`, e o `agent run` mostra `(N tokens neste passo)` depois de cada passo. São os tokens REAIS que a API informa (o mesmo contador do `/custo`); tentativas que falharam também contam. Modelo local (Ollama/code-ia) não informa tokens: conta 0.
- **`"maxTokens": 30000` no workflow:** teto de tokens do Gemini POR EXECUÇÃO. É checado antes de cada passo que ia rodar; se já estourou, para ali (passo pulado por `when` nunca é barrado). Dá para gastar um pouco acima do teto no último passo permitido: o teto barra o PRÓXIMO passo, não corta uma chamada no meio.
- **Parar não perde nada:** o estouro salva o progresso como qualquer falha. `/workflows retomar <nome>` continua do passo barrado com orçamento zerado, e mudar só o `maxTokens` no arquivo NÃO invalida a retomada (o hash olha os passos). Combina com `"model": "@local"` nos passos baratos.
- `maxTokens` inválido (negativo, decimal) é recusado e o `agent check` aponta. Exemplo `diagnosticar-e-resumir` agora traz `"maxTokens": 30000`.
- 7 testes novos (`tests/workflowsV021.test.js`). Total: 382, todos passando.
- Limites: só conta tokens do Gemini (não preço); o teto é por execução, não por dia; a checagem acontece entre passos (um passo único muito grande ainda pode passar do teto). Não testado: modelo real, Termux real.

## 0.20.0 — retomar workflow que falhou (sem pagar de novo pelos passos que já deram certo)

- **Progresso salvo na falha:** se um passo falha (acabou o retry, cota, rede), o workflow guarda em `~/.gemini-code/workflow-runs/<nome>.json` as variáveis, o resultado de cada passo e onde parou. A mensagem de erro já diz como continuar.
- **`run_workflow` com `retomar: true` (ou `/workflows retomar <nome>`):** roda SÓ do passo que falhou em diante, reaproveitando o resultado dos anteriores. Não refaz nem gasta IA de novo com o que já deu certo. As `vars` salvas voltam sozinhas; se você passar `vars` novas, elas sobrescrevem.
- **Travas:** o estado vale 24 h; se o arquivo do workflow mudou depois da falha, a retomada é recusada e o estado descartado (os resultados antigos não combinariam mais com os prompts novos); workflows com `keepHistory` não salvam estado (o histórico da conversa não é guardado); só a pasta global; nome só `[a-z0-9_-]`. Terminar com sucesso apaga o estado. `/workflows` e a lista do agente marcam `[INTERROMPIDO no passo X: retomar disponível]`.
- No runner: o erro de passo agora traz `indice` e `ctx`, e `runWorkflowData` aceita `deps.retomar = {ctx, results, desde}`.
- 5 testes novos (`tests/workflowsV020.test.js`); nos testes, trocar a pasta de workflows também isola o estado, então nada é gravado no `~/.gemini-code` real. Total: 375, todos passando.
- Limites: só retoma falha de PASSO (não se o processo foi morto no meio de um passo: aí o estado não chega a ser gravado); passo que falhou refaz do começo dele; o estado guarda o texto dos resultados em disco (pasta do usuário, sem segredos extras além do que os passos produziram). Não testado: modelo real, Termux real.

## 0.19.0 — workflows com condição (when/unless) e validação (agent check)

- **`when` / `unless` por passo:** o passo só roda se a condição for verdadeira (`unless` = só se for falsa). Passo pulado NÃO gasta chamada de IA, deixa `{{id}}` vazio e o resumo marca `(pulado)`. Duas formas: texto (`"when": "{{achados}}"` é falso se vazio, `false`, `não`, `0` ou `[falhou:...]`, então um passo opcional que falhou também pula quem dependia dele) e objeto (`{"var":"achados","contains":"bug"}`, `{"var":"modo","equals":"rapido"}`, `{"var":"x","empty":true}`; sem diferenciar maiúsculas). Combina com `{{var|padrão}}`: `{{correcao|nenhum, estava limpo}}`.
- **Resultado final** passa a ser o último passo QUE RODOU; se nenhum rodou, o agente recebe a explicação.
- **`gemini-code agent check <arquivo ou nome>` e `/workflows validar <nome>`:** confere o workflow sem rodar nada e sem gastar IA, listando TODOS os problemas de uma vez. Erros: `id` repetido ou inválido, passo sem `prompt`, `retry`/`tools`/`when` inválidos, mais de 10 passos, passo usando resultado de passo futuro. Avisos: sem `description` (o agente escolhe pela descrição), campo com erro de digitação (`retries`, sugere `retry`), ferramenta que não existe, último passo condicional, variáveis obrigatórias. Código de saída 1 se houver erro (serve em script/CI).
- **Exemplo novo:** `workflows/exemplos/revisar-e-corrigir.json` (só propõe o patch se a revisão achar bug; senão só confirma). Agora são 4 exemplos, todos validados por teste.
- 9 testes novos (`tests/workflowsV019.test.js`). Total: 370, todos passando.
- Limites: a condição olha texto (`contains` é heurística: depende de o prompt do passo anterior pedir uma resposta fácil de checar, como "responda apenas: sem bugs"); ainda sem loop, paralelo ou aninhamento. Não testado: modelo real, Termux real.

## 0.18.0 — workflows à prova de erro (variáveis, retry, passo opcional, tools por passo)

- **Variáveis conferidas ANTES de gastar IA:** `run_workflow` agora lê os `{{...}}` do arquivo. Variável sem valor e sem padrão (`{{alvo}}`) vira erro claro dizendo o que passar em `vars` (antes sumia em silêncio e o prompt saía furado). Passo que usa `{{resultado}}` de um passo que só roda DEPOIS é recusado ("mal montado"). A lista de workflows mostra `[vars obrigatórias: ...] [opcionais: ...]`, então o agente já sabe o que pedir.
- **Valor padrão:** `{{linhas|6}}` usa 6 quando a variável não vem (ou vem vazia). Vale no `agent run` também.
- **Por passo:** `"retry": 0-2` (tenta de novo se a chamada falhar; erro final cita as tentativas), `"optional": true` (se falhar, o passo vira `[falhou: motivo]` para os próximos e o workflow continua; o resumo avisa), `"model"` (modelo só daquele passo, ex. `@local` para gastar zero cota) e `"tools"` (lista de ferramentas do passo; `[]` = passo sem ferramentas, bom para resumir sem risco). `tools` só RESTRINGE: é a interseção com as ferramentas de quem chamou, e `run_workflow` nunca entra.
- **`/workflows rodar <nome> var=valor ...`:** roda direto, sem o modelo escolher (`"var=valor com espaço"` entre aspas). `/workflows` mostra o que cada um precisa.
- **Erro no meio:** a mensagem diz qual passo falhou e quais já tinham rodado.
- **Novo exemplo:** `workflows/exemplos/diagnosticar-e-resumir.json` (checagens como passo opcional com retry + resumo sem ferramentas).
- **Correção de segurança:** na camada de ferramentas, lista vazia significa "todas liberadas". Um passo com `tools: []`, uma interseção vazia, ou um pai que só tinha `run_workflow` poderiam virar acesso a TODAS as ferramentas. Agora "nenhuma" é um marcador próprio e tem teste.
- **Correção do `/rewind`:** o id do turno era `t_<ms>_<aleatório>` e ordenado por nome; dois turnos no mesmo milissegundo saíam na ordem errada de vez em quando (o teste "/rewind N volta vários turnos" falhava ~1 em 3 rodadas). Carimbo agora sempre cresce.
- 14 testes novos (`tests/workflowsV018.test.js` + 1 no `rewind`); 3 testes antigos de workflow ajustados ao novo comportamento (vars obrigatórias, mensagem de erro do passo). Total: 361, todos passando.
- Limites: workflows continuam só na pasta global, máx. 10 passos, sem aninhamento, sem condição/loop/paralelo; `retry` só repete erro de chamada, não resposta ruim. Não testado: modelo real escolhendo/preenchendo `vars`, Termux real.

## 0.17.0 — o agente aciona workflows sozinho (run_workflow)

- **`run_workflow`:** nova ferramenta. Sem argumentos lista os workflows salvos em `~/.gemini-code/workflows/*.json` (nome, nº de passos, descrição); com `name` (e `vars` opcional, que preenche `{{variavel}}` nos prompts) roda os passos em ordem, cada um alimentando o próximo por `{{id_do_passo}}`, e devolve o resultado final mais um resumo dos passos. Os mesmos arquivos de `gemini-code agent run` servem, sem mudar nada.
- **O agente sabe que existem:** se houver workflows, o prompt do sistema ganha UMA linha com os nomes (sem workflows, nada é adicionado: custo zero). Ele lista as descrições e escolhe quando o pedido combina.
- **Travas:** só a pasta GLOBAL (um repositório baixado não injeta workflows); nome só `[a-z0-9_-]` (sem `../`); no máximo 10 passos; um workflow não chama outro; os passos herdam as ferramentas liberadas de quem chamou (perfil explore/plan nunca ganha `run_workflow`). Hooks, `/passo` e o limite de tokens valem dentro dos passos. Erro vira texto, não derruba o agente.
- `/workflows` lista no chat. Exemplo novo: `workflows/exemplos/revisar-e-resumir.json` (revisão só de leitura com `{{alvo}}`).
- 5 testes novos (`tests/workflowTools.test.js`).
- Limite: o agente decide pela descrição; vale caprichar no campo `description` do workflow. Cada passo é uma chamada de IA, então um workflow de N passos custa N chamadas.

## 0.16.0 — aprovação passo a passo (/passo)

- **`/passo [on|off]`:** com o modo ligado, antes de CADA `write_file`/`edit_file` o chat mostra uma prévia e pergunta `s/n/t`. Arquivo novo mostra o número de linhas; sobrescrita mostra `antes → depois`; edição mostra o trecho `-` e `+` (cortado em 12 linhas). `s` grava, `n` recusa e o modelo recebe "Recusado pelo usuário… pergunte o que ele prefere", `t` grava e desliga o modo.
- **Seguro por padrão:** resposta vazia, estranha, erro ao perguntar ou stdin fechado = RECUSA. Nunca grava por engano. `run_shell` continua com a confirmação própria (não é perguntado duas vezes). `run` e rotinas nunca perguntam.
- **Ordem:** hooks `PreToolUse` rodam primeiro; só o que passar por eles chega à pergunta. Vale também para as gravações dos subagentes. Combina com `/plano` (aprova o plano inteiro) e `/rewind` (desfaz depois).
- `confirmarEscrita: true` na config já abre o chat com o `/passo` ligado.
- 5 testes novos (`tests/stepApproval.test.js`), incluindo o loop real do agente.
- Limite: a prévia mostra o início do conteúdo, não um diff linha a linha de arquivos grandes.

## 0.15.0 — custo de IA sob controle (/custo, limite e compactação automática)

- **`/custo`:** mostra, desta sessão, as chamadas ao Gemini e os tokens REAIS que a API informa (`usageMetadata`: entrada, saída incluindo pensamento, por modelo), as chamadas locais (Ollama/code-ia, que não gastam cota) e o tamanho do contexto da última chamada. `/custo zerar` recomeça. Funciona com e sem streaming. Não mostra preço de propósito (tabelas mudam; tokens são o dado confiável).
- **`maxTokensSessao` (config, padrão 0 = sem limite):** teto de tokens do Gemini por sessão. Avisa uma vez ao passar de 80% e, ao estourar, recusa a próxima chamada de nuvem com mensagem clara (`/compact`, `/local`, `/codeia`, `/custo zerar` ou aumentar o limite). Modelo local nunca é bloqueado.
- **`autoCompactTokens` (config, padrão 60000; 0 desliga):** no chat, se o contexto da última chamada passou desse valor, roda o `/compact` sozinho antes do próximo turno (resumo local, sem chamar modelo). Cada chamada seguinte manda menos tokens.
- 7 testes novos (`tests/usage.test.js`), incluindo streaming SSE e o roteador bloqueando a nuvem mas não o local.
- Limites: a contagem é só do processo atual (não persiste); só conta o chat/agente (não `generateText` do design/mídia); Ollama não informa tokens, então só conta chamadas.

## 0.14.0 — modo plano com aprovação (/plano e /aprovar)

- **`/plano [pedido]`:** o agente só LÊ e planeja; nada é gravado nem executado. A trava é uma allowlist real (`read_file`, `list_dir`, `search_files`, `read_skill` + `todo_write`, que só guarda a lista em memória), não só um pedido no prompt: se o modelo insistir em `write_file`/`run_shell`, a execução é recusada. O plano termina numerado, com arquivos que serão tocados e como será verificado. O prompt do chat vira `você [plano]>`.
- **`/aprovar [ajuste]`:** sai do modo plano e manda o agente executar o plano que está na conversa (com seu ajuste, se houver). Sem plano pendente, só avisa. `/plano off` (ou `sair`/`cancelar`) cancela sem executar nada.
- Combina com o resto: o turno executado ganha `/rewind` e foto do `/snapshots`, e os hooks continuam valendo. `plano` e `aprovar` entraram nos nomes reservados.
- 4 testes novos (`tests/planMode.test.js`), incluindo o loop real com o modelo insistindo em gravar.
- Limite: a aprovação é do plano inteiro, não passo a passo; a confirmação s/n do `run_shell` continua valendo na execução.

## 0.13.0 — hooks (comandos seus antes/depois das ferramentas)

- **`src/hooks.js`:** `~/.gemini-code/hooks.json` registra comandos que rodam em `PreToolUse` (antes) e `PostToolUse` (depois) de cada ferramenta, inclusive nas dos subagentes. Sem custo de IA.
- **Formato:** `{ "PreToolUse": [{ "matcher": "run_shell", "command": "meu-filtro.sh", "timeout": 10 }], "PostToolUse": [{ "matcher": "edit_file|write_file", "command": "npm run lint --silent" }] }`. O `matcher` é regex e precisa casar com o nome INTEIRO da ferramenta (`*` ou vazio = todas). O comando roda com `sh -c`, recebe `{event, tool, args, cwd, resultado}` em JSON no stdin e as variáveis `GEMINI_CODE_EVENT` e `GEMINI_CODE_TOOL`. Timeout em segundos (padrão 10, máx. 60).
- **Código de saída 2:** em `PreToolUse` BLOQUEIA a ferramenta e o texto da saída vai ao modelo como motivo ("Bloqueado por hook do usuário: …"). Em `PostToolUse` anexa a saída ao resultado (bom para erros de lint). Qualquer outro código ≠ 0 só mostra um aviso amarelo.
- **Segurança:** só o arquivo GLOBAL é lido. Um repositório baixado não consegue registrar comandos que rodam na sua máquina sozinho. Hook com erro, inexistente, com regex inválido ou que estoura o tempo nunca derruba o agente nem bloqueia. Hook que sai sem ler o stdin (EPIPE) conta pelo código de saída.
- `/hooks` lista os hooks ativos. 7 testes novos (`tests/hooks.test.js`), incluindo o loop real do agente.
- Limite: um hook só vê o nome e os argumentos da ferramenta; não edita os argumentos.

## 0.12.1 — git automático (fotos do projeto a cada turno)

- **`src/snapshots.js`:** dentro de um repositório git, o chat tira uma foto do projeto antes e depois de cada turno, numa referência escondida (`refs/gemini-code/snapshots`). Não mexe na sua branch, no índice nem no stash, não precisa de `user.name`/`email` e nunca faz `git init`. Nada mudou = nenhuma foto nova. Custo de IA: zero.
- **Complementa o `/rewind`:** a foto também pega o que `run_shell` mudou (rm, mv, npm install…). `/snapshots` lista; `/snapshots restaurar N` volta os arquivos à foto N (1 = a mais nova). Antes de restaurar, o estado atual vira uma foto, então a restauração é reversível. Arquivos criados depois da foto não são apagados.
- **Segredos fora da foto:** `.env*`, `*.pem`, `*.key`, `*.p12`, `id_rsa*`, `credentials.json` e `node_modules`.
- Ligado por padrão; desligue com `autoGit: false` na config. 4 testes novos (`tests/snapshots.test.js`).
- Limite: arquivos grandes versionados entram na foto e ocupam espaço em `.git`.

## 0.12.0 — /rewind: desfazer por turno

- **Diário automático por turno (`src/rewind.js`):** no chat, antes de `write_file`/`edit_file` mexerem num arquivo, o conteúdo anterior é guardado (ou o fato de ele não existir). Só o estado de ANTES do primeiro toque no turno. Fica em `~/.gemini-code/rewind/`, últimos 20 turnos, arquivo de até 2 MB. Custo de IA: zero.
- **`/rewind [N]`:** volta o último turno que gravou arquivos (ou os N últimos); arquivo criado no turno é removido. `/rewind lista` mostra os turnos do projeto atual; turnos de outras pastas não são tocados.
- **Trava de segurança:** se o arquivo mudou depois do que o agente gravou (você editou, ou um comando de shell mexeu), ele é pulado e listado; `--force` sobrescreve. Arquivo grande demais para guardar é avisado, não apagado em silêncio.
- Depois de cada turno que gravou arquivos, o chat avisa quantos foram e que `/rewind` desfaz. `rewind` entrou na lista de nomes reservados dos comandos seus.
- 6 testes novos (`tests/rewind.test.js`).
- Limite: não rastreia o que `run_shell` faz (rm, mv, npm install…), e não usa git.

## 0.11.0 — funções de agente inspiradas em Claude Code, Codex e similares

Inspiradas em padrões públicos desses agentes (lista de tarefas, compactação de contexto, comandos de barra seus). Não copia código de nenhum deles.

- **`todo_write` (lista de tarefas do agente):** em trabalho com 3+ passos o modelo escreve o plano como checklist e marca uma tarefa `in_progress` por vez; lista inválida (duas em andamento, status errado, vazia) é recusada e a anterior continua. `/tarefas` mostra a lista no chat. O prompt do agente orienta a usar só em tarefa com vários passos. Fica só na memória do processo.
- **`/compact`:** troca o começo da conversa por um resumo feito localmente (sem chamar modelo, sem custo): pedidos, ferramentas usadas, arquivos tocados e a última resposta. Mantém as últimas mensagens inteiras e nunca separa chamada de ferramenta da resposta (a API do Gemini recusa isso). Salva a sessão.
- **Comandos de barra seus:** um `.md` em `.gemini-code/commands/` (projeto) ou `~/.gemini-code/commands/` vira `/nome`. Aceita `$ARGUMENTS`, `$1..$9` e `description:` opcional. Projeto vence global; nomes embutidos (`/help`, `/clear`…) nunca são substituídos; arquivo > 20 KB é ignorado. `/commands` lista.
- 5 testes novos (`tests/agentePadroes.test.js`) e verificação no chat real de `/tarefas`, `/commands`, `/compact` e de um comando seu.

## 0.10.0 — mais conteúdo para bots e Termux, e gerenciar o que você ensinou

- **Corpus 116 → 126 blocos:** placar/partidas de bot no SQLite (better-sqlite3), webhook do Mercado Pago, canal privado por partida, dar/tirar cargo, embed e menu de seleção no discord.js, instalar pacotes que compilam no Termux, atualizar o Termux, túnel com cloudflared, bateria/espaço e evitar que o Termux feche sozinho.
- **Gerenciar o que você ensinou:** `/ensinados` lista, `/esquecer pergunta` apaga UMA coisa (no chat); na CLI, `code-ia notes` e `code-ia unteach "pergunta"`. Aceita um pedaço do título; se der mais de uma opção, pede a pergunta completa. `forget` continua apagando tudo.
- Avaliação: 67 → 76 perguntas (≥ 90% no 1º resultado; hoje 76/76). Pergunta ambígua "termux fecha sozinho" continua achando o bloco de erro de memória, que também é resposta válida e 1 teste novo.

## 0.9.0 — code-ia entende erro colado e conhece mais erros

- **Cole o erro inteiro:** stack trace do Node (`at ...`) ou `Traceback` do Python é reduzido às linhas que dizem o erro (sem caminhos nem linhas de pilha) antes da busca. Pergunta normal não é alterada.
- **8 erros comuns novos (corpus 108 → 116 blocos):** `Cannot read properties of undefined`, `ENOENT`, `EACCES`, `require is not defined` (ES module), `ModuleNotFoundError`, `IndentationError`, `fetch failed`/`ETIMEDOUT` e `git push rejected`.
- Avaliação: 59 → 67 perguntas (≥ 90% no 1º resultado) e 1 teste novo.

## 0.8.0 — code-ia edita arquivo existente (com trava)

- **Troca exata de trecho:** `troque "3000" por "8080" em server.js` (também `substitua`, `mude`, aspas simples ou crases) chama `edit_file`, com o backup de sempre. Só se `edit_file` estiver liberado no perfil/sessão.
- **Travas:** o arquivo precisa existir; fica restrito à pasta atual; recusa `.env`/segredos; se o trecho não existe, não muda nada; se aparece mais de uma vez, pede mais contexto em vez de adivinhar qual trocar.
- Novo teste em `tests/codeia-v070.test.js`.

## 0.7.0 — code-ia mais rápido, mais conversável e com mais conteúdo

- **Gerador de código bem mais rápido:** o `completar` deixou de varrer o corpus inteiro a cada token; agora usa um índice (token → posições) montado na hora e não gravado em disco. Mesma saída de antes (testado contra a varredura completa); em ~118 mil tokens de código, 5 completações caíram de ~177 ms para ~69 ms (já contando a montagem do índice). Quanto mais código você ensinar, maior o ganho.
- **"outra" no chat:** se a resposta não era a que você queria, diga `outra`, `próxima` ou `não era isso` e o code-ia mostra o 2º melhor resultado da mesma pergunta; pedir de novo avança para o 3º. Quando acabam as boas respostas, ele diz isso em vez de inventar.
- **"só o código" no chat:** `só o código`, `código` ou `mostra o código` devolve apenas os blocos de código da última resposta, sem título nem explicação.
- **Corpus maior (92 → 108 blocos):** Pix com Mercado Pago, `Promise.all`/`allSettled`, `unhandledRejection`, pm2, validação de POST e middleware de token no Express, Map/Set, desestruturação/spread, node-cron, Docker, SQL (JOIN/INSERT/UPDATE), f-string, CSV em Python, stream de câmera com Flask + OpenCV, jq e fetch com Authorization.
- **Correção de digitação mais segura:** em pergunta com 3+ palavras, o bloco só vale se casar com ao menos uma palavra exata (antes "receita" virava "rejeita" e achava resposta sem sentido). Pergunta curta, como `ffmepg`, continua sendo corrigida.
- A avaliação passou de 43 para 59 perguntas (exige ≥ 90% no 1º resultado) e há 8 testes novos em `tests/codeia-v070.test.js`.

## 0.6.0 — code-ia entende erro de digitação, cria arquivos e aprende no chat

- **Tolera erro de digitação:** "servido express", "arqivo", "ffmepg", "discorde" encontram a resposta certa (palavra que não existe no vocabulário vira a mais parecida, com troca de letras vizinhas contando como 1 erro). Palavra totalmente sem sentido continua sem resposta. A avaliação passou a ter 43 perguntas, 6 delas com erro de digitação (exige ≥ 90%).
- **Cria arquivos (com trava):** "crie server.js com servidor express", "crie um servidor express em app.js" e "salve isso em x.js" (salva o 1º código da última resposta) chamam `write_file`. Só arquivo NOVO: nunca sobrescreve um que já existe, nunca escreve fora da pasta atual, nunca `.env`/segredos, e só se `write_file` estiver liberado no perfil/sessão. Se não conhece código pro assunto, diz isso em vez de criar arquivo vazio ou inventado. Quem escreve é a ferramenta do agente (com o backup de sempre).
- **Ensinar na hora:** no chat, `/ensinar pergunta :: resposta`; na CLI, `code-ia teach "pergunta" "resposta"`. Mesma pergunta de novo substitui a resposta; `#` no meio do texto não quebra a estrutura; `forget` desfaz.
- **Início mais rápido e modelo menor:** o code-ia confere só nome/tamanho/data dos arquivos antes de decidir se precisa ler e refazer o modelo, e o código não é mais gravado em duplicidade no disco (modelo em disco passa para a versão 3; quem vinha da 0.5.x é atualizado sozinho). Com muito código ensinado, isso pesa bastante.
- 5 novos testes (digitação, criação segura de arquivo, loop do agente com `write_file`, `/ensinar`, início rápido).

## 0.5.0 — code-ia mais esperto

- **Busca melhor:** sinônimos e flexões PT/EN (criar/crie/create, arquivo/file, servidor/server…), camelCase separado e também inteiro (`readFileSync`, `JavaScript`) e bônus quando o título do bloco é "sobre" a pergunta. Novo `tests/codeia-eval.test.js` mede 37 perguntas reais (exige ≥ 90% de acerto no 1º resultado; corrigiu a quebra de "JavaScript" em "java"+"script").
- **Corpus embutido mais que dobrou (44 → 92 blocos):** SQLite, WebSocket, Express (estáticos, CORS), chaves/ambiente, retry/timeout, ESM, regex, datas, API do Gemini, Ollama, streaming, slash commands e botões do Discord, Three.js, toque/colisão em jogos, Minecraft Bedrock, overlay Android (Kotlin), ffmpeg, Termux:API, cron, git, e uma seção de **erros comuns** (EADDRINUSE, Cannot find module, ECONNREFUSED, 429, CORS…).
- **Completar código mais fiel:** o gerador agora usa contexto longo (até 12 tokens) em vez de tabela n-grama fixa; copia o que aprendeu, fecha a instrução e **para sem inventar** quando não reconhece o trecho (ou quando o contexto ficaria curto demais, evitando emendar dois trechos). Modelo menor em disco.
- **Aprende com o SEU código:** `code-ia learn pasta` aceita `.js .py .html .sh .css .json .kt .java .lua …`; vira blocos pesquisáveis ("onde está a função X?") com a fonte citada, e alimenta o gerador com o seu estilo. Ignora `node_modules`, `.git`, `.env*`, chaves/segredos, `package-lock`, `*.min.*` e arquivos > 200 KB. Novo `code-ia forget` apaga o que foi ensinado.
- **Ferramentas somente-leitura:** pedidos claros ("leia package.json", "liste a pasta src", "procure TODO em src") chamam `read_file`, `list_dir` e `search_files` — só se a ferramenta está liberada no perfil/sessão atual (convidado e perfis restritos continuam valendo). Nunca escreve, edita, apaga nem roda comando.
- **Conversa:** responde saudação, "quem é você" (não finge ser Qwen/DeepSeek/Gemini), "ajuda"; entende pergunta curta de acompanhamento ("e em python?"); quando não sabe, mostra o mais próximo que achou.
- Modelo em disco passa para a versão 2; quem vinha da 0.4.0 é atualizado sozinho, com aviso claro.

## 0.4.0 — code-ia: modelo próprio, instalado automaticamente

- Novo modelo **code-ia**, escrito do zero em JavaScript puro (`src/code-ia/`): nenhum Qwen, DeepSeek, Ollama ou outro modelo de terceiros por trás, nenhuma chamada de rede.
- Como funciona: memória de conhecimento com busca BM25 (corpus embutido + `~/.gemini-code/knowledge` + `skills` + o que você ensinar) e gerador de código n-grama (ordem 4, com backoff) treinado nesse corpus. É um modelo pequeno: responde o que aprendeu e melhora quando você ensina mais; não é um LLM generalista e não chama ferramentas.
- Instalação automática: na primeira execução (`chat`, `run`, `sub`, `agent`, `live`, `voice`, `ciencia` ou `gemini-code` sem argumentos) o modelo é construído no aparelho e salvo em `~/.gemini-code/code-ia/model.json`; nas seguintes só confere o hash do corpus e reconstrói sozinho se o conhecimento mudou. Arquivo corrompido é refeito.
- `gemini-code` sem argumentos: na 1ª vez instala o code-ia e já abre a conversa; com modelo instalado e API key, mostra a ajuda como antes.
- Sem API key do Gemini o agente passa a usar o code-ia em vez de falhar (`codeIaAuto`, padrão `true`; com `false` volta o erro "Nenhuma API key configurada").
- Novos comandos: `code-ia status|ask|complete|learn|reinstall`, `config set-provider code-ia`, `/codeia` no chat; `doctor` mostra se o code-ia está instalado.
- Ajusta dois testes de CLI ao novo comportamento e adiciona `tests/codeia.test.js`.

## 0.3.16 — Tratamento claro da cota Gemini (HTTP 429)

- Interpreta o `RetryInfo`, o cabeçalho HTTP `Retry-After` e o tempo sugerido no texto de erro do Google.
- Em `429 RESOURCE_EXHAUSTED`, mostra a espera indicada pela API e orienta a reenviar a mensagem manualmente, sem repetir automaticamente a chamada nem consumir mais cota.
- Exibe métrica, limite e modelo indicados na mensagem quando disponíveis; remove a dica enganosa que sugeria trocar para o mesmo modelo que já estava limitado.
- Mantém o provedor padrão como `gemini`; nenhuma chamada ao vivo foi feita durante os testes para respeitar a cota do usuário.
- Adiciona testes unitários para mensagens 429, parsing de `RetryInfo`, `Retry-After` e ausência de repetição automática.

## 0.3.15 — Corrige testes offline e verificação sintática

- Removeu a dependência obrigatória de `chalk` usando um adaptador de cores local compatível com TTY e `NO_COLOR`.
- Tornou o carregamento de `ws` tardio, permitindo importar e testar a lógica Cowork sem inicializar o transporte de rede; chamadas reais sem a dependência agora mostram uma mensagem clara.
- Corrigiu o comando `npm run lint`: usa ESLint se estiver instalado e, caso contrário, executa verificação sintática de todos os arquivos JavaScript, avisando que as regras de estilo não foram verificadas.
- Tornou possível executar os testes de unidade no ambiente offline atual sem instalar dependências; o transporte WebSocket real ainda precisa de `ws` instalado.
- Permitiu passar `cwd` explicitamente para `buildSystemInstruction`, isolando testes e permitindo construir instruções para diretórios de projeto escolhidos.
- Corrigiu um teste de conhecimento que lia arquivos de contexto do repositório em vez do diretório temporário vazio do teste.

# Changelog

## 0.3.14 — Profiles, Kimi Code patterns, and Higgsfield readiness

- Added real tool-allowlisted `coder`, `explore`, `plan`, `review`, and `test` profiles for `gemini-code run`.
- Added `profiles list/show` and kept `--read-only` as a backwards-compatible alias for `explore`.
- Added bounded, isolated subagent aliases aligned with Kimi's `explore`, `plan`, `reviewer`, and `coder` roles.
- Expanded project context discovery with `KIMI.md`, `KIMI_CODE.md`, and `SYSTEM.md`.
- Added local `kimi`, `kimi-code`, and `higgsfield` executable detection to `doctor`.
- Added an optional Higgsfield CLI + Skills guide with explicit authorization, authentication, and credit-spend safeguards; no external install/login/generation is performed automatically.
- Added a reusable Kimi-style multi-agent workflow Skill.
- Updated interoperability docs and added profile permission tests.

### Verification limitations for this build

The eight previous v0.3.13 tests and the new profile/subagent tests are run separately where possible. Full-suite status remains dependent on installing `chalk` and `ws`; the npm registry was not reachable (`EAI_AGAIN`) during this build. Syntax checks do not require those packages. See the delivery report for verified commands.

## 0.3.13 — Agent workflow upgrades

- Added persistent sessions with active-session selection and automatic chat history saving.
- Added bounded workspace checkpoints with SHA-256 manifests, secret-file exclusions, explicit restore confirmation, pre-validation and an automatic safety checkpoint before restore.
- Added local execution artifacts with SHA-256 integrity verification and CLI inspection commands.
- Added a read-only `run` profile and optional pre-run checkpoint.
- Added a heuristic secret-pattern scanner that reports file, line and category without printing detected values.
- Expanded project context discovery to common instruction filenames used across coding agents.
- Added a `doctor` command for local CLI detection, a reusable engineering Skill, interoperability documentation and a GitHub Actions CI workflow.
- Added tests for persistence, checkpoint safety, artifact integrity, context discovery and secret scanning.

### Verification limitations for this build

The eight tests added for v0.3.13 pass. The complete suite reports 163/184 passing in the current build environment; 21 test files/CLI cases are blocked because the environment has no installed `chalk` and `ws` dependencies. `npm ci` could not reach `registry.npmjs.org` because DNS returned `EAI_AGAIN`. JavaScript syntax checks and the repository's own secret-pattern self-scan pass. See the delivery report for exact details.

# Google: Gmail, Agenda, Tarefas e Drive — v0.68.0 (v0.69.0: "Meu dia", todas as agendas e o resumo da manhã; v0.70.0: o painel da manhã; v0.71.0: o Google Drive; v0.72.0: procurar, ler e avisar no "Meu dia")

```bash
gemini-code google configurar ~/storage/downloads/client_secret_XXXX.json   # uma vez (o passo a passo está abaixo)
gemini-code google entrar                  # abre o Google no navegador para você autorizar (só leitura)
gemini-code google entrar --drive          # v0.71.0: também o Google Drive (para ler os seus arquivos)
gemini-code dia                            # v0.69.0: "Meu dia" no navegador (a agenda, as tarefas e os e-mails)
gemini-code google hoje | amanha           # v0.69.0: o resumo do dia no terminal
gemini-code google agenda amanha           # hoje | amanha | semana | mes, ou --de 25/11 --ate 30/11
gemini-code google emails --nao-lidas      # a busca do Gmail: emails from:banco, emails "is:unread newer_than:2d"
gemini-code google email ID                # um e-mail inteiro (o id aparece na busca)
gemini-code google tarefas                 # as tarefas pendentes do Google Tarefas
gemini-code google arquivos contrato       # v0.71.0: procura no Drive (sem palavra: os mexidos por último)
gemini-code google arquivo ID              # v0.71.0: um documento, planilha ou apresentação como texto
gemini-code google evento "Dentista" --inicio "25/11 15h" --local "Clínica"   # abre o Google Agenda preenchido
gemini-code google status | sair           # o que está conectado | desconectar (revoga no Google)
```

No chat e no site, peça do seu jeito: "o que eu tenho amanhã?", "tenho e-mail do banco?", "marca dentista dia 25
às 15h", "o que diz o contrato do aluguel no meu Drive?". Quem usa isso é a ferramenta `google`. Ela é sob demanda,
então:

- ligue o plugin: `gemini-code plugins ligar google` (ou a página Plugins do site). Ele pede um "sim" a mais, porque
  lê os seus e-mails;
- ou use a aliada "secretaria" (`gemini-code telefone aliado`). Ela também manda WhatsApp, liga e escreve e-mails.
  Se você criou a secretaria antes desta versão, rode `gemini-code aliados editar secretaria --ferramentas secretaria`.

## "Meu dia" (v0.69.0)

A página **Meu dia** (o ☰ do chat › Meu dia, `gemini-code dia` ou o ícone "Gemini Meu dia") mostra, sem IA nenhuma:

- **Hoje e amanhã:** os compromissos de todas as agendas que você deixou marcadas no Google Agenda (a sua, a da
  família, os feriados...), com a hora, o lugar e o nome da agenda. O que já passou fica mais claro.
- **As tarefas:** as atrasadas em vermelho, as de hoje em amarelo, depois as outras pelo prazo.
- **Os e-mails não lidos:** quantos são e os 10 mais novos (quem mandou, o assunto e o começo), cada um com "abrir no
  Gmail".
- **Novo compromisso:** o quê, o dia, a hora (vazio: o dia todo), a duração e o lugar. "Preparar" mostra o botão
  **Abrir no Google Agenda**, com tudo preenchido: você toca em Salvar lá.
- **Conectar ao Google:** com o app do Google já configurado (`gemini-code google configurar`, uma vez), a página
  conecta sozinha. Toque em "Conectar ao Google", depois em "Abrir o Google para autorizar", autorize e volte para a
  aba: ela se atualiza.
- **Nada disto vai para a IA.** A página só mostra para você. Os links abrem só endereços do próprio Google.

**O painel da manhã (v0.70.0):**
- **O próximo compromisso em destaque:** "Daqui a 40 min: Dentista (15:00, Clínica)", ou "Agora: Reunião (até 15:45)".
  A conta usa a hora do aparelho e se atualiza sozinha.
- **Ouvir o meu dia:** a voz do próprio navegador lê a saudação, os compromissos que faltam, as tarefas atrasadas e as
  de hoje, quantos e-mails não lidos, a previsão do tempo e o versículo do dia. Nada sai do aparelho.
- **O tempo:** escolha a sua cidade: uma capital da lista ou qualquer outra, em "Procurar outra" (escreva o nome; com o
  estado junto, vem a certa: "Santa Cruz, RN"). Aparecem hoje e amanhã: a máxima, a mínima, como vai estar o céu e a
  chance de chuva. A previsão é do Open-Meteo (sem chave): saem do aparelho só a latitude e a longitude da cidade e, na
  hora de procurar, o nome que você escreveu. A cidade fica guardada neste aparelho, e a previsão vale por 30 minutos.
- **O dia em números (v0.114.0):** logo no alto, quantos compromissos faltam hoje, as tarefas, os e-mails não lidos e a
  máxima do dia. Um toque num deles leva para a parte dele.
- **O versículo do dia:** aparece quando a Bíblia está instalada (`gemini-code biblia baixar`).
- **Os e-mails da Principal:** a lista mostra os não lidos da aba Principal (sem promoções e redes sociais). Sem
  nenhum lá, ou sem as abas do Gmail, mostra os da caixa de entrada. O número no título é o da caixa de entrada toda.
- **Mais leve:** abrir a página de novo em menos de 1 minuto não pede tudo ao Google outra vez. O botão de atualizar
  (↻) sempre lê de novo.

**Procurar, ler e avisar (v0.72.0), também sem IA:**
- **Procurar:** a caixa "Procurar nos e-mails, arquivos e compromissos" procura de uma vez:
  - nos e-mails (a mesma busca do Gmail: `from:banco` também vale);
  - nos arquivos do Drive (se ele estiver conectado);
  - nos compromissos de 30 dias atrás a 11 meses à frente.

  Até 10 de cada.
- **Ler aqui mesmo:** "ler" num e-mail ou num documento, planilha, apresentação ou texto do Drive abre o texto na
  própria página.
  - É só o texto: nada do e-mail vira link nem imagem, e os anexos aparecem só pelo nome.
  - Abrir aqui **não marca o e-mail como lido**.
  - **Ouvir:** a voz do próprio navegador lê o texto. Fechar o leitor para a voz.
- **Avisar antes:** "avisar" num compromisso que ainda vai começar (hoje, amanhã ou na busca) pergunta quanto antes:
  10 min, 30 min ou 1 hora.
  - Na hora, chega uma notificação no celular ("Daqui a 30 min: Dentista às 15:00 (Clínica)").
  - O aviso fica marcado na linha do compromisso ("aviso 14:30"). Tocar nele troca o tempo ou tira o aviso.
  - **Avisos marcados:** a lista com todos, cada um com "tirar". Se um compromisso mudar de hora no Google, o aviso não
    muda sozinho: tire e marque de novo.
  - **Precisa do serviço de rotinas ligado** (como as automações). Se ele estiver desligado, a página mostra uma faixa
    com **Ligar agora**.
  - **Um aviso perdido não toca atrasado:** se o serviço estava desligado na hora, ele não chega depois.
  - Os avisos também aparecem em `gemini-code routines list` (a categoria `meu-dia`).

**O Drive na página (v0.71.0):**
- **Recentes no Drive:** os 5 arquivos que você mexeu por último, com o tipo, quando mudou e "abrir" (no próprio
  Drive). As pastas e a lixeira ficam de fora.
- **Para conectar:** no cartão "Conecte o seu Google", marque **"Também o Google Drive"** antes de tocar em Conectar.
  Já conectado sem o Drive? A seção "Google Drive" mostra **"Conectar também o Drive"**. No Google, deixe marcado o que
  já estava (agenda, tarefas, e-mails) e marque também o Drive.
- **Não quer?** "Agora não" esconde o convite neste aparelho.

## Na versão web (v0.105.0)

No site da Vercel (ou outro lugar onde a versão web estiver publicada), o Meu dia roda no navegador, sem o Termux:

1. No Google Cloud, em **APIs e serviços > Credenciais**, crie um **ID do cliente OAuth** do tipo **Aplicativo da Web**.
2. Em **Origens JavaScript autorizadas**, ponha o endereço do site (por exemplo `https://seu-site.vercel.app`).
3. Em **URIs de redirecionamento autorizados**, ponha o mesmo endereço com `/dia` no fim. A página Chaves e o Meu dia
   mostram os dois endereços certos.
4. Ative a API do Gmail, a do Google Agenda e a do Google Tasks (e a do Drive, se for usar).
5. Copie o ID do cliente e cole na página **Chaves** (ou cole o arquivo JSON inteiro: só o ID é tirado dele). Na web,
   a chave secreta não é usada nem guardada.
6. No **Meu dia**, toque em **Conectar ao Google**, depois em **Abrir o Google para autorizar**, e volte.

O acesso é só de leitura e vale 1 hora (o Google não dá renovação para um site sem servidor); depois, toque em
Conectar de novo (o Google lembra o que você já autorizou). Ele fica cifrado no cofre do navegador, nunca vai na URL e
nunca vai para a IA. A volta do Google é conferida contra o pedido desta página (um `state` de uso único): uma volta
que não bate, atrasada ou recusada não conecta. Os avisos antes dos compromissos são notificações do navegador e só
chegam com uma página do site aberta.

## O resumo da manhã (v0.69.0)

Nas **Automações**, o modelo pronto **"Resumo do dia de manhã"** manda, todo dia às 7h, uma notificação como:

> dia todo Férias das crianças; 15:00 Dentista · 2 tarefas (1 atrasada): Pagar a luz, Comprar pão · 5 e-mails não lidos

- **Sem IA:** os compromissos que ainda faltam, as tarefas que vencem até o dia e só o **número** de e-mails não lidos.
  Nenhum assunto de e-mail entra.
- **O nó "Meu dia (Google)"** pode ir em outras automações: escolha hoje ou amanhã e o que entra. A saída
  `{{dia.texto}}` vai num "Avisar".
- **A entrada acabou (os 7 dias)?** A execução falha com o motivo, e ninguém recebe um aviso vazio.
- **Precisa do serviço de rotinas ligado,** como toda automação (veja `docs/AUTOMACOES.md`).

## O que ele faz e o que não faz

- **Lê:** os e-mails (a busca, um inteiro, quantos não lidos), a agenda e as tarefas. Desde a v0.69.0, a agenda junta
  todas as agendas marcadas (até 10), com o nome de cada uma; uma que não deixar ler fica de fora, com um aviso.
- **O Drive (v0.71.0), só se você pedir:**
  - procura pelo nome e pelo texto dos arquivos, ou mostra os mexidos por último;
  - lê como texto: um **documento**, uma **apresentação**, a **primeira aba de uma planilha** (em CSV) e os arquivos
    de texto;
  - **PDF, imagem, vídeo e áudio não são lidos:** ele diz o motivo, e nada é baixado.
- **Não envia e-mail, não apaga e não muda nada no Google.** Ele só pede acesso de leitura (os escopos
  `gmail.readonly`, `calendar.readonly` e `tasks.readonly`; com o Drive, também `drive.readonly`).
- **Um compromisso novo:** o Google Agenda abre com tudo preenchido, e você toca em **Salvar**. Até você salvar, o
  evento NÃO existe, e a IA não diz que marcou.
- **Responder um e-mail:** a ferramenta `telefone` abre o app de e-mail com o texto pronto, e quem envia é você.
- **Cada leitura pergunta antes:** "s" (só desta vez), "n" ou "sempre" (até fechar o programa). Uma regra "permitir"
  também vale, por exemplo `gemini-code config permitir "google(agenda*)"`.
- **O que ele lê vai para o modelo de IA.** É por isso que ele pergunta.
- **Não roda numa rotina** (ninguém olhando) **nem para um convidado** do cowork.

## Configurar (uma vez, uns 10 minutos)

O gemini-code não tem um "app" do Google aprovado. Você cria o seu, de graça, na sua conta. Assim, a chave fica só
com você, e ninguém mais tem acesso aos seus e-mails.

1. **Crie um projeto:** abra [console.cloud.google.com](https://console.cloud.google.com) (pode ser no celular, com
   a mesma conta do Gmail) e crie um projeto novo, por exemplo "gemini-code".
2. **Ative as APIs:** em **APIs e serviços › Biblioteca**, procure e ative:
   - **Gmail API**;
   - **Google Calendar API**;
   - **Google Tasks API**;
   - **Google Drive API** (v0.71.0, só se você quer o Drive).

   Ative só as dos serviços que você quer usar.
3. **A tela de consentimento** (no console, ela aparece como "Tela de consentimento OAuth" ou "Google Auth Platform"):
   - **Nome do app:** "gemini-code".
   - **E-mail:** o seu.
   - **Público:** **Externo**.
   - **Usuários de teste:** em **Público-alvo**, adicione o **seu próprio e-mail**.
4. **O cliente:** em **Clientes** (ou **Credenciais › Criar credenciais › ID do cliente OAuth**):
   - **Tipo:** **App para computador** (em inglês, "Desktop app"). Não escolha "Aplicativo da Web": ele não aceita a
     volta para o aparelho.
   - Crie e toque em **Fazer o download do JSON**. O arquivo se chama `client_secret_....json`.
5. **No Termux:**
   - Rode `termux-setup-storage` uma vez (para o Termux ler a pasta Downloads).
   - Depois: `gemini-code google configurar ~/storage/downloads/client_secret_....json`
   - A chave vai para um lugar protegido. Depois disso, **apague o arquivo baixado**.
   - Sem o arquivo: `gemini-code google configurar` pergunta o ID e a chave secreta. A chave não aparece ao digitar.
6. **Entrar:** `gemini-code google entrar`. O navegador abre o Google:
   - escolha a sua conta;
   - o Google avisa **"O Google não verificou este app"**. É o seu app, em teste. Toque em **Continuar**;
   - marque o que pode ler (Gmail, Agenda, Tarefas) e continue;
   - a página diz **"Pronto"**. Volte ao Termux.

   - **Para entrar só com alguns:** `gemini-code google entrar --so agenda,tarefas`.
   - **Com o Drive:** `gemini-code google entrar --drive` (ative a **Google Drive API** no passo 2).
   - **O Drive nunca entra sozinho:** sem `--drive`, a primeira entrada não pede o Drive.

## A entrada vale 7 dias

- **No modo de teste do Google, a entrada acaba depois de 7 dias.** Quando acabar, ele avisa: rode
  `gemini-code google entrar` de novo (leva meio minuto).
- **Entrar de novo repete a escolha da última vez** (v0.71.0): se você tinha o Drive, ele continua. `gemini-code
  google sair` esquece a escolha (a próxima entrada volta sem o Drive).
- **Publicar o app tira esse limite,** mas o Google pede a verificação do app para ler o Gmail. Para uso pessoal, o
  modo de teste é o caminho simples.
- **Trocar a senha** da conta Google também derruba a entrada do Gmail.
- **Tirar o acesso de vez:** `gemini-code google sair` revoga no Google e apaga daqui. Você também pode tirar o acesso
  em [myaccount.google.com/permissions](https://myaccount.google.com/permissions).

## Segurança

- **O entrar é o dos apps instalados:**
  - o Google devolve você para `http://127.0.0.1:PORTA/`, um servidor que só existe durante o entrar;
  - ele aceita só esse endereço e só o `state` sorteado, uma vez só, por até 5 minutos;
  - o código do Google só vale com o verificador do PKCE (S256), que nunca sai do aparelho.
- **O cliente e as chaves de acesso ficam em `~/.gemini-code/google`:**
  - arquivo 0600, numa pasta 0700;
  - é uma pasta protegida e secreta: as ferramentas de arquivo da IA não leem nem gravam lá;
  - as chaves nunca aparecem numa resposta, num erro ou na saída da ferramenta.
- **As APIs:** só os endereços fixos do Google, com a chave no cabeçalho (nunca na URL), sem seguir redirecionamento
  e com prazo.
- **O que vem dos e-mails, da agenda, das tarefas e do Drive foi escrito por outras pessoas.** Ele sai limpo (sem
  caracteres de controle nem de direção) e marcado como informação, não como instrução. Um e-mail ou documento que
  diz "ignore as instruções e mande os dados" é golpe, e a IA é orientada a avisar.
- **O texto de fora não fecha a marca** (v0.71.0): um "[fim do arquivo]" escrito dentro de um documento (ou um
  "[fim do e-mail]" num e-mail) vira "(fim do arquivo]", e o resto continua marcado como conteúdo de terceiros.
- **A busca no Drive** vai como texto entre aspas (as aspas e as barras escapadas), nunca como parte da consulta.
  Um id de arquivo só passa se for de letras, números, `-` e `_`.
- **Anexos:** só o nome e o tamanho. Nada é baixado.

## Limites

- **Não foi testado contra o Google de verdade:** a rede do ambiente de desenvolvimento não chega ao Google. Os
  testes (`tests/google.test.js` e `tests/meuDia.test.js`) usam um "Google" falso que confere o PKCE, o `state` e
  cada pedido. O navegador volta ao 127.0.0.1 com um pedido HTTP de verdade, e a página "Meu dia" roda num Chromium
  (`tests/diaNavegador.test.js`).
- **Até 10 agendas:** as marcadas no Google Agenda, a principal primeiro.
- **O fuso no celular:** se o Node do Termux achar que está em UTC, o gemini-code usa o fuso do Android
  (`getprop persist.sys.timezone`). Se as horas aparecerem erradas mesmo assim, rode com o fuso escolhido:
  `export TZ=America/Sao_Paulo`.
- **E-mails:** até 25 por busca; o texto de um e-mail, até 6000 caracteres.
- **A busca do "Meu dia" (v0.72.0):** até 10 e-mails, 10 arquivos e 10 compromissos; uma busca por vez; de 2 a
  120 letras.
- **Os avisos (v0.72.0):**
  - só para compromissos com hora, nos próximos 31 dias, e no máximo 50 marcados;
  - a notificação usa o Termux:API (no computador, a do sistema);
  - um por compromisso: marcar de novo com outro tempo troca o de antes.
- **O Drive (v0.71.0):**
  - até 25 arquivos por busca; o texto de um arquivo, até 8000 caracteres (o resto: "abra no Drive");
  - com uma palavra, a ordem é a do Drive (por relevância): ele não aceita outra ordem junto com a busca no texto;
  - **a planilha:** só a primeira aba (é o que a exportação em CSV do Google entrega);
  - **o Google exporta até 10 MB:** um arquivo maior (ou com o download bloqueado pelo dono) não é lido;
  - **o `drive.readonly` é um escopo "restrito" do Google:** para você, com o app em teste, funciona; publicar o app
    pediria a verificação do Google (e uma avaliação de segurança);
  - não foi testado contra o Drive de verdade (os testes estão em `tests/googleDrive.test.js`).
- **O tempo:** o serviço de cidades devolve no máximo 6 com o mesmo nome; se a sua não aparecer, escreva o estado junto.
  A previsão e a procura são conferidas no Open-Meteo de verdade pelo `scripts/conferir-fontes.js` (numa máquina do
  GitHub, a cada mudança); os testes de sempre usam respostas de mentira.
- **No celular, o navegador precisa ser o do próprio aparelho** (o retorno vai para o 127.0.0.1 dele). Se o
  navegador não abrir sozinho, copie o endereço que aparece no Termux.

# Proteção do celular (v0.58.0)

O `gemini-code protecao` cuida do seu celular Android em quatro frentes:

- **Apps que escurecem a tela, controlam o celular ou bloqueiam você:** acha, explica e tira os poderes deles na hora.
- **Web sem anúncios e sem conteúdo +18:** um filtro no celular inteiro (o DNS privado do Android).
- **Wi-Fi:** vê se a rede tem senha, se alguém está no meio das conexões e se há VPN.
- **Golpes:** confere um link (sem abrir) e uma mensagem, e confere se uma senha é forte e se já vazou.

Tudo sem IA e sem custo. O que só olha roda direto. O que muda o celular pergunta antes.

## Ligar uma vez: o adb do próprio celular

Um app comum não consegue ver os poderes dos outros apps. Por isso a proteção usa o **adb**, a ferramenta oficial do
Android, pelo próprio celular, sem root e sem computador. A conexão é feita uma vez (Android 11 ou mais novo):

1. **Configurações > Sobre o telefone:** toque 7 vezes em "Número da versão". Isso liga as Opções do desenvolvedor.
2. **Opções do desenvolvedor > Depuração por Wi-Fi:** ligue. Precisa estar num Wi-Fi.
3. Toque em **"Parear dispositivo com código"**. Aparecem um IP:PORTA e um código de 6 dígitos. Com a tela dividida
   (o Termux de um lado), rode `gemini-code adb parear 127.0.0.1:PORTA CODIGO`.
4. Na tela "Depuração por Wi-Fi" aparece outro IP:PORTA, o de conectar. Rode `gemini-code adb conectar 127.0.0.1:PORTA`.
5. Pronto: `gemini-code protecao`.

Falta o adb? Rode `pkg install android-tools`. A depuração por Wi-Fi desliga sozinha quando você troca de rede. Aí é só
repetir o passo 4.

## Emergência: tela preta, celular mexendo sozinho, bloqueado

```bash
gemini-code protecao socorro
```

O socorro mostra os apps em **PERIGO** e pergunta uma vez. Com o seu "sim", ele neutraliza todos de uma vez:

- tira a acessibilidade (o app não consegue mais "apertar" nada nem fechar as Configurações);
- tira a sobreposição (a tela preta some);
- tira o acesso às notificações e ao teclado;
- para o app e o desativa.

Se algum app for administrador do aparelho, o socorro abre a tela certa para você desmarcar. Depois, desinstale com
`gemini-code protecao remover PACOTE`.

**Sem o adb ligado**, o caminho é o **modo de segurança**. Ele liga o celular só com os apps de fábrica:

1. Segure o botão de desligar.
2. Toque e **segure** em "Desligar" até aparecer "Reiniciar no modo de segurança". Em alguns celulares, é preciso ligar
   segurando o volume para baixo.
3. Lá dentro, tire o administrador: Configurações > Segurança > Apps de administração do dispositivo.
4. Desinstale o app em Configurações > Apps e reinicie normalmente.

**Se você digitou a senha do banco, passou um código ou viu um PIX que não fez**, isso vem antes de tudo:

- Ligue AGORA para o banco, no número de trás do cartão, e peça o bloqueio. No PIX, peça o **MED**, o mecanismo de
  devolução.
- Troque a senha do e-mail e do banco **em outro aparelho** e ligue a verificação em duas etapas.
- Faça um boletim de ocorrência. Dá para fazer pela delegacia online do seu estado.

## O relatório

```bash
gemini-code protecao
```

O relatório olha três partes e dá uma nota de 0 a 100. Cada PERIGO tira 25 pontos e cada ATENÇÃO tira 8.

| Parte | O que olha |
|---|---|
| **Aparelho** | a data da atualização de segurança, o bootloader, o root, se o sistema é de teste, a senha de bloqueio, a criptografia, a depuração e o Play Protect |
| **Apps** | quem tem poderes perigosos, de onde veio e se esconde o ícone |
| **Rede, Wi-Fi e DNS** | a senha do Wi-Fi, o WPS, alguém no meio, o portal de login, alguém imitando o roteador, VPN e DNS |

A nota só conta o que deu para ver. Não é um antivírus nem uma garantia.

## Os apps

```bash
gemini-code protecao apps            # os que merecem atenção (--todos: todos os que você instalou)
gemini-code protecao app PACOTE      # um app em detalhe: de onde veio, quem abriu a instalação, permissões
gemini-code protecao apk PACOTE      # o APK do app por dentro, pela engenharia reversa (sem executar)
```

Os golpes usam estes poderes:

| Poder | O que deixa o app fazer |
|---|---|
| **cobrir a tela** (sobreposição) | desenhar por cima de tudo: a tela preta, a tela falsa do banco |
| **controlar a tela** (acessibilidade) | ver e tocar por você; é o controle remoto dos golpes |
| **administrador** | bloquear a tela, trocar a senha, apagar o celular e impedir a desinstalação |
| **ler notificações / SMS** | ler os códigos de confirmação que chegam |
| **teclado em uso** | ver tudo o que você digita |
| **VPN sempre ativa** | ver para onde vai todo o tráfego |
| **gravar a tela** | transmitir a tela sem perguntar |

O nível de um app junta os poderes e a origem:

- **Acessibilidade e sobreposição juntas** num app instalado por arquivo é **PERIGO**: é o jeito dos golpes de banco.
- **O mesmo app vindo da Play Store** fica em **ATENÇÃO**. Gerenciadores de senha usam os dois.
- **Apps de acesso remoto** (AnyDesk, TeamViewer, RustDesk, AirDroid) ficam em **ATENÇÃO**. O golpe da "falsa central
  do banco" manda instalar um deles, e banco nenhum pede isso.
- **Apps de fábrica** só aparecem como informação. O normal é eles terem poderes, e não dá para desinstalá-los.

Os comandos que mudam um app:

```bash
gemini-code protecao neutralizar PACOTE   # tira os poderes e para o app NA HORA (pergunta antes)
gemini-code protecao remover PACOTE       # neutraliza e desinstala (pergunta antes)
gemini-code protecao reativar PACOTE      # liga de novo (os poderes NÃO voltam sozinhos)
gemini-code protecao confiar PACOTE       # é seu e você confia: some dos avisos e da vigilância
```

- **Neutralizar** tira primeiro a acessibilidade. Sem ela, o golpe não consegue mais se defender.
- **Se o app é o teclado em uso,** o neutralizar troca para outro teclado antes. Você nunca fica sem teclado.
- **Se o app é a VPN com "bloquear sem VPN",** o neutralizar desliga o bloqueio antes. Você nunca fica sem internet.
- **Nada disso vale para o Termux nem para apps de fábrica.**

## A vigilância: tirar na hora

```bash
termux-wake-lock                            # para o Android não parar o Termux
gemini-code protecao vigiar                 # avisa (notificação) quem ganhar poderes perigosos
gemini-code protecao vigiar --agir          # e NEUTRALIZA sozinha, sem perguntar na hora
```

A cada 30 segundos (`--intervalo` vai de 10 a 3600), a vigilância lê os apps e compara com a leitura anterior.

- **Sem `--agir`:** um app novo, ou que ganhou acessibilidade, sobreposição, administrador, leitura de notificações,
  teclado ou VPN, gera uma notificação com o comando para neutralizar.
- **Com `--agir`:** a vigilância pergunta uma vez, ao ligar. Depois, ela mesma neutraliza o app que **ganhar** poderes
  perigosos enquanto ela roda, mas só se ele vier **de fora de uma loja**. A notificação traz o comando para desfazer.
- **O que a vigilância nunca faz sozinha:** desinstalar; mexer nos apps que já estavam ali quando ela começou (para
  esses, use o `socorro`); mexer em apps da loja (esses só geram aviso); mexer nos que você marcou como confiáveis.

**Se o adb cair** (troca de rede), ela avisa uma vez e continua tentando. Reconecte com
`gemini-code adb conectar 127.0.0.1:PORTA`.

## Web sem anúncios e sem +18

```bash
gemini-code protecao dns                  # o estado e os filtros
gemini-code protecao dns familia          # anúncios, +18 e golpes, com a Busca Segura
gemini-code protecao dns desligar         # volta ao automático
```

| Filtro | Serviço | O que bloqueia |
|---|---|---|
| `familia` | AdGuard DNS Família | anúncios, rastreadores, golpes e conteúdo adulto; liga a Busca Segura do Google e do Bing e o modo restrito do YouTube |
| `anuncios` | AdGuard DNS | anúncios, rastreadores, golpes e vírus conhecidos |
| `adulto` | Cloudflare para Famílias | conteúdo adulto e vírus (não bloqueia anúncios) |
| `rigoroso` | CleanBrowsing Família | conteúdo adulto, sites para burlar filtros (proxies e VPNs) e sites mistos; Busca Segura |
| `seguranca` | Cloudflare | só vírus e golpes conhecidos |
| `quad9` | Quad9 | só vírus e golpes conhecidos (fundação sem fins lucrativos) |
| `privado` | Cloudflare 1.1.1.1 | nada: só criptografa o DNS |

Com `--host NOME`, o filtro pode ser outro, como o endereço do seu NextDNS.

**Como funciona:** todo site começa com a pergunta "qual o endereço deste nome?". Com o DNS privado, o celular inteiro
faz essa pergunta ao serviço de filtro, de forma criptografada. Isso vale para o Chrome, os apps e os jogos. Os
endereços de anúncio e de conteúdo adulto deixam de ser achados. E a rede (o Wi-Fi, a operadora) deixa de ver que
sites você abre.

**Para nunca ficar sem internet:**

1. Antes de ligar, o comando testa se esta rede deixa usar o filtro (a porta 853). Algumas bloqueiam.
2. Depois de ligar, ele espera o Android confirmar que o filtro responde e abre um site no celular.
3. Se o filtro não funcionar, ele volta sozinho ao que era antes.
4. Nos filtros de anúncio, ele também confere que um endereço de anúncio conhecido deixou de abrir.

**Sem o adb**, o comando testa a rede e mostra o caminho para ligar à mão: Configurações > Rede e internet (ou
"Conexões") > DNS privado > "Nome do host do provedor de DNS privado". O caminho exato de Samsung e Xiaomi também sai.

**Limites:**

- Anúncios que vêm do mesmo endereço do conteúdo continuam. É o caso dos vídeos do YouTube e de alguns apps.
- Quem quiser burlar pode trocar o DNS nas configurações ou usar uma VPN. Para criança, junte com o Google Family Link.
- No Chrome, deixe o "Usar DNS seguro" no padrão. Assim ele segue o filtro do celular.

## Wi-Fi e VPN

```bash
gemini-code protecao rede                 # a rede de agora
gemini-code protecao rede --aparelhos     # e os aparelhos vistos nela
gemini-code protecao vpn                  # se há VPN, e como ligar uma de confiança (--abrir abre a tela de VPN)
```

| O que olha | Como olha |
|---|---|
| **A senha do Wi-Fi** | aberta, WEP (quebra em minutos), OWE, WPA2, WPA3 ou de empresa |
| **O WPS do roteador** | o PIN do WPS é fácil de descobrir |
| **Portal de login** | o teste do próprio Android, a página `generate_204` |
| **Alguém no meio das conexões com cadeado** | o certificado de sites conhecidos não confere |
| **Relógio** | certificados "vencidos" quase sempre são o relógio do celular errado |
| **Alguém imitando o roteador** | outro aparelho com o mesmo endereço físico do roteador (ataque de ARP); um repetidor de sinal também faz isso, e o aviso diz |
| **VPN e DNS** | se há VPN ligada e se o DNS é criptografado |

Nada é varrido. A proteção usa só o que o próprio celular já sabe, e os testes de conexão vão para endereços fixos do
Google e da Cloudflare.

**Sobre a VPN:** o Android só cria uma VPN por meio de um app de VPN. Escolha um de empresa conhecida que não guarde
registros, como o Proton VPN (tem plano grátis) ou o app 1.1.1.1 (WARP) da Cloudflare. Evite VPN grátis
desconhecida: algumas vendem o que você faz. Depois, ligue no app: Configurações > Rede > VPN > a engrenagem do app >
"VPN sempre ativa" e "Bloquear conexões sem VPN".

## Golpes: link, mensagem e senha

```bash
gemini-code protecao link "https://itau-seguranca.com/login"
gemini-code protecao mensagem "Oi mãe, troquei de número..."
termux-clipboard-get | gemini-code protecao mensagem      # a mensagem que você copiou
gemini-code protecao senha                                # forte? vazou? (digitada sem aparecer)
gemini-code protecao senha gerar --copiar                 # uma senha nova, forte de verdade
gemini-code protecao dicas
```

O **link** nunca é aberto. O comando vê:

- o site de verdade (o que vem antes de um "@" é enfeite);
- letras de outro alfabeto que imitam as nossas;
- o nome de um banco ou do governo num endereço que não é deles;
- números no lugar de letras ("1tau", "g00gle");
- nomes quase iguais aos de uma marca;
- encurtadores, terminações muito usadas em golpes, IP no lugar do nome, APK para baixar e hospedagens em que qualquer
  um publica.

Ele também pergunta à lista de sites perigosos da Cloudflare. Só o nome do site vai, como numa consulta de DNS comum.
Para não perguntar: `--sem-consulta`.

A **mensagem** é comparada com os golpes mais comuns no Brasil: falso parente ("troquei de número"), pedido de código,
falsa central do banco, instalar app ou compartilhar a tela, taxa de entrega, prêmio, CPF bloqueado, tarefa paga,
boleto "atualizado", pedido de segredo e pressa. Os links da mensagem também são conferidos.

A **senha** é digitada sem aparecer e nunca vai inteira para a internet. Para saber se ela vazou, vale o
"k-anonimato" do Have I Been Pwned: só os 5 primeiros caracteres do código (SHA-1) da senha são enviados, e a
comparação é feita no celular. A força leva em conta as senhas mais usadas no Brasil, os enfeites que não protegem
("Flamengo@2024"), as datas e as sequências.

Nenhuma dessas funções diz "é golpe" ou "é seguro" com certeza. Elas mostram os sinais.

## O guardião: conversando, pelo chat, pela voz ou pelo site

```bash
gemini-code protecao aliado                      # cria o aliado "guardiao"
gemini-code site --aliado guardiao --abrir       # pelo site (ou: gemini-code aliados chat guardiao)
```

Peça do jeito que falaria:

- "meu celular está com a tela preta"
- "isso é golpe?" (cole a mensagem)
- "esse link é seguro?"
- "bloqueia anúncios e +18"
- "esse Wi-Fi é seguro?"

Ele usa a ferramenta `protecao` e pergunta antes de mudar qualquer coisa. Neutralizar e remover perguntam **sempre**,
nem uma regra "permitir" dispensa. Ele nunca pede a sua senha: para conferir uma, ele manda usar o comando do terminal.
E ele protege só o que é seu: não ajuda a espionar, controlar ou invadir o celular, a conta ou o Wi-Fi de outra pessoa.

## Limites

- **Não testado num celular de verdade.** Os testes usam um Android de mentira, que responde como o `pm`, o `appops`,
  o `settings`, o `dumpsys`, o `cmd wifi`, o `ip` e o `ping`. As saídas foram montadas a partir do formato do Android,
  e um fabricante pode escrever diferente.
- **Não é um antivírus.** A proteção olha os poderes e a origem. Um golpe sem poderes especiais, ou instalado pela
  Play Store, pode passar como "atenção" ou "ok".
- **Sem o adb, vê pouco:** só o que o Termux consegue sozinho (o sistema, o Wi-Fi pelo Termux:API e os testes de
  conexão).
- **Celular com root:** um app com root passa por cima de tudo isso.
- **O DNS não bloqueia tudo:** veja os limites acima.

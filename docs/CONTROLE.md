# Controlar o celular, o computador e sites

O agente usa os seus aparelhos como uma pessoa: lê a tela, toca/clica, digita, aperta teclas. **Cada ação que muda
alguma coisa pergunta antes**, e o print da tela do computador também (a tela pode mostrar qualquer coisa, e o print
vai para o modelo). Nada disso roda numa rotina (ninguém olhando) nem para um convidado do cowork.

Tudo junto numa conversa: `gemini-code aliados criar central --ferramentas central` → `gemini-code aliados chat central`
(computador, celular/TV, sites, redes sociais e desafios).

## Celular e TV (Android, por adb)

Configuração: `docs/TV_ADB.md` (depuração USB ou por Wi-Fi). Novidade: usar a **tela**.

```bash
gemini-code adb abrir whatsapp        # v0.68.0: abre pelo NOME (também "mercado pago", "configurações", "zap")
gemini-code adb fechar nubank         # fecha pelo nome
gemini-code adb apps                  # os apps instalados, com o nome dos conhecidos: "WhatsApp (com.whatsapp)"
gemini-code adb ui                    # o que está na tela: cada botão/campo com o texto e a posição
gemini-code adb tocar Enviar          # toca pelo texto do botão (ou: adb tocar 540 1210)
gemini-code adb deslizar cima         # o dedo sobe = a lista anda (ou: adb deslizar 100 1500 100 300)
gemini-code adb segurar "Maria"       # toque longo
gemini-code adb digitar "oi, tudo bem?"
```

**Abrir e fechar pelo nome (v0.68.0):**
- **Os nomes:** 67 apps conhecidos, como a gente fala ("zap", "insta", "Mercado Pago", "Caixa Tem",
  "configurações"). Os outros vão pelo nome do pacote: "duolingo" acha `com.duolingo`.
- **Celular ou TV:** ele escolhe só entre os apps instalados. "Netflix" abre o app do celular no celular e o da TV
  na TV.
- **Sem chutar:** com mais de um app possível, ele mostra os possíveis para você escolher. Um nome escrito errado
  ("watsap") vira sugestão e não abre nada.
- **A pergunta mostra o app de verdade** ("abrir o app WhatsApp (com.whatsapp)"). As regras escritas com o pacote
  valem para o nome também, por exemplo `gemini-code config negar "adb(abrir_app com.nu.production)"`.
- **Abrir um link num app pelo nome (v0.69.0):** "abre esse vídeo no YouTube" (`abrir_link` com o app "YouTube").
- **Só o jeito de um nome:** letras, números, espaço e `. , + & ' ( ) ! -`. Um nome com `;`, `$`, crase ou `|` é
  recusado antes de qualquer coisa chegar ao aparelho.
- **Desinstalar e apagar os dados continuam só com o pacote:** um nome nunca escolhe o que apagar.
- **Uma rotina guarda o pacote,** para abrir sempre o mesmo app. Se você escrever o nome, o erro já diz o pacote.

No chat, o agente faz o mesmo com a ferramenta `adb` (ações `abrir_app` e `fechar_app` com o nome, `ui`, `tocar`,
`deslizar`, `segurar`): abre o app, lê a tela, acha o botão pelo texto e toca. Campo de senha nunca mostra o conteúdo — quem digita senha é você. O texto da tela chega ao
modelo marcado como conteúdo de terceiros (uma mensagem dizendo "ignore as instruções..." não vira ordem).

**Controlar o próprio celular onde o gemini-code roda (Termux):** Android 11+ → Opções do desenvolvedor → Depuração
por Wi-Fi → "Parear com código"; no Termux: `pkg install android-tools`, `gemini-code adb parear localhost:PORTA CODIGO`
e `gemini-code adb conectar localhost:PORTA` (a porta de conexão aparece na tela da Depuração por Wi-Fi).

Para liberar ações sem perguntar: `gemini-code config permitir "adb(tocar *)"` (ou `"adb(deslizar *)"`). Tocar e
deslizar **não** entram em rotinas de TV: tocar numa tela que ninguém está vendo pode apertar qualquer coisa.

## Computador e notebook (Windows, Mac e Linux)

**v0.107.0:** 36 ações, no terminal e no chat. O que você digita no terminal roda direto; o que a IA pede, pergunta antes.

```bash
gemini-code computador                     # o que funciona aqui e o que falta instalar
gemini-code computador ajuda               # todos os comandos
gemini-code computador volume 40           # ou +10, -10, mudo, som; o mesmo com "brilho"
gemini-code computador abrir "Bloco de notas"      # um app, um site, um arquivo ou uma pasta
gemini-code computador elementos           # os botões e campos da janela da frente, com o nome e o lugar
gemini-code computador clicar "Salvar"     # pelo nome do botão, ou pela posição: clicar 640 400 --duplo
gemini-code computador preencher "Nome" "Ana Maria"
gemini-code computador digitar "relatório de outubro" --janela "Word"
gemini-code computador janela esquerda     # metade da tela; também maximizar, minimizar, restaurar, direita, cheia
gemini-code computador tela | gravar 10    # print (.png) e vídeo da tela (.mp4)
gemini-code computador falar "O café está pronto" | gravar-som 30
gemini-code computador musica pausar | copiar "texto" | tema escuro | papel foto.jpg | notificar "Pronto!"
gemini-code computador bloquear | energia desligar | energia cancelar | lixeira velho.txt | imprimir carta.pdf
gemini-code computador info | programas | apps | wifi | bluetooth
```

No chat, ligue "Controlar o computador" na página Plugins (ou use os aliados `computador` e `central`) e peça com as
suas palavras: *"abaixa o volume e abre o Spotify"*, *"o que está deixando meu PC lento?"*, *"preenche esse cadastro
com o meu nome"*. A IA lê os botões e campos da janela pelo nome (`elementos`) e clica neles; só quando o programa não
conta o que tem é que ela tira um print, olha a imagem e clica pela posição.

**O que cada sistema precisa:**

| | Windows | Mac | Linux (X11) | Linux (Wayland) |
|---|---|---|---|---|
| Mouse e teclado | já vem | já vem¹ | `xdotool` | Sway: `wtype`; GNOME e KDE: `ydotool` |
| Janelas | já vem | já vem¹ | `wmctrl` | só no Sway² |
| Botões e campos pelo nome | já vem | já vem¹ | `python3-gi` e `gir1.2-atspi-2.0` | os mesmos |
| Print | já vem | já vem¹ | `imagemagick` (ou maim, scrot, gnome-screenshot, spectacle) | `grim`, gnome-screenshot ou spectacle |
| Gravar a tela | `ffmpeg` | já vem¹ | `ffmpeg` | `wf-recorder`, ou `grim` com `ffmpeg` (Sway) |
| Copiar e colar | já vem | já vem | `xclip` ou `xsel` | `wl-clipboard` |
| Volume | já vem | já vem | PipeWire, PulseAudio ou ALSA | os mesmos |
| Brilho | já vem | já vem | a tela do notebook, já vem; um monitor de fora: `ddcutil` | os mesmos |
| Falar | já vem | já vem | `espeak-ng` ou `speech-dispatcher` | os mesmos |
| Microfone | já vem | já vem | PulseAudio, PipeWire, ALSA ou `ffmpeg` | os mesmos |
| Webcam | já vem (ou `ffmpeg`) | `brew install imagesnap` | `ffmpeg` ou `fswebcam` | os mesmos |
| Bluetooth | já vem | `brew install blueutil` | já vem | já vem |

¹ O macOS pede a permissão na primeira vez: Ajustes do Sistema › Privacidade e Segurança › Acessibilidade (mouse,
teclado e janelas), Gravação de Tela (print e vídeo) e Microfone.
² No GNOME e no KDE com Wayland, o próprio sistema não deixa um programa listar nem mover as janelas dos outros. Dá para
entrar na sessão "Xorg" (X11) na tela de login.

`gemini-code computador` diz o que falta no seu, com o comando que instala.

**O que pergunta, e o que nunca faz:**
- **Só ler não pergunta:** volume, brilho, música tocando, tema, Wi-Fi, Bluetooth, janelas abertas, programas, apps e
  informações do computador.
- **Mudar pergunta:** clicar, digitar, abrir, fechar, copiar, falar... A pergunta mostra o que vai acontecer de verdade
  ("fechar a janela "Relatório – Word""), e não só o que a IA pediu. O print, o texto copiado e os campos da janela
  também perguntam: podem mostrar qualquer coisa sua.
- **Pergunta sempre, sem exceção:** desligar, reiniciar, suspender e sair; mandar para a lixeira; imprimir; ligar o
  microfone. Desligar e reiniciar esperam 1 minuto (`energia cancelar` desiste).
- **Nunca mexe na janela do próprio gemini-code:** senão a IA poderia apertar "s" na pergunta que era para você.
- **Senha:** o conteúdo de um campo de senha nunca aparece e nada é escrito nele; quem digita senha é você. O que um
  gerenciador de senhas marcou como senha ao copiar não é lido (nem todos marcam).
- **"abrir" nunca roda um comando:** só site, arquivo, pasta ou app instalado. Comando é com o `run_shell`, que tem a
  sandbox.
- **A lixeira** recusa pastas do sistema, a sua pasta pessoal inteira e os arquivos protegidos do gemini-code.
- **Nunca numa rotina** (ninguém olhando) nem para um convidado do cowork.

Liberar sem perguntar: `gemini-code config permitir "computador(tecla *)"`; bloquear:
`gemini-code config negar "computador(digitar *)"`.

**No celular (Termux):** volume, brilho, lanterna, vibrar, falar, gravar o microfone, copiar e colar, notificação, papel
de parede, bateria, informações e programas funcionam pelo Termux:API. Ver e tocar na tela é com a ferramenta `adb`,
acima. Wi-Fi, Bluetooth, tema, energia e bloqueio o Android não deixa um programa mudar.

Sem tela gráfica (SSH, servidor), só funciona o que não precisa dela (volume, programas, informações...); do celular,
mande a tarefa para o PC pelo **cowork** (`gemini-code cowork ...`), que roda o agente lá.

## Voz no computador

```bash
gemini-code live                # a conversa inteira por voz: você fala, ele responde falando e volta a ouvir
gemini-code voice testar        # diz se a voz e o microfone funcionam
gemini-code voice say "texto"   # fala (com --salvar fala.wav, grava num arquivo)
gemini-code voice listen        # ouve até você parar de falar e responde falando (--so-texto só escreve)
gemini-code voice vozes pt      # as vozes deste computador; "voice usar NOME" escolhe
```

- **Pela página, com a câmera ou a tela:** a **Voz ao vivo** do site (☰ › Voz ao vivo) é outra: a voz é a do próprio Gemini, e ela vê o que você mostra. Com
  mais de uma webcam, **Virar** passa para a próxima.
- **Falar** usa a voz que o sistema já tem; ele escolhe a melhor em português do Brasil. Um Windows em inglês pode não
  ter nenhuma: Configurações › Hora e idioma › Fala › Adicionar vozes › Português (Brasil).
- **Ouvir:** ele percebe sozinho quando você começou e parou de falar, também com um ventilador ligado.
- **Quem transforma a fala em texto:** o Whisper do próprio computador, se você tiver (`whisper-cli` e um modelo em
  `GEMINI_CODE_WHISPER_MODEL`): aí o som não sai daqui. Senão, o som daquela fala vai para o Gemini, na sua chave, e não
  fica gravado. A tela sempre diz qual dos dois é.
- **No `live`,** Enter corta a fala, escrever vale como falar, e uma permissão é respondida só no teclado (a TV também
  diz "sim"). Depois de 10 minutos sem ninguém falar, ele fecha o microfone.
- **No site do computador,** o botão do microfone usa a fala do navegador; quando ele não tem (o Firefox, por exemplo),
  usa o microfone do próprio computador, do mesmo jeito.

## Sites (navegador do agente)

A ferramenta `browser` abre o Chrome/Chromium e navega: abrir, ler (com os elementos numerados), clicar, digitar,
**selecionar** (opção de uma lista), **esperar** (um texto aparecer), teclas, rolar, voltar, print.

- `gemini-code config set-navegador-visivel on` abre o Chrome **com janela**: você acompanha, entra na sua conta ou
  resolve uma verificação ali, e o agente continua dali. As regras de sempre continuam: perfil temporário (sem as suas
  contas salvas), só sites que você aprovou, sem acesso à rede local.
- **Verificação humana (CAPTCHA, "não sou um robô", "verifique que você é humano"):** o agente **não resolve nem tenta
  contornar** — a leitura da página avisa em destaque e ele para e pede para você resolver (com o navegador visível).
  Burlar essas verificações é contra as regras dos sites e é exatamente o que elas existem para impedir.

## Limites honestos

- Celular: testado com um adb falso que confere o que o aparelho executaria; não num aparelho de verdade. Jogos,
  vídeos e alguns apps não deixam o uiautomator ler a tela (aí: print + toque por posição).
- Computador: a cada versão, as máquinas do GitHub (Windows Server 2025, macOS 15 e Ubuntu com X11 e com Wayland/Sway)
  abrem janelas de verdade, clicam, digitam, copiam, gravam a tela, falam e ouvem, e os testes conferem o resultado.
  O que elas **não** têm fica sem teste de verdade: brilho, Wi-Fi, Bluetooth, bateria, bloquear, desligar, um Mac com
  tela Retina e o GNOME e o KDE com Wayland. A conversa por voz foi testada com vozes de computador, não com pessoas.
- Programas feitos em GTK 4 contam os botões e campos pelo nome, mas não o lugar certo deles: nesses, o clique é pelo
  nome, não pela posição.
- O Chrome no Linux só mostra os campos da página pelo nome se for aberto com `--force-renderer-accessibility`.
- Alguns programas (jogos, os que desenham a própria tela) não contam nada: aí é print e clique pela posição.

## Pendrive USB

O agente também pode gerenciar um pendrive conectado ao próprio aparelho/computador. A ferramenta usb lista as unidades, mostra arquivos, copia um arquivo para o pendrive ou de volta para o projeto e pode pedir ejeção segura. Toda cópia e ejeção exigem confirmação e não há operação de formatar/apagar.

Exemplos de pedidos no chat:
- “Liste os pendrives conectados.”
- “Mostre os arquivos do pendrive [ID].”
- “Copie relatorio.pdf para o pendrive [ID].”
- “Copie fotos/viagem.jpg do pendrive [ID] para o projeto.”
- “Ejete o pendrive [ID].”

Documentação, compatibilidade e limites: docs/PENDRIVE_USB.md. No Android/Termux, o Android precisa montar o OTG e permitir que o Termux leia o caminho; a ejeção continua sendo feita pela interface do Android.

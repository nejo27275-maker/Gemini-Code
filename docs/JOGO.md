# Video game: RetroArch, controle no Android e ligar pela rede (v0.55.0)

O agente controla o video game pelo que cada aparelho oferece de verdade. São três coisas:

| O quê | Onde funciona | Como |
|---|---|---|
| **RetroArch** (o emulador) | TV box, PC, celular, console com RetroArch | Os comandos de rede do próprio RetroArch |
| **Botões de um controle** | Aparelho Android (celular, TV, TV box) | Pelo adb |
| **Ligar pela rede** | PC e aparelhos com Wake-on-LAN | O "pacote mágico" padrão |

**O que não dá:** PlayStation, Xbox e Switch não têm um jeito aberto de receber comandos pela rede. O gemini-code não
finge ser o app deles nem usa a sua conta. Para esses, o agente diz que não dá.

## RetroArch

1. No RetroArch, ligue **Configurações › Rede › Comandos de Rede** (em inglês: Settings › Network › Network Commands).
2. Diga onde ele está (o IP do aparelho na sua rede):

```bash
gemini-code jogo retroarch endereco 192.168.0.50
gemini-code jogo status
gemini-code jogo retroarch pausar
gemini-code jogo retroarch salvar
gemini-code jogo retroarch mensagem "Hora do jantar"
```

- **Comandos:** `pausar`, `continuar`, `salvar`, `carregar`, `slot_mais`, `slot_menos`, `reiniciar`, `rapido`, `lento`,
  `quadro`, `print`, `mudo`, `volume+`, `volume-`, `menu`, `tela_cheia`, `fechar_jogo`, `sair`, `disco_ejetar`,
  `disco_proximo`, `disco_anterior` e `mensagem`.
- **"Pausar" não despausa:** o comando do RetroArch é um liga/desliga. O gemini-code olha o estado antes, então pedir
  "pausar" duas vezes deixa o jogo pausado.
- **Não finge que mandou:** antes de cada comando ele confere se o RetroArch responde. Sem resposta, o aviso diz como
  ligar os comandos de rede.
- **No mesmo celular:** o Android pausa o RetroArch quando ele sai da frente, e aí ele para de ouvir. Funciona com a
  tela dividida. O uso mais útil é o RetroArch em **outro** aparelho (a TV box, o PC), com o celular de controle por voz.

## Botões de um controle (Android)

```bash
gemini-code jogo controle baixo baixo a
gemini-code jogo controle start --alvo 192.168.0.30:5555
gemini-code jogo controle a --segurar
gemini-code jogo controle direita a --repetir 3 --pausa 300
```

- **Botões:** `a`, `b`, `x`, `y`, `l1`, `r1`, `l2`, `r2`, `l3`, `r3`, `start`, `select`, `home`, `cima`, `baixo`,
  `esquerda`, `direita`, `centro`. Também valem `lb`/`rb`/`lt`/`rt` e `cruz`/`bola`/`quadrado`/`triangulo`.
- **Precisa do adb conectado** ao aparelho (veja `docs/CONTROLE.md` e `docs/TV_ADB.md`).
- **Para quê serve:** menus e comandos simples. Cada botão leva uma fração de segundo, então não dá para jogar em
  tempo real, e os analógicos não existem por este caminho.
- **Jogo de toque:** use `gemini-code adb tocar` e `gemini-code adb deslizar`. Para abrir um jogo: `gemini-code adb abrir PACOTE`.

## Ligar pela rede

```bash
gemini-code jogo aparelho add pc-gamer AA:BB:CC:DD:EE:FF
gemini-code jogo ligar pc-gamer
gemini-code jogo aparelho listar
```

- **O MAC** fica nas configurações de rede do aparelho.
- **O aparelho precisa aceitar:** Wake-on-LAN ligado na BIOS ou no sistema. Por cabo funciona melhor que por Wi-Fi.
- **Sem resposta:** o pacote é enviado, mas não há como saber daqui se o aparelho ligou.

## No chat e no site

A ferramenta `jogo` é **sob demanda**: quem a usa é um aliado. O "gamer" já vem pronto:

```bash
gemini-code jogo aliado                          # cria o aliado "gamer"
gemini-code site --aliado gamer --voz --abrir    # a esfera, para falar sem as mãos
```

Num aliado seu: `--ferramentas jogo` (o preset "central" tem o video game, o telefone e o resto).

Daí é só falar: "pausa o jogo", "salva", "o que está rodando?", "liga o PC".

## Segurança

- **Os endereços são seus:** o IP do RetroArch e os aparelhos de ligar ficam no config, que o agente não grava. O
  modelo de IA não escolhe para onde os pacotes vão. Só valem IPs da própria rede (`192.168.x`, `10.x`, `172.16-31.x`)
  ou deste aparelho.
- **Perguntas:** cada comando pergunta antes (uma regra como `jogo(retroarch pausar)` no `permitir` dispensa). O que
  perde o que não foi salvo (carregar estado, reiniciar, fechar) pergunta **sempre**.
- **Sem ninguém olhando:** numa rotina agendada, o agente não mexe no video game. Um convidado do cowork também não.
- **O nome do jogo** vem do arquivo do jogo: é tratado como informação, nunca como instrução.

## Limites honestos

- **Testado** com um RetroArch de mentira (um servidor UDP de verdade que fala o mesmo protocolo), com um `adb` de
  mentira que anota os argumentos, e com o pacote mágico recebido por um socket de verdade e conferido byte a byte.
- **Não testado** com um RetroArch, um aparelho Android e um PC de verdade.

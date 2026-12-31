# Telefone: WhatsApp, ligação, SMS e e-mail (v0.55.0)

O agente deixa a mensagem ou a ligação **pronta** no app, e quem envia é você, com um toque. Para a ligação e o SMS
existe também o modo **direto** (só no celular), que sai na hora e sempre pergunta antes.

## Usar

```bash
gemini-code telefone whatsapp "11 91234-5678" "Chego em 10 minutos"
gemini-code telefone whatsapp --contato "Mãe" "Te amo"
gemini-code telefone ligar "11 91234-5678"            # abre o discador
gemini-code telefone ligar "11 91234-5678" --direto   # liga na hora (celular; pergunta antes)
gemini-code telefone sms "11 91234-5678" "Cheguei"    # abre o app de mensagens com o texto
gemini-code telefone email ana@exemplo.com "Assunto" "Texto do e-mail"
gemini-code telefone contatos João
gemini-code telefone compartilhar foto.jpg            # a folha de compartilhar do Android, com o arquivo (v0.115.0)
gemini-code telefone compartilhar "Chego às 8"        # ou com um texto
```

No chat ou no site, a ferramenta `telefone` é **sob demanda**: quem a usa é um aliado. A "secretaria" já vem pronta:

```bash
gemini-code telefone aliado                    # cria a aliada "secretaria"
gemini-code site --aliado secretaria --abrir   # ou escolha "secretaria" no topo do site
```

Num aliado seu: `--ferramentas telefone` (o preset "central" tem o telefone, o video game e o resto).

Daí é só pedir: "manda um WhatsApp para a Mãe dizendo que eu chego às 8", "liga para o 11 91234-5678".

**Desde a v0.68.0, a secretaria também lê o Google:** "o que eu tenho amanhã?", "tenho e-mail do banco?", "marca
dentista dia 25 às 15h" (o Google Agenda abre preenchido, e você salva). Conectar o Google: `docs/GOOGLE.md`. Se ela
foi criada antes, rode `gemini-code aliados editar secretaria --ferramentas secretaria`.

## O que cada um faz

| Pedido | O que acontece | Quem conclui |
|---|---|---|
| **WhatsApp** | Abre a conversa do número (ou do contato) com a mensagem já escrita. | Você toca em enviar. |
| **Ligar** | Abre o discador com o número. | Você toca em ligar. |
| **Ligar direto** | A chamada começa na hora, pelo Termux:API. | Pergunta antes, sempre. |
| **SMS** | Abre o app de mensagens com o texto. | Você toca em enviar. |
| **SMS direto** | Envia na hora, pelo Termux:API. | Pergunta antes, sempre. |
| **E-mail** | Abre o app de e-mail preenchido. | Você toca em enviar. |
| **Contatos** | Procura um nome na agenda do celular. | Pergunta antes de mostrar ao modelo. |
| **Compartilhar** | Abre a folha de compartilhar com a foto, o vídeo, o documento ou o texto. | Você escolhe o app e envia. |

- **No site, o app abre pelo seu toque:** aparece um botão na conversa ("Abrir o WhatsApp", "Abrir o discador"...),
  com o destino e a mensagem embaixo. No Android 10 em diante, um app em segundo plano não pode abrir outro app: com o
  site aberto no Chrome, o Termux não conseguiria abrir o WhatsApp. O seu toque no botão abre, e já vale como o "sim".
  No terminal (o Termux na frente), o app abre direto, depois da pergunta.
- **Por que o WhatsApp não envia sozinho:** o WhatsApp não oferece um jeito oficial de um programa enviar pela conta de
  uma pessoa. O que ele oferece é o link que abre a conversa com o texto pronto, e é esse que o gemini-code usa. Ele
  não finge ser o app nem aperta o botão por você.
- **Chamada de voz pelo WhatsApp:** não existe link para isso. O agente abre a conversa e você toca no telefone.
- **Foto e vídeo no WhatsApp (v0.115.0):** o link do WhatsApp só leva texto. "Manda este vídeo no WhatsApp" abre a folha de compartilhar do
  Android: você escolhe o WhatsApp, a conversa e envia. No site e no app, a foto, o vídeo e o áudio já têm o botão **Compartilhar**. Arquivos
  com chaves e senhas (`.env`, por exemplo) nunca saem por aqui. Um texto precisa do app Termux:API; um arquivo, só do Termux.

## Números e contatos

- **Número:** com DDD (`11 91234-5678`, `(11) 3333-4444`) ou com `+` e o código do país (`+351 912 345 678`).
- **Conferência:** um DDD que não existe é tratado como erro de digitação, e códigos com `*` ou `#` (os que desviam
  chamadas, por exemplo) nunca passam.
- **Emergência e 0800:** 190, 192, 193, 188 e os 0800 só abrem no discador, mesmo com `--direto`.
- **Contato pelo nome:** a agenda é lida no celular. Se só um contato combina, ele aparece na pergunta. Se vários
  combinam, a lista aparece para **você** escolher, e o modelo de IA só fica sabendo do escolhido. No site, digite o
  número da lista no campo "Outra resposta" do cartão.

## Segurança

- **Perguntas:** abrir um app pergunta antes (uma regra `telefone(whatsapp *)` no `permitir` dispensa essa pergunta). A
  ligação e o SMS diretos perguntam **sempre**: nenhuma regra nem configuração dispensa.
- **Sem ninguém olhando:** numa rotina agendada, o agente não manda mensagem nem liga. Um convidado do cowork também não.
- **O endereço do link é fixo** (`wa.me`, `tel:`, `sms:`, `mailto:`): do modelo vêm só o número, conferido, e o texto,
  codificado.
- **Termux:API:** os comandos (`termux-telephony-call`, `termux-sms-send`, `termux-contact-list`) têm prazo e só valem
  fora das pastas em que o agente grava.

## O que precisa (celular)

- O pacote e o app **Termux:API** (da mesma loja de onde veio o Termux), para os contatos e para o modo direto.
- **A versão da Play Store do Termux:API não liga nem manda SMS** (regra da loja). A do F-Droid faz as duas coisas.
  Quando o direto não funciona, o gemini-code abre o discador ou o app de mensagens no lugar.
- **Ligar direto no Android 10 em diante:** o app Termux:API precisa da permissão "Aparecer sobre outros apps"
  (Configurações do Android › Apps › Termux:API). Sem ela, o Android barra a chamada sem avisar. Por isso o agente diz
  "pedi ao celular para ligar" (e não "liguei"), e no site deixa também o botão do discador.
- No PC, os links abrem o WhatsApp Web, o programa de e-mail e o que o sistema tiver para `tel:`.

## Limites honestos

- **Testado** com um Termux:API de mentira (scripts no lugar dos comandos) e com o "abrir" anotado: os links exatos, as
  perguntas, a escolha do contato, o prazo e o pedido de permissão.
- **Não testado** num celular de verdade: o WhatsApp abrindo pelo link, a ligação e o SMS pelo Termux:API.

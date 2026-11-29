# Entrega v0.69.0 — "Meu dia", todas as agendas, o resumo da manhã e o fuso do Termux

## O Google (`src/google/servicos.js`)

- **`agendas`:** o `calendarList`.
  - Entram a principal e as marcadas (`selected`); as escondidas e apagadas, nunca.
  - Os ids passam por `AGENDA_ID_OK` e vão por `encodeURIComponent`.
  - Até `MAX_AGENDAS` (10), a principal primeiro.
- **`eventos`:**
  - junta todas as agendas, em ordem, cada evento com o nome da agenda dele;
  - uma agenda que falha vai para `falhas`, e só a principal falhando é erro;
  - sem a lista, só a principal, como antes;
  - `intervalo` (já em datas) é para a página pedir hoje e amanhã de uma vez;
  - o link do evento só fica se for do próprio Google (`LINK_EVENTO_OK`).
- **"hoje" é o dia inteiro.** `quandoDoEvento` diz os vários dias ("sex 20/11 a dom 22/11 (o dia todo)") e a noite
  virada. `passou` marca o que já terminou.
- **`situacaoDaTarefa`:** "atrasada" ou "hoje", pelo dia do aparelho. `textoDasTarefas` marca [ATRASADA] e [HOJE].
- **`resumoDoDia`:**
  - os compromissos que faltam (ou os de amanhã);
  - as tarefas que vencem até o dia;
  - o NÚMERO de e-mails não lidos: nenhum assunto, nenhum corpo;
  - cada parte que falha vira "não consegui ler: ...", e o primeiro motivo fica em `erro`;
  - o texto tem no máximo 480 caracteres.

## A página "Meu dia" (`/dia`, `/api/google/*`)

- **As rotas, sem IA:**
  - `estado`: nunca um token nem a chave secreta;
  - `dia`: hoje, amanhã, as tarefas e os e-mails, com o erro de cada parte em texto;
  - `evento`: só monta o link do Google Agenda, sem pedido nenhum ao Google;
  - `entrar`: o mesmo entrar do terminal, um por vez. Um segundo pedido devolve o mesmo endereço, e o endereço só
    volta se começar com o de autorizar do Google.
- **A página** (`dia.html`, `dia.css`, `dia.js`):
  - tudo por `textContent`;
  - os links passam por `linkGoogle` (Gmail, Google Agenda e a página de autorizar);
  - o "Conectar" mostra um link que a pessoa toca (nunca `window.open`) e espera a volta;
  - o compromisso novo usa os campos de data e hora do celular;
  - voltando de outra aba, a página atualiza.
- **Onde aparece:** o ☰ do chat, o manifesto do app (atalho "Meu dia"), o service worker, `gemini-code dia`, o
  Termux:Widget ("Gemini Meu dia") e o APK (`AbrirDia`, `versionCode` 69). O ícone (a folha do calendário com o
  visto) é desenhado em `src/site/icones.js`.

## O resumo da manhã (`src/automacoes`)

- **O nó `google`** ("Meu dia (Google)"):
  - os campos são o dia (hoje ou amanhã) e o que entra (agenda, tarefas, e-mails);
  - sem IA;
  - falha com o motivo quando nada deu certo, para ninguém receber um aviso vazio.
- **O modelo `resumo-dia`:** às 7h, `{{dia.texto}}` num "Avisar".
- **O editor:** o símbolo, as saídas, o padrão e o painel (o dia e as caixas do que entra).

## Abrir pelo nome (`src/appsAndroid.js`, `src/tools/adbTools.js`)

- **As palavras do começo saem:** "o", "a", "app", "aplicativo", "do", "da" ("o app do Nubank").
- **`NOME_OK`:** o jeito de um nome. O que não passa é recusado antes de qualquer pedido ao aparelho.
- **`abrir_link`** acha o app dele pelo nome.

## O fuso do Termux (`src/fusoHorario.js`)

- **Quando age:** só no Android, só quando o Node acha UTC e não há `TZ`.
- **O que faz:** lê `/system/bin/getprop persist.sys.timezone` (o caminho fixo, com prazo) e usa o fuso só se o
  `Intl` o aceitar.
- **Onde:** o `bin/gemini-code.js` chama antes de tudo.

## Testes

- `tests/meuDia.test.js` (13):
  - o fuso;
  - as agendas, os eventos juntos, a agenda que falha, as tarefas e o resumo;
  - o nó e o modelo, e o motor de ponta a ponta;
  - as rotas do site (a CSP, a chave, o conectar com o PKCE, o dia e o compromisso);
  - `google hoje`.
- `tests/diaNavegador.test.js` (2, num Chromium):
  - sem o app;
  - conectar pela página;
  - o dia e os links só do Google;
  - o assunto como texto;
  - o compromisso e o celular;
  - a entrada que acabou.
- `tests/fixtures/googleFalso.js`: o "Google" falso, agora usado pelos dois arquivos de teste do Google.
- `tests/appsAndroid.test.js` (13): as palavras vazias, as "injeções" e o `abrir_link` pelo nome.
- Ajustados: `tests/site.test.js` (a página nova) e `tests/design.test.js` (o oitavo ícone, a versão do APK e o
  atalho).

## Limites

- **O Google de verdade:** não foi testado contra ele. A rede deste ambiente não chega lá.
- **O fuso:** a correção não rodou num celular. O caminho do `getprop` é o do Android.
- **O APK:** não foi construído (o workflow do GitHub não roda por causa da cobrança).

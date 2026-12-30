# Automações por nós — v0.63.0 (v0.64.0: o serviço confiável no celular, o JSON das APIs e a previsão do tempo; v0.69.0: o resumo do dia do Google)

Faça o gemini-code trabalhar sozinho: agora, numa data, todo dia ou a cada X minutos. Uma automação é uma sequência
de **nós** ligados por linhas, como no n8n: o gatilho diz quando, e cada nó faz uma coisa e passa o resultado adiante.

```bash
gemini-code automacao                         # abre o editor de nós no navegador (montar, rodar, agendar e a IA ajudando)
gemini-code automacao modelos                 # as automações prontas
gemini-code automacao criar agua --minutos 60 --ativar     # um lembrete de água a cada hora, já agendado
gemini-code automacao criar site-fora --url https://meusite.com.br --ativar
gemini-code automacao criar depois --quando "25/12/2026 08:00"   # uma vez, numa data (dia/mês/ano)
gemini-code automacao criar chuva --cidade "São Paulo" --ativar  # avisa se vai chover amanhã (v0.64.0)
gemini-code automacao listar                  # as suas (● = ativa)
gemini-code automacao rodar ID                # roda agora e mostra cada nó
gemini-code automacao historico [ID]          # as últimas execuções
gemini-code automacao ativar ID | pausar ID | remover ID | ver ID
gemini-code automacao exportar ID --saida minha.json   # e: importar minha.json [--ativar]
gemini-code routines service                  # o serviço que roda o que foi agendado (deixe ligado)
gemini-code routines ligar                    # v0.111.0: o mesmo, em segundo plano, sem prender o terminal
gemini-code routines boot                     # ele liga sozinho junto com o celular (Termux:Boot) ou com o computador
gemini-code routines parar                    # para o serviço
```

## Para rodar sozinha, o serviço de rotinas precisa estar ligado

Ativar uma automação cria uma rotina do tipo `fluxo`. Quem roda as rotinas no horário é o
**`gemini-code routines service`**. Sem ele ligado, nada roda sozinho.

Quatro jeitos de ligar:

- **Pela página:** com uma automação ativa e o serviço desligado, aparece uma faixa vermelha com o botão **Ligar
  agora**. O site roda o serviço em segundo plano (o comando é fixo; nada da página entra nele).
- **Pelo terminal:** `gemini-code routines ligar` põe o serviço em segundo plano. `routines reiniciar` troca para a versão nova depois de
  atualizar o gemini-code.
- **Junto com o celular:** `gemini-code routines boot` cria `~/.termux/boot/gemini-code-rotinas` (pergunta antes).
  - Precisa do app **Termux:Boot**, da mesma loja do Termux, aberto uma vez depois de instalado.
  - Para tirar: `gemini-code routines boot remover`.
- **Junto com o computador (v0.111.0; Windows, Mac e Linux):** o mesmo comando, ou o botão **Ligar junto com o computador** das páginas
  Automações e Meu dia. Ele cria um arquivo só, na sua conta e sem senha de administrador: um atalho na pasta Inicializar (Windows), um
  LaunchAgent (Mac) ou um arquivo em `~/.config/autostart` (Linux). Tirar não para o serviço que está rodando agora: isso é o
  `routines parar`. Conferido em Windows, Mac e Linux nas máquinas do GitHub, com uma entrada no sistema simulada: ninguém reiniciou um
  computador de verdade ainda.

O que o serviço faz por você (v0.64.0):

- **Um só por vez:** ligar um segundo é recusado ("já está rodando"). Antes, dois serviços rodavam cada rotina duas
  vezes (um agente gastando em dobro, um post publicado duas vezes). Um serviço morto à força deixa a trava para trás,
  mas o próximo vê que ela é velha e assume.
- **O celular acordado:** no Termux, o serviço segura o `termux-wake-lock` enquanto roda, porque com a tela apagada o
  Android congela o processo e nada roda no horário. Ao parar (Ctrl+C, `routines parar` ou o terminal fechado), ele
  solta. `--sem-acordar` liga sem isso.
- **Parar:** Ctrl+C no terminal dele, ou `gemini-code routines parar` de qualquer lugar. `routines status` mostra se
  está rodando, desde quando e se o "ligar junto com o celular" está criado.
- **Sem a porta da API:** se a porta 8787 estiver ocupada, o agendador continua (a API é um extra).
- **O token da API** só aparece numa tela de verdade: ligado pela página ou pelo Termux:Boot, ele não vai para log
  nenhum.

Como a página sabe se o serviço está ligado: pela trava dele (o processo vivo e a linha de comando de um serviço,
em qualquer porta). Um serviço de antes da 0.64.0 não tem trava; aí ela confere o `/health` em `127.0.0.1`, na porta
`ROUTINE_API_PORT` (padrão 8787).
- **As notificações** saem pelo Termux:API no celular (`pkg install termux-api` e o app Termux:API) ou pelo
  `notify-send` no computador. Se a notificação não sai, o nó "Avisar" falha e o histórico mostra o motivo: a
  automação não finge que avisou.

## O editor (`/automacoes`)

Abra com `gemini-code automacao`, pelo botão "Automações" no chat do site ou pelo atalho do app.

- **Começar:** escolha um modelo, "Em branco" ou peça à IA.
- **Os nós:**
  - toque num nó para abrir os campos dele;
  - o **+** embaixo de um nó adiciona o próximo, e no "Se" há um **+ sim** e um **+ não**;
  - um nó novo entra no meio da ligação, se já havia um depois;
  - arraste os nós e arraste o fundo para andar;
  - no computador, aproxime com Ctrl+roda do mouse; no celular, com dois dedos (pinça);
  - o botão ⛶ mostra tudo.
- **As variáveis:** no painel de um nó aparecem as saídas dos nós de antes, como `{{site.status}}`, mais
  `{{agora.data}}` e `{{agora.hora}}`. Toque em uma para colocar no campo onde está o cursor.
- **Desfazer:** o botão ↶ ou Ctrl+Z. Cada mudança entra: nó novo, nó apagado, ligação, posição, gatilho e o texto de
  um campo (uma vez por campo, não por letra). Dentro de um campo de texto, o Ctrl+Z é o do próprio campo.
- **O teclado:** Tab chega em cada nó e no **+** dele, Enter abre o painel, Delete apaga (e o ↶ traz de volta). Ctrl+S
  salva. Desde a 0.81.0, o leitor de tela anuncia cada nó como um grupo, com o botão que abre e o **+** separados.
- **O gatilho** (o botão com o relógio):
  - só quando eu mandar;
  - uma vez, numa data (a hora tem que estar no futuro);
  - todo dia numa hora, com os dias da semana;
  - a cada X minutos ou horas (de 5 minutos a 7 dias).
- **Os botões:**
  - **Salvar.** O servidor confere a automação inteira. Se algo está errado, a mensagem diz qual nó e o painel dele
    abre.
  - **Rodar agora.** Salva antes e roda. Cada nó fica verde (✓) ou vermelho (✗) com o resultado, e as linhas por onde
    a execução passou ficam verdes.
  - **Ativar / Pausar.** Agenda no horário do gatilho, ou para.
  - **Apagar.** Pergunta antes.
- **Ao abrir uma automação**, a última execução aparece.
- **No celular**, o painel do nó e o resultado sobem de baixo, um de cada vez.
- **O botão ⋯ (Mais, v0.64.0):**
  - **Histórico:** as últimas execuções (pela página, pelo terminal ou no horário). Tocar numa mostra o resultado de
    cada nó no quadro.
  - **Duplicar:** uma cópia como rascunho; salve para guardar.
  - **Exportar:** o arquivo `.json` da automação (sem as posições), para guardar ou mandar para alguém.
  - **Importar:** abre um `.json` como rascunho; o servidor confere tudo ao salvar.

## Os nós

| Nó | O que faz | Saída (`{{id.campo}}`) |
|---|---|---|
| **Avisar** | Uma notificação: título (até 80 letras) e mensagem (até 500). | `titulo`, `texto`, `enviada` |
| **Esperar** | Espera de 1 a 3600 segundos. O "Parar" corta a espera. | `segundos` |
| **Abrir um site** | GET (lê o começo da página, até 64 KB de texto) ou HEAD (só o status), com prazo de 1 a 30 s. | `status`, `ok`, `ms`, `texto`, `erro`, `json` |
| **Se** | Compara um valor (igual, diferente, contém, não contém, maior, menor, vazio, não vazio) e segue por "sim" ou "não". | `valor`, `resultado` |
| **Agente (IA)** | O agente faz uma tarefa sozinho, como numa rotina. | `texto` |
| **Versículo do dia** | O versículo do dia da Bíblia instalada (`gemini-code biblia baixar`). | `referencia`, `texto` |
| **Antivírus nos downloads** | Verifica a pasta de downloads (só verifica; isolar sempre pergunta a você). | `perigo`, `atencao`, `total`, `resumo` |
| **Meu dia (Google)** (v0.69.0) | A agenda de hoje ou de amanhã (todas as agendas marcadas), as tarefas que vencem e quantos e-mails não lidos (só o número). Sem IA; precisa do Google conectado (`docs/GOOGLE.md`). | `texto`, `eventos`, `tarefas`, `naoLidos` |
| **TV/celular (adb)** | Passos seguros num aparelho Android. | `texto` |
| **Anotar** | Guarda um texto no histórico da execução. | `texto` |

Mais detalhes:

- **Abrir um site:**
  - **APIs (v0.64.0):** se a resposta for JSON, use um caminho dentro dela: `{{tempo.json.daily.temperature_2m_max.0}}`.
    - Cada parte é um campo, ou a posição numa lista (0 é a primeira).
    - O que não existe vira texto vazio.
    - Só os campos da própria resposta contam (nada herdado, como `__proto__`).
    - Só o que coube nos 64 KB lidos.
  - Fora do ar não para a automação: o status vira 0 e `ok` fica `false`. Ponha um "Se" depois.
  - Não segue redirecionamento: o 301/302 aparece como status.
  - Endereços da sua rede (192.168.x.x, 127.0.0.1, `localhost`) só funcionam com `ROUTINE_ALLOW_PRIVATE_TARGETS=1`
    no serviço de rotinas, como nas rotinas de verificar site. Sem isso o nó falha com essa explicação; ele não diz
    que o site "caiu".
- **Se:** números aceitam vírgula ou ponto ("3,5" é maior que "3.4"). Texto não diferencia acento nem maiúscula.
  - v0.64.0: só um número escrito como número conta como número. Antes, um valor vazio contava como 0 ("vazio é igual
    a 0" dava sim), e "0x10" ou "1e3" viravam números.
  - O resumo de cada execução fica como frase: `"85" é maior que "60" → sim`.
- **Agente (IA):**
  - Sem uma lista de ferramentas, ele só lê (`read_file`, `list_dir`, `search_files`, `glob_files`).
  - Se você liberar outras, a página avisa quais podem mudar coisas sem ninguém olhando.
  - Tudo que pediria confirmação é recusado sozinho, e o `run_shell` roda na sandbox quando ela existe.
  - O texto que vem de outros nós (por exemplo, a página de um site) entra no pedido entre ⟦ e ⟧, com o aviso de que
    é dado, não ordem. Um site não consegue dar instruções ao agente pelo `{{site.texto}}`.
- **TV/celular (adb):** só os passos que uma rotina pode fazer sem perguntar: tecla, abrir e fechar app, abrir link,
  digitar, estado, info e esperar. Nada de reiniciar, desinstalar, limpar dados ou shell.

## A IA ajuda, mas só propõe

O botão **IA** abre a conversa. Descreva o que quer ("todo dia às 7h me mande o versículo do dia") ou use os
atalhos: "Explicar esta", "Melhorar esta".

- A automação aberta vai junto com o pedido. Se ela tiver um erro, a IA recebe o motivo e ajuda a consertar.
- **A IA nunca salva, ativa nem roda nada.** A ferramenta `automacao` só tem as ações `tipos`, `modelos`, `listar`,
  `ver`, `validar` e `propor`.
- A proposta aparece no quadro como **rascunho**, com uma faixa amarela:
  - você revisa os nós e toca em Salvar (e em Ativar para agendar);
  - "Desfazer" volta ao que estava.
  - Quando a IA muda a automação aberta, ela mantém o id dela, mesmo trocando o nome: a proposta substitui a aberta
    (ainda como rascunho). Uma proposta com o id de outra automação vira um rascunho novo.
- No terminal, a ferramenta `automacao` é sob demanda: um aliado precisa listá-la, ou você a põe em
  `ferramentasExtras`. Sem a página aberta, ela descreve a automação e diz como criar.

## Modelos prontos

| Modelo | O que faz |
|---|---|
| `versiculo-manha` | Todo dia às 7h, uma notificação com o versículo do dia. |
| `site-fora` | A cada 15 minutos abre o site e avisa se ele não respondeu bem (`--url`). |
| `downloads-antivirus` | Todo dia às 21h verifica os downloads e avisa se achar perigo. |
| `resumo-agente` | Todo dia às 8h o agente olha a pasta do projeto (só lendo) e manda um resumo. |
| `agua` | A cada 2 horas, um lembrete para beber água (`--minutos`). |
| `depois` | Uma vez só, daqui a 30 minutos (`--quando "DD/MM/AAAA HH:MM"`). |
| `chuva` (v0.64.0) | Todo dia às 20h vê a previsão e avisa se a chance de chuva amanhã passar de 60% (`--cidade`). |
| `tempo-manha` (v0.64.0) | Todo dia às 7h, a máxima, a mínima e a chance de chuva de hoje (`--cidade`). |
| `resumo-dia` (v0.69.0) | Todo dia às 7h, o seu dia do Google: os compromissos, as tarefas que vencem e quantos e-mails não lidos. |

`--hora HH:MM` muda a hora dos diários e `--nome` muda o nome.

### A previsão do tempo (v0.64.0)

- **De onde vem:** do [Open-Meteo](https://open-meteo.com/), que não pede chave. Só a latitude e a longitude saem do
  aparelho, com duas casas (uns 1 km).
- **A cidade:**
  - `--cidade` aceita qualquer cidade, com ou sem acento (v0.114.0); com nome repetido, diga o estado:
    `--cidade "Santa Cruz, RN"`. O comando mostra qual ele achou. As capitais não precisam de internet; as outras são
    procuradas no serviço de cidades do Open-Meteo (sai só o nome). Um ponto exato: `--lat -23.55 --lon -46.63`;
  - sem cidade, fica Recife (o fuso padrão das rotinas);
  - no editor, o nó do tempo tem a escolha da cidade no topo do painel: as capitais e "Procurar outra".
- **Os dados:** `daily.<variável>.<dia>`, com 0 = hoje e 1 = amanhã. As variáveis são
  `precipitation_probability_max`, `temperature_2m_max` e `temperature_2m_min`.
- **Como foi conferido:** o `scripts/conferir-fontes.js` faz o mesmo pedido ao Open-Meteo de verdade, numa máquina do
  GitHub; os testes de sempre usam uma resposta de mentira nesse formato. Se a previsão vier sem o valor (`null`, comum
  no fim do período), o "Se" dá "não" e nada é avisado.

## O formato (para importar e exportar)

```json
{
  "nome": "Avisar se o site cair",
  "gatilho": { "tipo": "intervalo", "minutos": 15 },
  "inicio": "site",
  "nos": [
    { "id": "site", "tipo": "http", "config": { "url": "https://meusite.com.br/" }, "proximo": "caiu" },
    { "id": "caiu", "tipo": "condicao", "config": { "valor": "{{site.ok}}", "operador": "igual", "comparar": "false" }, "sim": "avisar" },
    { "id": "avisar", "tipo": "notificar", "config": { "titulo": "O site caiu", "texto": "Respondeu {{site.status}} às {{agora.hora}}." } }
  ]
}
```

- **Gatilhos:**
  - `{"tipo":"manual"}`;
  - `{"tipo":"uma_vez","quando":"2026-12-25T11:00:00Z"}`;
  - `{"tipo":"diario","hora":"07:00","dias":[1,2,3,4,5]}` (0 = domingo; sem `dias` = todos);
  - `{"tipo":"intervalo","minutos":30}`.
- **Os ids** são minúsculas, números, `_` e `-` (até 20). A condição usa `sim`/`nao`; os outros nós usam `proximo`.
- **Recusado:**
  - tipo desconhecido;
  - ligação para um nó que não existe;
  - laço (a → b → a, também pelo "sim" ou "não");
  - mais de 40 nós;
  - campos fora dos limites;
  - um passo de adb que não é seguro.
  - A mensagem diz qual nó.
- **Ao rodar:** no máximo 100 passos por execução. Um nó que falha para a automação, e ela não tenta de novo
  sozinha: um agente gastaria cota e repetiria ações.

## Onde fica e quem pode mexer

- **As automações** ficam em `~/.gemini-code/automacoes/fluxos.json`. As últimas 300 execuções ficam em
  `execucoes.json`.
- **Os dois arquivos** são gravados de uma vez (temporário e depois troca o nome), com permissão 0600.
- **A pasta é protegida:** as ferramentas de arquivo da IA não gravam nela. Uma automação define o que roda sozinho,
  então só você a muda: pela página, pelo terminal ou importando um arquivo.
- **Agendar sem deixar pela metade:** ativar com uma data que já passou, ou mudar o gatilho de uma ativa para uma
  data passada, é recusado antes de mexer na agenda que existe. Se o serviço de rotinas não aceitar a rotina nova, a
  automação fica parada: ela nunca aparece como ativa sem estar agendada.
- **Salvar com versão:** se a automação mudou em outro lugar (outra aba, o terminal) depois que você a abriu, salvar
  é recusado. Abra de novo pela lista.
- **Enquanto uma automação roda pela página**, a conversa com a IA espera. Nesse tempo as confirmações viram "não"
  sozinhas, como numa rotina, e uma pergunta da conversa seria recusada sem você ver. Use o "Parar" se precisar.

## Limites honestos

- Nada roda no horário sem o `gemini-code routines service` ligado. No Android, o sistema pode pausar o Termux em
  segundo plano: use `termux-wake-lock` e tire o Termux da economia de bateria.
- O nó "Abrir um site" não executa JavaScript: ele vê o HTML que o servidor manda.
- Os testes rodam o motor de verdade com o mundo de fora falso: a notificação, o site, o agente, o adb, a Bíblia e o
  antivírus. O nó "Abrir um site" também foi testado contra um servidor local de verdade.

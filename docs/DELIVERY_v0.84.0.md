# Entrega v0.84.0 — as chaves novas do Gemini ("AQ."), o modo contínuo e todos os ramos num só

Pedidos:

- "melhora ainda mais", "faça um modo que ele continua mesmo com [erro] no gemini" e "transfere tudo dos outros branch
  pra esse";
- depois: as chaves agora começam com "AQ", "nunca deixe alguma coisa com o mesmo nome" e "tudo diz ok".

## As chaves novas ("AQ.")

O Google passou a dar chaves que começam com "AQ." (as antigas começam com "AIza"). A versão web recusava a nova pelo
formato.

- **Onde a chave entra:** a versão web (`CHAVE_OK`: "AIza" e 20 a 100, ou "AQ." e 20 a 300), o site (`/api/chave`, até
  300), o terminal (`config set-key`, até 300) e o app do design. Os campos aceitam até 400 caracteres, e os textos dizem
  "AQ. ou AIza".
- **Onde a chave é achada e escondida:** a chave colada no chat (`segredos-nucleo.js`: "AQ." e pelo menos 20 depois; os
  pontos do meio contam, o ponto final da frase não), as frases do Google (`semChaves`), o "Testar tudo"
  (`semSegredos`) e a varredura de segredos do projeto (`security:scan`).
- **A recusa conhecida:** em algumas contas, o Google recusa a chave "AQ." com o 401 `ACCESS_TOKEN_TYPE_UNSUPPORTED`.
  Agora isso é o tipo `chave-nova-recusada`, com o que fazer: criar outra chave no AI Studio, de preferência num projeto
  novo. O gemini-code manda a chave no cabeçalho `x-goog-api-key`, nunca como "Bearer".
- **Fontes** (relatos de quem recebeu a chave nova; nenhuma chave de verdade foi usada aqui):
  - https://discuss.ai.google.dev/t/new-api-keys-generated-with-aq-prefix-dont-work-with-rest-endpoint/176177
  - https://dev.to/rapls/i-created-a-gemini-api-key-and-got-aq-instead-of-aiza-3dp3
  - https://discuss.ai.google.dev/t/gemini-key-401/180529
  - https://discuss.ai.google.dev/t/aq-format-api-key-returns-401-unauthenticated-error-on-gemini-api/183091
  - https://discuss.ai.google.dev/t/aq-auth-key-returns-401-access-token-type-unsupported-on-generative-language-api-a-standard-aiza-keys-on-same-account-still-work/184612

## O modo contínuo

Quando a cota de um modelo acaba (a do dia, a do minuto, o "limit: 0"), ele fica sem capacidade ou deixa de existir, o
mesmo pedido segue num outro modelo da chave, com um aviso. A chave, a conta, o faturamento e a região não mudam com
outro modelo: nesses, ele não troca.

- **O núcleo** (`gemini-erros-nucleo.js`, o mesmo no terminal, no site e na versão web):
  - `trocaDeModelo` diz quais tipos de erro trocam;
  - `pausaDoModelo` e `voltaDaCota` dizem por quanto tempo o modelo fica de lado (a cota do dia até a meia-noite do
    horário do Pacífico);
  - `modelosDeReserva` põe na ordem: o mesmo tipo do atual primeiro, depois flash, flash-lite e pro; o mais novo antes;
    o estável antes da prévia. Nada de voz, imagem, áudio ao vivo ou embedding;
  - `avisoDaTroca` escreve o aviso: "O X parou: <o motivo>. Continuando com o Y.".
- **O terminal e o site** (`src/gemini.js`):
  - o reserva da config (`fallbackModel`) vem primeiro;
  - até 4 trocas, só antes de aparecer texto e nunca depois do "Parar";
  - a cota sem modelo identificado troca uma vez só;
  - quando nenhum responde, o erro diz os modelos tentados;
  - a lista de modelos da chave é lida no máximo uma vez por hora (5 min se falhou);
  - o aviso aparece no terminal (amarelo) e na página (`onAviso` → `onAlerta`), o mesmo canal do roteador híbrido.
- **A versão web:** a caixa "Modo contínuo" nos Ajustes (ligada). Lá a troca vale também no meio da resposta: o novo
  modelo continua de onde o outro parou. Mexer no Ultra, nos modelos ou na própria caixa esquece os modelos de lado.
- **Desligar:** `gemini-code config set-continuo off` (aí vale o reserva de antes, uma vez) ou a caixa da versão web.

## Os outros ramos

Os outros 24 ramos do GitHub estão dentro deste. Conferido depois de um `git fetch`: nenhum ramo tem um commit que este
não tenha. Cada junção tem um commit com o que entrou, o que ficou de fora e o que foi corrigido.

- **Entrou:**
  - do main: o painel Cyber, o modo pendrive, o Nítido GPU (v2 e Pro 3.0), o GENAIT, as skills, a tarefa
    bug-oculto-cache das avaliações e os workflows;
  - a segurança do `feat/cyber-external-benchmarks` (com o `security-auditor-skill`, o `quality-hardening-10of10` e o
    `container-audit-probe`): o ambiente do MCP stdio, a confiança do projeto no `run` e no cowork, o ambiente limpo do
    `run_shell` e do `run_checks`, os arquivos com nome de segredo, as skills lidas com segurança e o
    `gemini-code security audit`;
  - o Node 22 ou mais novo (o CI em 22, 24 e 26);
  - o vídeo por IA no Gemini Omni Flash (o Veo 3.1 Preview foi desligado pelo Google em 22/10/2026);
  - do `fix/ci-hdr-test-metadata` (com o `feature/gemini-code-completion`), sob demanda: `usb`, `model3d`, `godot`,
    `security_scan`, `audio`, e no `video` o "legendar" e o "publicar";
  - do `fix/android-sdk-platform-tools` (com o `feat/5-skills-app-ui`): os cinco atalhos do app MinhaIA;
  - do `fix/termux-dns-and-quota-fallback`: o teste do híbrido com a cota acabada.
- **Só o histórico** (o conteúdo já estava aqui, numa versão mais nova): `feat/complete-missing-features`,
  `fix/android-ndk-r29-beta1`, os quatro `nitido-gpu-v2-26-build*`, o `nitido-gpu-v2-27-build`, o `web-interface` e o
  `claude/estudo-interativo-gamificado`.
- **Ficou de fora, de propósito:**
  - **a clonagem de voz** (`voice_clone` e `gemini-code voice clone`): as regras do projeto não deixam clonar a voz de
    alguém nem imitar uma pessoa;
  - **prender também o dono à pasta do projeto:** só o convidado fica preso. O dono pede fotos da galeria, downloads e
    a varredura do antivírus, e os segredos continuam bloqueados pelo caminho e pelo nome;
  - **as cópias:**
    - a segunda sandbox (o bwrap próprio do `run_checks`);
    - um segundo `gemini-code web`;
    - uma segunda memória de conversas do site (`SITE_HISTORY_DIR`, com a mesma rota `/api/conversas` das conversas
      guardadas da v0.65.0);
    - um segundo `start:web`;
  - **o `_branch_archive/`:** 8003 cópias de arquivos que já estão no caminho de verdade;
  - **o que já tinha sido trocado:** o `.eslintrc.json` (agora é o `eslint.config.js`) e o `aplicar-correcao-gemini.sh`
    (sobrescrevia o `src/gemini.js`);
  - **o Nítido GPU 2.26 dos ramos antigos:** fica o Pro 3.0 do main (misturar as duas versões estragaria o app).

## Nada com o mesmo nome

A varredura confere oito coisas, e nenhuma aparece duas vezes:

1. arquivos com o mesmo nome ignorando maiúsculas, que colidem no Windows e no macOS;
2. scripts do `package.json`;
3. chaves de qualquer JSON do projeto;
4. versões do CHANGELOG;
5. títulos de teste no mesmo arquivo;
6. os `case` do comando principal;
7. funções de mesmo nome no mesmo arquivo;
8. nomes no `module.exports`.

Também são únicos os nomes das 50 ferramentas, os ids dos plugins e as rotas do site.

O que tinha dois nomes ficou com um:

- `arquivoQueRodaNoGit` e `dentroDeMetadataGit`;
- o `TERMUX_EXEC`, que agora é um só para o `run_shell` e o `run_checks`.

O que tinha o mesmo nome para duas coisas ganhou nomes diferentes:

- `media hologram-2d` (o filtro 2D) e `gemini-code holograma` (a pirâmide);
- `security:defensive` (o `scripts/defensive-audit.js`) e `security:audit` (o `gemini-code security audit`).

E o `test:security` aparecia duas vezes no `package.json`; ficou um.

## Tudo diz ok: cada atalho do npm

Cada um rodou neste ambiente, os que abrem alguma coisa numa pasta pessoal temporária:

| Atalho | Resultado |
|---|---|
| `test` | as suítes inteiras (abaixo) |
| `lint` | ok (e o ESLint de verdade, sem nenhum aviso) |
| `start` e `start:web` | o site abre em 127.0.0.1:8765 |
| `start:routines` | o serviço sobe; `/health` responde 200 e o `routines status` diz "running" |
| `security:scan` | nenhuma chave no projeto |
| `security:audit` | 0 achados (eram os workflows com ações sem SHA) |
| `security:defensive` | sai com 0. Sobram só achados "medium", que pedem revisão e não reprovam: 377 execuções de processo (esperado num programa de terminal), 238 `innerHTML` (228 nas páginas de estudo geradas e nas cópias delas em `site/`) e um `0.0.0.0` dentro de um teste |
| `security:fuzz` | 3/3 |
| `test:security` | 214/214 |
| `eval` | agora roda o autoteste: 8/8 (antes saía com o uso e o código 2) |
| `eval:self-test` | 8/8 |
| `media:benchmark` | ok (antes quebrava: a pirâmide virou assíncrona e ele não esperava) |
| `web` e `cyber:web` | o painel abre (200) e recusa um `Host` estranho (403) |
| `usb:check`, `usb:manager -- status`, `usb:content -- list` e `usb:device-check` | ok |
| `usb:doctor` | ok em tudo, também nas dependências (o `ws` agora foi instalado aqui pelo `npm ci`; veja "O CI do GitHub") |
| `media:api-smoke` | não rodou, de propósito: gasta crédito e só roda com `GEMINI_CODE_MEDIA_LIVE_TEST=1` e uma chave. Sem isso, sai com 1 e diz por quê (o teste dele exige isso, para ninguém achar que passou) |

## Corrigido no caminho

- **O `run_shell` no Termux:** o que veio dos ramos tirava de todo comando o `LD_PRELOAD` do termux-exec. Sem ele, os
  scripts `#!/usr/bin/env node` (o `npm test`, o `npx`, o `node_modules/.bin`) não rodam no Android. O commit da junção
  dizia que ele passava, e o código não deixava. Agora só esse passa (`TERMUX_EXEC`, a mesma regra do `run_checks`).
- **O Node 22 em todo lugar:** o modo pendrive (o manifesto e os inicializadores), o Codespaces e os guias ainda pediam
  o Node 18 ou 20.
  - O Codespaces passou para a imagem `javascript-node:5-22-bookworm` e para o usuário `node`, o que essa imagem tem (o
    `vscode` não existe nela). As duas coisas foram conferidas no repositório dessas imagens.
  - O guia do Codespaces dizia que o `npm start` não existia.
- **Os workflows:** toda ação fixada pelo SHA do commit, com a versão no comentário, cada SHA conferido com a etiqueta.
  O `setup-java` do `android.yml` apontava para um commit de atualização de dependências da main, com o rótulo errado;
  agora é o v6.2.0 de verdade.
- **O auditor defensivo:** os valores de mentira em português (fictício, falso, teste, errado...) e uma linha marcada
  com `auditoria-defensiva: ignorar` e o motivo. O `sk_test_...` continua apontado: é uma chave de verdade.
- **Um teste que dependia do `/tmp` de todos:** o das entradas recusadas do holograma confere que nenhuma pasta
  `gemini-code-holograma-*` ficou para trás, e procurava no `/tmp` inteiro. Na primeira rodada das suítes ele falhou
  no Node 22 por causa de duas pastas vazias que sobraram, horas antes, da rodada do `media:benchmark` antigo (o que não
  esperava a pirâmide). Ele também podia pegar a pirâmide do `mediaTools.test.js`, que roda ao mesmo tempo. Agora o
  arquivo usa uma pasta temporária só dele, como o do navegador, e passa com as sobras lá e com os dois em paralelo.
- **Textos antigos:** o README, o `docs/FUNCOES.md`, o `docs/RECURSOS_PENDENTES.md`, a ajuda do comando `video` e o
  `docs/ARCHITECTURE.md` ainda falavam da clonagem de voz ou do Veo como se existissem.
- **O README, o `docs/WEB.md` e o AGENTS.md:** o modo contínuo, as chaves "AQ." e as regras do que veio dos ramos.

## O CI do GitHub

Ele voltou a rodar (antes nem começava, pela cobrança da conta) e achou seis problemas: cinco vieram com os ramos, e um
já existia no site. Todos foram corrigidos aqui:

- **O teste real do Bubblewrap** (`scripts/bubblewrap-integration.test.js`) tinha sido escrito para a segunda sandbox,
  que ficou de fora:
  - ele esperava gravar numa pasta do `/tmp` fora do projeto, o contrário do que a sandbox única garante;
  - o regex que quebrava as linhas da saída estava errado.

  Agora ele confere a sandbox única pelo `run_checks` e pelo `run_shell`: grava só no projeto; o disco e a HOME só leem;
  o `/tmp` é descartável; não há rede nem token; as credenciais da HOME e o `.env` do projeto ficam invisíveis. Se o
  `.ssh` sai da lista de credenciais ou a rede é liberada, ele falha. No CI, passou.
- **O Nítido GPU v2 não compilava:** o `withTopMargin` devolvia `View` onde os campos são `TextView`. O main tem o mesmo
  erro, de quando o CI não rodava. Agora a função devolve o próprio tipo. No CI, a compilação passou.
- **O lint do Android reprovava o atalho do Nítido** (`NitidoTile.kt`), por causa do `startActivityAndCollapse(Intent)`,
  que não funciona do Android 14 em diante:
  - o app já usava a versão com `PendingIntent` na API 34 ou mais;
  - a versão antiga só era chamada abaixo da 34, numa função à parte, e o lint não liga essa função à conferência de
    versão de quem a chama.

  O aviso agora é calado só nessa função, com o motivo escrito ao lado.
- **O `ws` 8.21.3 tinha uma falha alta** (GHSA-37g9-w4hg-h9qr, CVSS 7,5): quem mandava ping e não lia as respostas
  enchia a memória do servidor.
  - **No gemini-code:** o servidor do cowork escuta na rede local e aceita o WebSocket antes da autenticação, que vem
    depois, pelo canal cifrado.
  - **A correção:** o `ws` 8.23 derruba a conexão com 60 respostas pendentes. O registro do npm foi liberado neste
    ambiente, com a sua aprovação, e o npm refez o `package-lock.json` com o 8.23.1 (o `package.json` pede `^8.23.1`).
  - **A conferência aqui:** o `npm audit` dava 1 falha alta antes e dá 0 depois, e o `npm ci` conferiu a integridade do
    pacote.
  - **O teste novo** (`tests/coworkWebSocket.test.js`): um par cru faz o upgrade, para de ler e manda pings.
    - Com o 8.23.1, o cowork derruba a conexão (código 1006) em 10 a 15 ms, depois de 0,4 MB.
    - Com o 8.21.3, numa cópia, o teste falha: o servidor recebeu 64 MB e seguiu respondendo.
  - **O nosso código:** não manda ping, então a trava nova não atrapalha o uso normal.
- **O job dos testes tinha 15 minutos:**
  - **O tempo da suíte:** no Node 22, os 1916 testes passaram, mas levaram 860 s. O repositório é privado, então o
    runner tem 2 vCPUs e o `node --test` roda um arquivo por vez. O job ainda faz o lint, a varredura e um
    `docker build`, e foi cortado no lint.
  - **Os outros Node:** o 24 tinha 1764 testes prontos, sem falha, quando foi cortado. O 26 tinha 1073, também sem
    falha (o `apt` dele levou 401 s).
  - **A correção:** o job agora tem 45 minutos. O passo dos testes tem 30 minutos dele: um teste pendurado falha ali, e
    o passo seguinte ainda mostra o que falhou.
- **A "Tela cheia" fechava sozinha** (um teste de navegador falhou no Node 24; o defeito existia desde a v0.57.1):
  - **O que acontecia:** fechar uma foto e abrir um vídeo logo em seguida fazia o vídeo fechar. O Chrome aceita na hora
    um pedido de tela cheia feito enquanto a anterior ainda está saindo. A saída, quando termina, tira a nova, e o
    visualizador fecha junto, porque ele fecha quando a tela cheia acaba (é assim que o gesto de voltar o fecha).
  - **A reprodução:** no Chromium daqui, fechando a foto com um toque ou com Esc e abrindo o vídeo na mesma hora, o
    vídeo fechou 10 vezes em 10. No holograma, desligar e ligar de novo o deixava sem tela cheia, 6 vezes em 6.
  - **A correção** (`comum.js`): a página tem uma tela cheia só. Quem sai guarda a saída (`sairDaTelaCheia`), e quem
    pede espera ela terminar (`pedirTelaCheia`, no máximo 2 s). Sem saída pendente, o pedido continua na hora, dentro
    do toque. O holograma usa o mesmo caminho.
  - **Os testes:** os dois testes de navegador do holograma ganharam esses casos, e com o código antigo os dois falham.
    As 21 suítes que abrem as páginas passaram (143 testes).

## Os testes

- **Novos:**
  - o modo contínuo: os auxiliares do núcleo, as trocas no Node e a versão web num Chromium, ligada e desligada;
  - a tela cheia aberta logo depois de fechar outra, e o holograma desligado e ligado na mesma hora;
  - as chaves "AQ.": a versão web, o cofre, os erros do Google, a página Chaves e a varredura;
  - o auditor defensivo;
  - o `LD_PRELOAD` do Termux no `run_shell` e no `run_checks`;
  - o `npm run eval` sozinho e o `--help`;
  - o cowork derruba quem manda ping sem ler as respostas (com o `ws` 8.21.3, ele falha);
  - o teste real do Bubblewrap, pelos dois caminhos da sandbox única.
- **As suítes inteiras:**
  - **antes da troca do `ws`:** 1916 testes no Node 22, no Node 24 e no fuso de São Paulo (`TZ=America/Sao_Paulo`).
    Nas três, 1915 passam, nenhum falha e 1 é pulado (o da pasta sem permissão, que só vale fora do root). A primeira
    rodada do Node 22 teve uma falha, a do teste do holograma que olhava o `/tmp` de todos (acima); depois da correção,
    o Node 22 rodou de novo, inteiro;
  - **com o `ws` 8.23.1 de verdade e o teste novo do cowork:** 1917 testes no Node 22. Passam 1916, nenhum falha e o
    mesmo 1 é pulado. Os testes do cowork também passaram no Node 24;
  - **no CI do GitHub,** no commit `9b9d319` (antes da troca do `ws`): os 1916 testes do Node 22 passaram, sem nenhum
    pulado, porque lá não é root.

## Limites

- **Nenhuma chave "AQ." de verdade foi usada.** O formato e a recusa seguem os relatos das fontes acima.
- **O modo contínuo foi testado com respostas simuladas do Google**, nos formatos que ele devolve, não com uma cota
  acabando de verdade.
- **Os apps Android não foram compilados aqui** (não há SDK do Android neste ambiente). O CI do GitHub compila os dois:
  - o MinhaIA passou ("Compile APK and run Android unit tests");
  - o Nítido GPU compilou e parou no lint, corrigido depois daquela rodada. Só a próxima rodada do CI confere o lint.

  A correção do Nítido foi conferida aqui com o compilador de Kotlin do Gradle e classes de mentira no lugar das do
  Android.
- **O OSV-Scanner não está instalado aqui.** Aqui rodou o `npm audit`, com 0 falhas; o OSV confere no CI.
- **O Codespaces não foi aberto.**
- **O celular de verdade não foi testado.**

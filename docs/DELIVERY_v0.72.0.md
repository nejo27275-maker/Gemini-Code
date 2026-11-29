# Entrega v0.72.0 — "Meu dia" procura, lê e avisa (sem IA)

## Os avisos (`src/google/avisos.js`)

- **`criarAvisos({ rotinas, agora })`:** `listar`, `criar` e `tirar`, sobre a loja de rotinas (`src/routines.js`).
- **Um aviso é uma rotina "lembrete" de uma vez** (`trigger: { type: 'once', runAt }`), da categoria `meu-dia`:
  - o nome é "Meu dia: <título>" e a descrição guarda o compromisso (`aviso:<início ISO>:<minutos>`);
  - a notificação: "Daqui a 30 min" / "Dentista às 15:00 (Clínica)";
  - `missedPolicy` "skip" (o padrão das rotinas): perdido, não toca atrasado.
- **`criar` confere:**
  - o título (sem C0, C1 nem direção; uma linha de até 80);
  - o início só como data ISO com fuso (`ISO_OK`): o `new Date` do JavaScript aceita "amanhã às 3" e inventa uma data
    (o teste achou isso);
  - quanto antes só de `ANTES_OK` (5, 10, 15, 30, 60, 120);
  - nos próximos `ATE_DIAS` (31) dias, nunca a menos de 1 minuto, e no máximo `MAX_AVISOS` (50).
- **Um por compromisso:** o mesmo de novo devolve `ja`; outro tempo cria o novo primeiro e só então tira o de antes.
- **`tirar`:** só uma rotina da categoria `meu-dia` (um id estranho ou de outra rotina é 404).

## As rotas (`src/site/servidor.js`)

- **`/api/google/procurar {termo}`:**
  - o termo limpo, de 2 a 120 letras;
  - só nos serviços conectados, cada parte com o seu erro, uma busca por vez (409);
  - os e-mails (`buscarEmails`), os arquivos (`arquivos`) e os compromissos (`eventos`, de 30 dias atrás a 11 meses à
    frente), até 10 de cada.
- **`/api/google/email {id}` e `/api/google/arquivo {id}`:**
  - o id conferido antes de qualquer pedido;
  - o serviço precisa estar na entrada (409);
  - o e-mail: o texto simples, os anexos só pelo nome e tamanho;
  - o arquivo: o texto, `cortado`, `legivel` e o `motivo` (PDF).
- **`/api/google/aviso`:** `{ titulo, inicio, local, antes }` cria; `{ tirar }` tira. Responde com os avisos e se o
  serviço de rotinas está ligado.
- **`/api/google/dia`:**
  - `avisos` fora do cache de 60 s (mudam na hora);
  - `servico` quando há avisos;
  - os arquivos do Drive com `id` e `legivel`, os e-mails com `naoLido`.
- **A opção `rotinas`** (a loja de rotinas, trocável nos testes).

## A página "Meu dia"

- **A caixa "Procurar":** os resultados em três listas (E-mails, Arquivos do Drive, Compromissos), com "Fechar a busca".
- **A coluna das ações** de cada linha: "ler", "abrir" e "avisar".
- **O leitor** (`<dialog>` pelo `abrirDialogo`):
  - o texto só por `textContent` (nada vira link nem imagem);
  - "Ouvir" com a voz do navegador; fechar para a voz;
  - "Abrir no Gmail/Drive" só com os endereços do Google;
  - a nota "Abrir aqui não marca o e-mail como lido".
- **O aviso:** o botão "avisar" nos compromissos com hora que começam daqui a mais de 6 minutos; marcado, vira
  "aviso 14:30". A janelinha pergunta 10 min, 30 min ou 1 hora, e tem "Tirar o aviso".
- **"Avisos marcados":** todos os avisos, com "tirar" (também os de compromissos que mudaram de hora no Google).
- **A faixa** "Os avisos só chegam com o serviço de rotinas ligado" e **Ligar agora** (`/api/automacoes/servico`).

## Testes

- **`tests/meuDiaBusca.test.js` (8):**
  - os avisos: a rotina e o texto limpo, não duplicar e trocar, as recusas, o teto de 50, tirar só os do "Meu dia";
  - a rota dos avisos, o dia com os avisos (também com o dia guardado) e o serviço;
  - a busca: o termo, os serviços, a janela da Agenda, as partes que falham, uma por vez;
  - o leitor: o id conferido, o texto sem HTML, os anexos só pelo nome, o PDF sem baixar, sem o Drive na entrada.
- **`tests/diaNavegador.test.js` (+1, num Chromium):** avisar, trocar o tempo, "Ligar agora", recarregar, tirar, o
  aviso de um compromisso que mudou de hora, procurar, ler o e-mail (o texto com `<img>` continua texto), ouvir e
  fechar, ler o documento e a busca com uma letra só.
- **Ajustados:** `tests/googleDrive.test.js` e `tests/meuDia.test.js` (o `id`/`legivel` dos arquivos e o `naoLido`),
  o teste do Drive no navegador ("ler" nos arquivos) e `tests/design.test.js` (a versão do APK).
- **As suítes inteiras:** 1568 testes no Node 22, no Node 24 e no fuso de São Paulo: 1567 passam, 1 pulado (o da
  pasta sem permissão, que só vale fora do root), nenhuma falha. O Node 20 não estava disponível neste ambiente.

## O que os testes acharam durante o trabalho

- **O título do aviso** passava com caracteres de controle (o ESC): a limpeza usada tirava só os invisíveis e os de
  direção. Agora tira também os controles C0.
- **"amanhã às 3"** virava uma data de verdade no `new Date`. Agora só uma data ISO com fuso passa.
- **Uma variável com o nome da função** (`avisar`) deixava o botão sem efeito (o print mostrou o erro no console).

## Limites

- **O Google de verdade** não foi testado (a rede deste ambiente não chega lá).
- **A notificação** usa o Termux:API, que não foi testado num celular. Os avisos precisam do serviço de rotinas ligado.
- **Um compromisso que muda de hora** no Google não leva o aviso junto: a lista "Avisos marcados" mostra todos, para
  tirar e marcar de novo.

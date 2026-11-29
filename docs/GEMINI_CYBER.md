# Gemini-Code Web e Gemini Cyber

A interface web unificada do projeto. A página inicial reúne os módulos e os comandos dos recursos que continuam sendo executados pelo Termux. O Gemini Cyber abre como uma aba dentro da mesma página, sem um segundo servidor ou uma segunda URL.

## Executar no Termux, Linux ou Windows

Na raiz do repositório:

```bash
npm install
npm run web
```

Abra no navegador: http://127.0.0.1:4177

O comando antigo `npm run cyber:web` continua disponível como alias de compatibilidade.

## Módulos

- **Gemini Cyber:** fila local de casos, fontes HTTPS, revisão humana, histórico de alterações e integridade dos registros.
- **Agente Gemini:** continua sendo executado pelo comando `gemini-code chat`.
- **Agentes e fluxos:** executados pelo comando `gemini-code agent run`.
- **Auditoria defensiva:** executada localmente com `npm run security:audit`.
- **Antivírus:** varredura sob demanda, consulta opcional por hash, quarentena reversível e vigilância de downloads; veja [ANTIVIRUS.md](ANTIVIRUS.md).
- **MinhaIA:** aplicativo Android em `mobile/MinhaIA`.
- **Diagnóstico:** executado com `gemini-code doctor`.

Os módulos de terminal e Android são apresentados como atalhos informativos; não são executados dentro do navegador.

## Dados, privacidade e segurança

Os dados do Cyber ficam em `~/.gemini-code/cyber/cases.json`, com diretório `0700` e arquivo `0600` em sistemas POSIX. O servidor escuta exclusivamente em `127.0.0.1`; não o exponha diretamente à internet.

O servidor valida o cabeçalho Host e exige uma origem local conhecida para operações que alteram dados (POST/PATCH/PUT/DELETE), reduzindo o risco de DNS rebinding e CSRF no painel local. O navegador deve abrir o endereço local informado pelo servidor.

### Evidências e histórico

- Cada fonte HTTPS adicionada recebe um identificador, data de registro e impressão digital SHA-256 dos metadados da referência.
- Fontes registradas são append-only: o painel não permite editar ou remover uma evidência já cadastrada. É possível acrescentar novas fontes.
- Alterações de estado e evidências geram eventos encadeados por SHA-256. O painel mostra se a cadeia está íntegra, se é um registro legado ou se houve alteração detectável.
- Casos existentes antes da trilha são identificados como **histórico legado**. O sistema não inventa integridade retroativa.
- O hash protege a integridade dos metadados registrados contra alterações não reconciliadas. Ele não prova que o conteúdo da página é verdadeiro, não certifica a identidade de quem publicou a fonte e não substitui assinatura digital, carimbo de tempo confiável, preservação forense ou cadeia de custódia formal.
- A fonte e o contexto são inseridos pelo operador. O sistema não faz uma captura automática do conteúdo, não verifica independentemente a alegação e não classifica um site como ilegal.

### Revisão humana

O estado **Fundamentado** só pode ser escolhido depois de o caso entrar em **Em análise** e possuir ao menos uma fonte HTTPS registrada. Essa regra organiza o fluxo; ela não é uma conclusão jurídica nem valida automaticamente a fonte. A classificação +18, isoladamente, não comprova infração ou ameaça técnica.

O painel não realiza exploração, brute force, negação de serviço, tentativa de derrubada, varredura invasiva ou bloqueio global. Bloqueios de navegação devem ser locais e limitados aos dispositivos administrados pelo usuário. Para incidentes de terceiros, registre evidências e encaminhe informações ao provedor, registrador, plataforma ou autoridade competente.

## Inicializadores USB

Consulte [usb/README.md](../usb/README.md). Os scripts para Windows, Termux e Linux/macOS iniciam manualmente o mesmo painel local. Eles não fazem autorun, não elevam privilégios e não controlam outros aplicativos.

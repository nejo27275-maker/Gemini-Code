# Gemini-Code Web e Gemini Cyber

A interface web unificada do projeto. A página inicial reúne os módulos e os comandos dos recursos que continuam sendo executados pelo Termux. O Gemini Cyber abre como uma aba dentro da mesma página, sem um segundo servidor ou uma segunda URL.

## Executar no Termux ou Linux

Na raiz do repositório:

```bash
npm install
npm run web
```

Abra no navegador do aparelho: http://127.0.0.1:4177

O comando antigo `npm run cyber:web` continua disponível como alias de compatibilidade.

## Módulos na página inicial

- **Gemini Cyber:** fila local de casos, fontes HTTPS e estados de revisão.
- **Agente Gemini:** continua sendo executado pelo comando `gemini-code chat`.
- **Agentes e fluxos:** executados pelo comando `gemini-code agent run`.
- **Auditoria defensiva:** executada localmente com `npm run security:audit`.
- **MinhaIA:** aplicativo Android em `mobile/MinhaIA`.
- **Diagnóstico:** executado com `gemini-code doctor`.

Os módulos de terminal e Android são apresentados como atalhos informativos; não são executados dentro do navegador.

## Dados e segurança

Os dados do Cyber ficam em `~/.gemini-code/cyber/cases.json`, com permissões restritas. O servidor escuta somente em `127.0.0.1`; não o exponha diretamente à internet.

O painel aceita links HTTPS como evidência, exige evidência registrada antes de marcar um caso como fundamentado e não faz varredura invasiva, exploração, negação de serviço, tentativa de derrubada ou bloqueio global. Conteúdo adulto, por si só, não comprova crime nem ameaça técnica. Os estados e links são inseridos pelo operador e não representam verificação automática independente.


## Inicializadores USB

Consulte [usb/README.md](../usb/README.md). Os scripts para Windows, Termux e Linux/macOS iniciam manualmente o mesmo painel local. Eles não fazem autorun, não elevam privilégios e não controlam outros aplicativos.

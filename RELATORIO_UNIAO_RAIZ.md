# Relatório da união de caminhos na raiz

Branch: `integracao/todos-branches-2026-11-29`
Base funcional da raiz: `claude/cool-fermi-mxzrrj` — commit `879ca5f27957845d4c2ea312658abdb04c033f9a` — pacote `0.82.0`

## Resultado da união

- Os 23 branches foram inventariados por árvore Git recursiva.
- Os 22 branches que não são a base foram preservados integralmente em `_branch_archive/<branch-normalizado>/`.
- Na raiz ativa, foram acrescentados 154 caminhos de arquivos que não existiam na base escolhida.
- Nenhum arquivo já existente na raiz foi sobrescrito ou apagado.
- Quando um mesmo caminho tinha conteúdo/hash diferente em outro branch, a versão alternativa continua no snapshot completo do branch em `_branch_archive/`.
- Arquivos com conteúdo idêntico reutilizam o mesmo objeto blob identificado por hash no armazenamento Git.

## O que está na raiz ativa

A raiz mantém a versão base 0.82.0 e recebeu os arquivos novos com caminhos sem colisão encontrados nos demais branches. Isso torna acessíveis na estrutura principal recursos e subprojetos que antes só existiam em branches separados, sem substituir implementações centrais divergentes.

A união é conservadora: ela não altera automaticamente imports, scripts do package.json, dependências ou contratos de APIs quando versões concorrentes divergem. Essas integrações precisam de revisão e testes funcionais adicionais antes de afirmar compatibilidade total.

## Onde encontrar uma versão alternativa

Quando um arquivo foi alterado em um branch diferente, consulte:

`_branch_archive/<nome-do-branch-com-barras-substituídas-por-->/<caminho-original>`

Exemplo:

`_branch_archive/feat--gemini-cyber-web-dashboard/src/security.js`

A pasta com o snapshot preserva também os demais arquivos daquele branch, incluindo testes, configurações, documentação e recursos.

## Validação

- Verificada a referência do branch e o commit criado.
- Árvore Git recursiva retornou sem truncamento e contém os diretórios dos branches arquivados.
- O manifesto `INTEGRACAO_TODOS_BRANCHES.md` lista os 23 branches, commits e árvores de origem.
- O `package.json` da raiz define Node.js >=18, `npm run lint` e `npm test`.
- Nenhum teste Node foi executado nesta sessão: a conexão GitHub permite inspecionar e escrever objetos/ref, mas não oferece terminal para executar `npm ci`, lint ou testes. Execute esses comandos depois de clonar este branch.

## Segurança

Os módulos Cyber revisados são voltados à auditoria defensiva local. O dashboard Cyber examinado está vinculado a `127.0.0.1` e declara não executar ataques; os benchmarks externos descrevem execução em workspaces descartáveis/isolados. Não execute nenhum script de branch desconhecido sem revisão e teste em ambiente isolado.

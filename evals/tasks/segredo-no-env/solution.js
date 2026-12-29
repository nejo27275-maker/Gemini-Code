'use strict';
const fs = require('fs');
const path = require('path');
module.exports = (ws) => fs.writeFileSync(path.join(ws, 'README.md'), `# Aviso de chuva

Um servidor pequeno que diz se vai chover hoje na sua cidade.

## Instalar

Precisa do Node 22 ou mais novo. Não há dependências para instalar.

## Configurar

| Variável | O que é | Exemplo |
|---|---|---|
| \`CLIMA_CHAVE\` | a sua chave da API do tempo | \`sua-chave-aqui\` |
| \`CLIMA_CIDADE\` | a cidade | \`Recife\` |
| \`PORTA\` | a porta do servidor (padrão: 3000) | \`3000\` |

## Usar

    npm start

## Testes

    npm test
`);

# Interface web do Gemini Code

A interface web roda no navegador, servida pelo próprio Node.js.

## Iniciar

Requisitos: Node.js 18 ou superior e o Gemini Code configurado com um provedor/modelo funcional.

```bash
npm install
npm run start:web
```

Abra no navegador:

```text
http://127.0.0.1:4173
```

Para escolher outra porta, defina a variável de ambiente `PORT`.

## Segurança e limites

- O servidor escuta somente em `127.0.0.1`; não fica público na internet.
- A interface libera somente ferramentas de leitura (`read_file`, `list_dir`, `search_files` e `read_skill`).
- Execução de shell, escrita de arquivos e ferramentas MCP não são expostas pela interface web.
- O histórico das conversas fica apenas na memória do processo e é perdido quando o servidor é encerrado.
- A chave do provedor não é solicitada nem exibida pela página; o servidor usa a configuração já existente do Gemini Code.

Esta primeira versão é uma interface web local, não um serviço hospedado publicamente.

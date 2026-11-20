# Gemini Cyber Web

Painel web local-first para organizar investigações defensivas e denúncias com evidências.

## Executar no Termux ou Linux

```bash
node cyber-web/server.js
```

Abra no navegador do aparelho: http://127.0.0.1:4177

Opcional: `GEMINI_CYBER_PORT=5000 node cyber-web/server.js`.

Os dados ficam em `~/.gemini-code/cyber/cases.json`, com permissões restritas. O servidor escuta somente em `127.0.0.1`; não o exponha diretamente à internet. Acesso remoto exige autenticação, HTTPS e controle de acesso revisado.

## Recursos

- Fila local com auditorias públicas de proteção de menores para XVideos e Pornhub, sem presumir infração.
- Registro de justificativas e links HTTPS de fontes públicas.
- Estados: pendente, em análise, fundamentado, não confirmado e encaminhado.
- Exige evidência registrada antes de marcar um caso como fundamentado.
- Interface responsiva para navegador de celular e computador.

## Limites

Não faz varredura invasiva, exploração, negação de serviço, tentativa de derrubada, publicação automática de acusações ou bloqueio global. Conteúdo adulto, por si só, não é prova de malware ou crime. Estados e links são inseridos pelo operador e não representam verificação automática independente.

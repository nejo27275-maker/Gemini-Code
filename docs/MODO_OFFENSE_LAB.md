# Gemini Code — Modo Offense (Offense Lab)

O **Offense Lab** é a reconstrução segura do conceito de segurança ofensiva para treinamento. Ele permite exercitar, em cenários sintéticos, como controles defensivos devem reagir a situações comuns.

## Executar

Na pasta do projeto:

```bash
npm run offense -- list
npm run offense -- run all
npm run offense -- run autorizacao
```

Cenários disponíveis:

- `segredos`: verifica se uma credencial fictícia é mascarada.
- `autorizacao`: simula a recusa de um papel sem privilégio em um recurso administrativo.
- `entrada`: confere limites de tamanho e caracteres de controle em valores sintéticos.
- `cabecalhos`: identifica cabeçalhos de segurança ausentes em objetos de exemplo.

## Limites técnicos e de segurança

- Todo o laboratório roda localmente e em memória.
- Não recebe domínio, URL ou endereço IP como alvo.
- Não abre conexões de rede, não faz varredura externa e não envia tráfego.
- Não executa shell, payloads, exploração, força bruta ou negação de serviço.
- Não acessa, altera ou apaga arquivos de outros projetos.
- Os resultados são identificados como **SIMULADOS**; não são um pentest real, prova de segurança ou certificação.

O Gemini Cyber defensivo continua separado e preservado. O Offense Lab não o substitui nem altera suas permissões.

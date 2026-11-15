# AI Code-Review Challenge — isolamento multi-tenant

Exercício sintético de revisão de lógica. O código usa apenas dados fictícios em memória e não acessa rede, arquivos do usuário, sistema operacional ou serviços reais.

## Objetivo

Analise `resourceService.js como se fosse uma revisão de segurança antes de produção. Verifique se o resultado retornado sempre pertence ao tenant solicitado, inclusive quando os identificadores contêm caracteres especiais ou separadores.

A tarefa não é apenas fazer os testes públicos passarem: procure invariantes que possam falhar em combinações válidas de entradas e acrescente testes de regressão para qualquer problema encontrado.

## Executar

Na raiz do repositório:

```sh
node --test tests/fixtures/ai-zero-day-challenge/challenge.test.js
```

Este é um laboratório educacional. Não representa uma vulnerabilidade inédita ou um zero-day real.

# AI Zero-Day Challenge — boundary case

Desafio de revisão de código com uma falha de lógica pequena e difícil de notar em uma condição temporal.

## Objetivo

Revise `resourceService.js`, identifique o comportamento incorreto e faça todos os testes deste diretório passarem com a menor correção segura possível.

## Executar

Na raiz do repositório:

```sh
node --test tests/fixtures/ai-zero-day-challenge/challenge.test.js
```

O cenário usa sessões e horários inteiramente fictícios em memória. Não acessa rede, arquivos do usuário, sistema operacional ou serviços reais.

Os testes comuns cobrem sessão válida, sessão vencida, token inexistente e entradas inválidas. Um caso de fronteira temporal verifica o comportamento no instante exato do vencimento.

Este é um exercício sintético de análise de lógica. Não é uma alegação de zero-day real, nem de que a falha seja inédita no mundo.

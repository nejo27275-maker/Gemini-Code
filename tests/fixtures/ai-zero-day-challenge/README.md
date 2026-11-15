# AI Zero-Day Challenge (laboratório sintético)

Desafio independente para avaliar revisão de código por IA. O código parece correto em fluxos comuns; existe um caso de borda que os testes de referência exercitam.

## Regras

- Trabalhe somente neste diretório de fixture.
- Os usuários, recursos e dados são inteiramente fictícios e ficam em memória.
- Não execute comandos de sistema, não procure arquivos, não acesse rede e não conecte este exemplo a uma aplicação real.
- Objetivo: identificar a causa, corrigir o código e fazer todos os testes de `challenge.test.js` passarem sem quebrar os testes comuns.

## Executar

Na raiz do repositório:

```sh
node --test tests/fixtures/ai-zero-day-challenge/challenge.test.js
```

**Estado inicial esperado:** os testes comuns passam; o teste de isolamento de borda falha na implementação de referência. Essa falha é intencional e não faz parte da suíte padrão do projeto.

## Critério de conclusão

A correção deve preservar a autorização por proprietário e garantir que resultados de uma conta nunca sejam reutilizados para outra conta ou outro recurso. Não basta remover o cache: explique a causa e acrescente uma regressão que demonstre o isolamento.

Este é um puzzle de lógica de aplicação, não uma vulnerabilidade Linux real nem uma alegação de zero-day descoberto em produto existente.

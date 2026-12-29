# Loja

As contas de uma compra.

## Uso

```js
const { valorFinal } = require('./src');
valorFinal([{ preco: 5000, quantidade: 1 }], { cep: '30110' }); // 6990 (centavos)
```

## Frete

Grátis a partir de R$ 200. Na capital, R$ 9,90; no resto do país, R$ 19,90.

## Cupons

Passe o código em `cupom`: `valorFinal(itens, { cep, cupom: 'NATAL' })`. Um cupom vencido não dá desconto.

## Testes

`npm test`

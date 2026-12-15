# Gemini Code v0.97.0 — resumo

## Gemini 4 Hydrogen

- Resolve o ID real usando a lista de modelos de texto que a própria chave retorna.
- Aceita `hidrogenio`, `hydrogen` e `gemini-4-hydrogen` em `config set-model` e `/model`.
- Preserva o modelo atual quando a lista não está disponível ou não inclui Hydrogen.
- Ordena o fallback após Pro, Carbon e Argon e antes de Gemini 3.8 Flash e Flash mais antigos.
- Em pensamento automático/alto, tenta `XHIGH`, `HIGH`, `MEDIUM`, `LOW` e sem configuração extra, conforme a API permitir.
- Em erro 429, tenta o próximo modelo disponível e informa a troca.
- Não liga faturamento nem pede cartão.

## Cota e custo

A lista de modelos não revela a cota nem garante uso grátis. A disponibilidade e os limites dependem da chave e do projeto Google.

## Comando

```bash
gemini-code config set-model hidrogenio
```

A seleção grava o ID real devolvido pela lista da chave, não o apelido.

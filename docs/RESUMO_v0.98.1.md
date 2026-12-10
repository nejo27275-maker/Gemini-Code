# Gemini Code v0.98.1 — resumo

- Pensamento: após as recusas de `XHIGH`, `HIGH` e `MEDIUM`, a chamada final sem `thinkingConfig` não recebe um quarto aviso genérico; os avisos específicos permanecem.
- Fallback: o aviso de que a chave não lista Hydrogen só é emitido quando o modelo que falhou era Hydrogen. Fallbacks iniciados por Flash não geram esse aviso adicional.

Nenhuma função foi adicionada. Nenhum teste foi removido ou enfraquecido. O ID do Hydrogen continua vindo da lista real da chave; faturamento não é ativado e cartão não é solicitado.

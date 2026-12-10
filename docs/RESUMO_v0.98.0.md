# Gemini Code v0.98.0 — resumo

## Correções

- Incluídos os apelidos `hidrogen` e `HIDROGEN`.
- Ao recusar `XHIGH`, o Hydrogen informa em português simples que o raciocínio máximo não foi aceito e tenta `HIGH`.
- A negociação tenta `XHIGH`, `HIGH` e `MEDIUM`; se todos forem recusados, envia a chamada seguinte sem `thinkingConfig`.
- O aviso genérico de Hydrogen em uso é adiado para não esconder a mensagem de negociação do pensamento.
- O modo contínuo faz no máximo duas tentativas totais: modelo inicial e uma reserva.

## Ranking e fallback

- Quando o catálogo da chave inclui Hydrogen, permanece o ranking automático Pro, Carbon e Argon acima de Hydrogen, seguido pelos Flash.
- Quando Hydrogen não aparece no catálogo, mantém-se a reserva tradicional: a mesma família vem primeiro e Flash fica antes de Pro.
- Quando o próprio Hydrogen esgota a cota, os reservas elegíveis são somente Flash e Flash-Lite; Pro, Carbon e Argon não entram na fila.
- O comparador nunca trata tipos fora da fila como prioridade máxima por causa de um índice `-1`.

## Garantias preservadas

- O ID do Hydrogen continua sendo resolvido exclusivamente pelo catálogo retornado pela chave.
- Nenhum ID presumido é gravado; ausência de Hydrogen preserva o modelo configurado.
- Nenhum faturamento é ligado, nenhum cartão é solicitado e não há garantia de cota gratuita.

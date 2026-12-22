# Gemini Code v0.103.0 — resumo

## A escrita

- **O que a IA escreve:** contas de verdade (frações, raízes, potências), listas dentro de listas, tabelas e código no lugar certo, sem os sinais piscando enquanto a resposta chega. Dinheiro continua dinheiro. No terminal, a mesma leitura, com cores.
- **"Corrigir a escrita":** um botão na caixa conserta acentos, vírgulas e ortografia, mostra o que mudou e desfaz. Nunca muda número, link, código nem o sentido.
- **A caixa do chat:** o corretor do teclado funciona nela, o rascunho volta depois de recarregar, o que você escreve com a IA respondendo vai em seguida, e um texto comprido não é cortado.

## Mais rápida

- **Do toque à primeira palavra, na versão web:** de uns 3,6 s para uns 0,6 s (0,5 s nas mensagens seguintes), com um Gemini de mentira de 300 ms e uma rede simulada de 150 ms. O tempo do Google vem a mais, igual para os dois.
- **Como:** a pergunta vai direto (só um pedido de criar algo passa antes pelo "Melhorar o pedido"), um pedido simples pensa pouco, a conexão abre quando você começa a escrever, e o navegador não pede mais a permissão do Google a cada mensagem.
- **O site da Vercel** abre da cópia do aparelho em uns 0,1 s da segunda vez em diante. Uma versão nova avisa: "Uma versão nova do site está pronta. Atualizar".
- **A voz** começa na primeira frase pronta.

## Com mais informação

- A resposta primeiro, e depois o porquê, os números, um exemplo, os passos e os cuidados.
- O tamanho no topo do chat (curta, na medida, completa) e os botões "Mais detalhes", "Dê um exemplo", "Mais simples" e "Resuma".
- Embaixo de cada resposta, quanto demorou, quem respondeu e os tokens.

## Inclui

- Testes novos: os núcleos da escrita e da resposta (com entradas hostis), a tela aos pedaços igual à desenhada de uma vez no Chromium, a correção, o rascunho, a fila, a conexão, a voz e a versão nova do site.
- Testes que esperavam o comportamento antigo foram mudados para o novo: a pergunta com um pedido só, o cache do site e os campos novos da resposta. Nenhum foi removido.

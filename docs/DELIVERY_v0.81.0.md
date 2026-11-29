# Entrega v0.81.0 — o que o leitor de tela e o controle por voz usam, conferido em todas as páginas

Pedido: "continua de onde parou e melhora ainda mais". A auditoria da 0.80.0 já cobria o contraste, os toques, o
teclado e os títulos. Agora ela confere também o que o TalkBack e o controle por voz usam, e se as páginas respeitam o
"menos movimento" do celular.

## O que ela achou e foi corrigido

- **Automações (`automacoes.js`, `automacoes.css`):** o problema e a correção.
  - **O problema:** cada nó do quadro era um `div role="button"` com os botões "+" dentro. O papel de botão faz o
    leitor de tela tratar o conteúdo como texto, e o "+" (adicionar o próximo nó) não era anunciado. O nome do nó
    também não continha o texto que aparece nele.
  - **Agora:** o nó é um `role="group"` com o nome dele e dois controles separados. O `<button class="no-principal">`
    (o ícone, o tipo, o nome e o resumo, em `span`, que é o que cabe num botão) abre o nó. O "+" fica ao lado.
  - **O que continua igual:**
    - o arrastar (o `pointerdown` no quadro acha o nó por `.no`);
    - o clique do mouse ao soltar;
    - o Enter, que agora é o do próprio botão, um clique do teclado (`detail` 0);
    - o Delete no botão do nó;
    - o visual.
  - **O contorno do teclado** envolve o cartão inteiro (`.no:has(> .no-principal:focus-visible)`). Sem `:has`, ele fica
    no botão.
  - **O teste do navegador das Automações** passou a usar um Enter de verdade (CDP) no botão do nó, em vez de um
    `keydown` de mentira.

## As checagens novas (`tests/auditoriaPagina.js` `auditar()`)

Elas valem em todas as páginas, nas 5 combinações de tela e tema, e nos 17 estados:

- cada `aria-labelledby`, `aria-describedby`, `aria-controls`, `aria-owns`, `aria-activedescendant`,
  `aria-errormessage`, `aria-details` e `label for` aponta para um id que existe;
- os valores de `aria-pressed`, `aria-expanded`, `aria-selected`, `aria-checked`, `aria-hidden`, `aria-current`,
  `aria-live`, `aria-modal`, `aria-disabled`, `aria-busy`, `aria-invalid`, `aria-haspopup` e `aria-orientation` são os da
  especificação, e cada `role` existe;
- as abas ficam numa lista de abas e têm `aria-selected`;
- nada interativo dentro de um botão ou de um link;
- nenhum `tabindex` positivo;
- **o nome contém o texto visível** (WCAG 2.5.3): num controle com `aria-label` e um texto de pelo menos duas letras
  que aparece, o nome tem que conter esse texto, sem contar o que está em `aria-hidden` (os ícones);
- todo diálogo aberto tem nome.

## Os testes novos

- **"Menos movimento"** (`tests/paginasAuditoria.test.js`, num Chromium): com `prefers-reduced-motion: reduce`,
  nenhuma das 11 páginas nem a versão web deixa uma animação sem fim rodando (`document.getAnimations()`).
- **O app instalado** (`tests/site.test.js`): todo arquivo que uma página carrega, e todo `new Worker('/...')` dos
  scripts, está no `ARQUIVOS` do service worker. O teste do design já conferia o outro lado (tudo o que a lista guarda
  é servido).
- **Conferido que pegam:**
  - com o nó antigo das Automações, a auditoria acusa o "+" dentro do nó e o nome sem o texto visível;
  - sem a regra que para o ponto pulsante da voz, o de "menos movimento" acusa a animação `piscar`;
  - sem o `xadrez-motor.js` na lista, o do cache acusa a página e o Worker.
- **As checagens novas não acharam mais nada** nas outras páginas e estados: o ARIA das páginas já estava certo.
- **Ajustados:**
  - `tests/paginasEstados.test.js`: o nó se abre pelo botão principal;
  - `tests/automacoesNavegador.test.js`: o Delete e o Enter no botão do nó;
  - `tests/design.test.js`: a versão do APK.
- **As suítes inteiras:** 1680 testes no Node 22, no Node 24 e no fuso de São Paulo.
  - 1679 passam e nenhum falha.
  - 1 é pulado: o da pasta sem permissão, que só vale fora do root.
  - Os testes de navegador rodaram de verdade nas três, não foram pulados.
  - O Node 20 não estava disponível neste ambiente.
- **As checagens:** ESLint sem nenhum problema, a varredura de segredos limpa, o autoteste das avaliações 7/7 e o teste
  de higiene do código.
- **O print** do foco do teclado no nó: o contorno no cartão inteiro, e no "+" depois do próximo Tab.

## Limites

- **O TalkBack de verdade não foi testado.** A auditoria confere a estrutura que ele usa (papéis, nomes, referências),
  não o que ele fala.
- **"Menos movimento"** é conferido nas páginas paradas. Uma animação que só começa num estado (a esfera ouvindo)
  segue a mesma regra do CSS, mas não é medida.
- **O nome que contém o texto visível** só vale para controles com `aria-label`; os outros já têm o próprio texto como
  nome.
- **O celular de verdade** não foi testado, nem o Node 20, e o CI do GitHub não roda (cobrança da conta).

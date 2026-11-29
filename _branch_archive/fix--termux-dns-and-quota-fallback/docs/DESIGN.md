# Criador de design (como o Figma) — v0.59.0

Telas de app, sites, posts, cartazes e desenhos à mão, no navegador do celular ou do computador, com a IA vendo o
quadro e mexendo nele.

```bash
gemini-code design                  # abre o criador no navegador (sobe o site, ou abre no site que já está aberto)
gemini-code design meu-app          # abre (ou cria) o design "meu-app"
gemini-code site --design --abrir   # o mesmo, pelo comando do site
gemini-code design lista            # os designs desta pasta (designs/)
gemini-code design exportar meu-app --formato svg|html|json [--quadro ID] [--saida ARQ]
gemini-code design app ./gemini-design   # o criador sozinho, para o iPhone e qualquer navegador
gemini-code design aliado           # cria o aliado "designer"
```

No site, o botão **Design** do topo do chat abre o criador com a mesma conversa.

## O que dá para fazer

- **Quadros** do tamanho de celular, tablet, computador, post (quadrado e retrato), story, capa do YouTube e A4. O que
  passa da borda é cortado (dá para desligar).
- **Formas:** retângulo (cantos redondos, borda contínua, tracejada ou pontilhada, sombra), elipse, linha e seta
  (ponta num lado ou nos dois). Shift mantém a proporção e os ângulos de 45°; Alt desenha a partir do centro.
- **Desenhar à mão:**
  - **lápis**: traço fino e suave;
  - **pincel**: com caneta (S Pen, Apple Pencil), fica mais grosso onde você aperta mais;
  - **marca-texto**: grosso e transparente;
  - **caneta de curvas** (como a do Figma): toque para cada ponto, arraste para curvar, toque no primeiro ponto para
    fechar, no último (ou Enter) para terminar;
  - **borracha**: passe por cima dos traços.

  O desenho usa todos os pontos que a tela manda (`getCoalescedEvents`), então o traço não sai quebrado.
- **Letras:** fonte (as do aparelho ou uma sua, em TTF, OTF, WOFF ou WOFF2), tamanho, peso (fina a preta), itálico,
  sublinhado, riscado, espaço entre as letras, altura da linha, alinhamento (esquerda, centro, direita, justificado),
  caixa (MAIÚSCULAS, minúsculas, Cada Palavra), cor, contorno nas letras, sombra e largura fixa (as linhas quebram).
  A fonte enviada vai junto no design, no PNG, no SVG e no site exportado. Uma fonte que o aparelho não tem aparece
  marcada na lista.
- **Imagens:** do aparelho, coladas (Ctrl+V) ou arrastadas para a tela. Ajuste cobrir, caber ou esticar e cantos
  redondos. Imagens grandes são reduzidas para no máximo 2400 px.
- **Mexer:** selecionar (clique, Shift+clique, arrastar uma área), mover com encaixe nas bordas e nos centros (as guias
  vermelhas), redimensionar pelas alças (também girado), girar (Shift: de 15 em 15°), alinhar e distribuir, frente e
  trás, duplicar (Ctrl+D ou Alt+arrastar), copiar e colar, travar e esconder (painel de camadas), setas do teclado
  (Shift: de 10 em 10).
- **Tela:** zoom com dois dedos ou Ctrl+roda, arrastar com a mão (H, espaço ou o botão do meio), Shift+1 vê tudo,
  Shift+2 vê a seleção.
- **Desfazer e refazer** (Ctrl+Z, Ctrl+Shift+Z): até 150 passos.
- **Salvar:** sozinho, 1,5 s depois de cada mudança, e ao sair da página.
- **Exportar:** PNG (1x a 4x), SVG (com as fontes dentro), **site** (um HTML de uma página, com os textos de verdade,
  que se ajusta à largura da tela) e o arquivo do design (`.design.json`, para abrir em outro aparelho).

Atalhos: V mover · H mão · F quadro · R retângulo · O elipse · L linha · Shift+L seta · T texto · P caneta ·
Shift+P lápis · B pincel · M marca-texto · E borracha · I imagem.

## A IA no quadro

O botão **IA** abre a conversa ao lado do quadro. Ao pedir:

1. o design é salvo;
2. a página manda a **imagem** do quadro em foco (o selecionado, o de quem está selecionado, ou o único) junto do
   pedido. A imagem fica só na memória do servidor, como as fotos da conversa;
3. o servidor junta ao pedido o **estado do quadro em texto** (cada elemento com id, tipo, posição, tamanho, texto,
   fonte e cores) e liga a ferramenta `design` nesta execução;
4. a IA muda o quadro pela ferramenta `design`, e a página recarrega na hora (evento `design`);
5. enquanto a IA trabalha, o quadro fica travado para você. **Desfazer** volta ao que era antes da IA.

Pedidos que funcionam bem: "o que é este desenho?", "transforma o meu rabisco numa tela de verdade", "melhora as
cores e o alinhamento", "faz uma tela de login", "põe um botão de entrar no fim".

Se a conversa do site estiver com um aliado sem a ferramenta `design`, a IA vê o quadro mas não mexe nele. O painel
mostra com quem você conversa e tem um botão para voltar ao agente geral.

### A ferramenta `design` (para o agente e os aliados)

Ações: `listar`, `ver`, `criar`, `adicionar`, `mudar`, `remover` e `exportar`.

- **Coordenadas:** com `quadro` (o id de um quadro), as coordenadas de `ver`, `adicionar` e `mudar` são relativas ao
  canto de cima à esquerda dele, e os elementos novos moram nele.
- **Centralizar um texto num quadro:** `x: 0`, `w` = a largura do quadro, `larguraFixa: true` e `alinhamento: "centro"`.
- **Ids:** os elementos novos podem trazer um `id` próprio, para um texto apontar o quadro novo no `pai` na mesma
  chamada.
- **Imagem:** `{ tipo: "imagem", arquivo: "foto.png" }` põe uma imagem do projeto. Ela é conferida pelos bytes (PNG,
  JPEG, WebP, GIF), até 6 MB, nunca um arquivo protegido do gemini-code.
- **Mover um quadro** leva junto o que mora nele; **apagar um quadro** apaga o que mora nele.
- **Exportar** cria sempre um arquivo novo (em `designs/exportados/` ou em `saida`, que não pode existir).
- **É sob demanda:** entra no aliado "designer" (preset `design`), com
  `gemini-code config ferramentas-extras design`, ou quando você conversa pela página de design. No `/passo` do
  terminal, cada mudança mostra o que entra, muda ou sai, e pergunta.

## Onde ficam os designs

Em `designs/<nome>.design.json` na pasta onde o site foi aberto (no Termux, normalmente a sua pasta inicial). A versão
anterior de cada um fica em `<nome>.design.json.bak`.

- **Gravação atômica:** cada gravação vai para um arquivo temporário e depois troca de nome.
- **Duas abas ou a IA ao mesmo tempo:** cada versão tem uma marca. Se o design mudou desde que a página abriu, ela não
  grava por cima: carrega a versão nova, e **desfazer** volta à sua.
- **Limites:**
  - até 5000 elementos;
  - 300 mil pontos de traço no design inteiro;
  - 6 MB por imagem e 24 MB de imagens;
  - 8 fontes (12 MB);
  - 48 MB por arquivo.

## Segurança

- **Tudo o que entra passa por um validador** antes de ir para a tela ou para o disco: um arquivo aberto, o que a IA
  manda, o que é colado. Ele aceita:
  - só campos conhecidos;
  - números com limite;
  - cores só em hexadecimal;
  - nomes de fonte só com letras, números, espaço, ponto, `_` e `-`;
  - imagens e fontes só como `data:` dos tipos certos.

  O SVG e o site exportados escapam todo texto: um design não consegue pôr script, CSS ou um link de fora numa página.
- **A pasta `designs`** nunca pode ser um link. O arquivo é aberto sem seguir link, e só se for um arquivo comum.
- **A página do site:**
  - continua com a CSP fechada (só arquivos nossos);
  - mostra o texto da IA pelo Markdown seguro do site, montado elemento por elemento;
  - deixa a API do design só com a chave da execução.
- **O app sozinho** só fala com `generativelanguage.googleapis.com`, que é a CSP dele. A chave do Gemini vai no
  cabeçalho `x-goog-api-key`, nunca no endereço, e fica só no aparelho.

## O app sozinho (iPhone e qualquer navegador)

`gemini-code design app PASTA` grava o criador inteiro numa pasta, sem precisar do gemini-code:

- os designs ficam no próprio aparelho (IndexedDB);
- a IA usa a sua chave do Gemini;
- abre sem internet (service worker).

Para o iPhone, publique a pasta num endereço https (GitHub Pages, Netlify Drop, Cloudflare Pages). Depois, no Safari,
toque em Compartilhar › "Adicionar à Tela de Início". O passo a passo vai no `LEIA-ME.txt` da pasta.

**Não é um app da App Store:** um app nativo de iPhone precisa de um Mac com o Xcode e de uma conta de desenvolvedor
da Apple.

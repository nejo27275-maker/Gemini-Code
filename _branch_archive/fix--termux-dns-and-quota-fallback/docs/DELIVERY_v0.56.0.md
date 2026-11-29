# Entrega v0.56.0 — holograma de pirâmide

- **O que é:** a foto ou o vídeo em quatro vistas em volta do centro da tela, para ver com o aparelho deitado e uma
  pirâmide transparente em cima (`src/holograma.js`, comando `gemini-code holograma`, guia em `docs/HOLOGRAMA.md`).
- **As quatro vistas:** norte espelhada na horizontal, sul espelhada na vertical, oeste transposta e leste transposta
  pela outra diagonal. O topo de cada uma aponta para fora, e cada uma está espelhada, porque o lado da pirâmide é um
  espelho a 45°.
- **Foto:** ImageMagick, numa passada. A foto é endireitada, convertida para sRGB (cores de iPhone) e posta sobre
  preto. A localização (EXIF) sai.
- **Vídeo:** ffmpeg, com o som. Vídeo HDR é convertido para cores normais, como na edição.
- **Foto que gira** (`--girar`): o ImageMagick prepara a vista e o ffmpeg anima.
- **A borda que some:** uma moldura em PNG montada pelo próprio programa (sem depender de filtro), usada igual na foto
  e no vídeo. Ela acompanha o tamanho da imagem dentro da vista.
- **A pirâmide** (`holograma molde`): as medidas para a tela (lado menor = tela/6, lado maior = tela, lados a 45°) e
  o molde `.svg` em milímetros de verdade: em leque até caber na folha, uma face só depois, e só as medidas quando
  não cabe.
- **Ferramentas:** a ação `holograma` em `imagem` e em `video`, e `molde_holograma` em `imagem`. O resultado aparece
  na página do modo site.
- **Site:** o modo holograma da página de voz. A esfera é desenhada uma vez e copiada nas quatro vistas, em pixels
  inteiros. A tela fica acesa (wake lock) e cheia; o toque na tela é o microfone; sair solta tudo.
- **Regras** (`AGENTS.md`): as mesmas da mídia (formato explícito, arquivo sempre novo, nada em pasta protegida), e
  nenhum texto da pessoa ou do modelo entra num filtro ou no molde.
- **Testes:** +21 (`holograma.test.js`), com um observador simulado, ImageMagick, ffmpeg e Chromium de verdade.
- **Não testado:** um celular de verdade com uma pirâmide de verdade.

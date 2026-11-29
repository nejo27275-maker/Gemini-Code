# Entrega v0.53.3 — o ffmpeg quebrado por uma atualização pela metade, e o comando de instalar certo

- **O que aconteceu no Termux:** o `pkg install ffmpeg`, com o Termux desatualizado, subiu o ffmpeg para a 9.0.2 e
  deixou o `libplacebo` para trás ("library libplacebo.so.387 not found"). O conserto é `pkg upgrade`.
- **O comando de instalar:** o `pkg upgrade` vem antes e sozinho; as linhas do gemini-code vêm num segundo bloco (PR,
  `README.md`, `docs/MODO_SITE.md`).
- **A mensagem certa** (`src/bibliotecaQuebrada.js`, `dicaDeBiblioteca`):
  - reconhece o linker do Android, do Linux e do macOS;
  - diz "Atualize tudo junto com pkg upgrade" no Termux, e "atualize os pacotes do sistema" fora dele;
  - vale em `video.rodar` (todo vídeo), em `imagem.rodar` (toda foto e a prancheta) e no `videoEdicao.info`, que antes
    lia o ffmpeg quebrado como "vídeo sem imagem".
- **A prancheta:** com o PNG falhando, o SVG fica salvo e o motivo aparece (no comando e para o modelo).
- **Fotos no ImageMagick 7 (HDRI):** cada conta de cor é seguida de `-clamp`, porque o 7 não corta os valores sozinho
  e as partes claras podiam sair com a cor errada. No 6, não muda nada.
- **Testes:** +4 (`bibliotecaQuebrada.test.js`, com a mensagem de verdade do Termux, e o corte das cores em
  `imagemEdicao.test.js`).
- **Conferido lendo o código:** as opções de foto e de vídeo contra o ImageMagick 7 e o ffmpeg 7 a 9, e as APIs do Node
  removidas nas versões novas.
- **Não testado:** o ImageMagick 7.1.2 e o ffmpeg 9 de verdade (aqui há o 6.9 e o 6.1, e não deu para baixar os novos).

# Entrega v0.57.1 — "Tela cheia" e o CI verde no computador novo do GitHub

- **"Tela cheia"** (`telaCheia` em `src/site/publico/comum.js`): o botão de cada foto e vídeo da conversa abre a mídia
  num fundo preto, na tela inteira, com a tela acesa (wake lock) e o vídeo em repetição sem controles. Usa a mesma
  URL `blob:` do cartão (nenhum pedido novo ao servidor). Fecha com toque, Esc ou ao sair da tela cheia, e solta tudo.
- **`textos` como o `strings`:** um texto longo conta uma vez (guarda o começo, até 4.096 caracteres); o resultado
  traz `totalAscii` e `totalLargo`.
- **HDR:** `MARCAS_SDR` leva também `-x264-params colorprim=bt709:transfer=bt709:colormatrix=bt709`.
- **CI:** a saída dos testes vai também para um arquivo, e um passo que só roda na falha mostra os `not ok` com o motivo.
- **Por que quebrou:** o runner `ubuntu-latest` mudou entre as execuções de 11/11/2026 (o `/bin/ls` virou um programa
  grande e o ffmpeg ficou mais novo). Este ambiente não consegue baixar esse ffmpeg nem esse `ls`; as correções foram
  reproduzidas aqui com arquivos montados para o caso, e o CI confere de verdade.

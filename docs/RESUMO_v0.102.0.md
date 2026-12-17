# Gemini Code v0.102.0 — resumo

## Áudios e vídeos no chat da versão web (Vercel)

- **Áudios:** pelo clipe, colando ou arrastando (MP3, M4A, OGG, WAV, FLAC). A IA ouve cada um, com o nome e a duração. O navegador refaz o som em Opus (16 kHz, mono) antes de ele sair do aparelho, sem as etiquetas do arquivo. Até 10 minutos por áudio.
- **Vídeos:** MP4, WebM e MOV. A IA vê um quadro por segundo (até 32), cada um com o tempo dele, e ouve o som. Os quadros são desenhados de novo (no máximo 768 px), sem o lugar da gravação. O vídeo original não sai do aparelho: toca na conversa.
- **Se o Google recusar o Opus,** o pedido vai de novo com o som em WAV, sozinho. O Opus com a API do Gemini não foi testado de verdade (a documentação fala em "OGG Vorbis"), por isso essa volta existe.
- **Cifrados neste navegador:** os áudios, os quadros e o som dos vídeos, e o vídeo original de até 25 MB. Apagar a conversa apaga tudo dela.
- **Continua só no celular:** editar, cortar e legendar vídeo e áudio, áudio de mais de 10 minutos e o som de vídeo de mais de 15 minutos.

## Inclui

- Testes no Chromium com arquivos feitos pelo ffmpeg (o som medido de volta, os quadros no tempo e na cor certos, o WebM sem duração, os vídeos mudo e só de silêncio, a volta em WAV) e o OGG conferido pelo ffmpeg.
- Nenhum teste foi removido ou enfraquecido: os do v0.101.0 que esperavam "vídeo e áudio só no celular" passaram a esperar o novo comportamento.

// app/android/gerar-icones.js (v0.59.0; v0.63.0: os ícones do xadrez, da Bíblia e das automações; v0.66.0: o do modo
// treino; v0.67.0: o do estúdio de música; v0.69.0: o do "Meu dia"; v0.107.0: o do modo de estudo; v0.115.0: o da câmera) — os ícones do APK,
// desenhados pelo próprio gemini-code (src/site/icones.js): o ícone comum (mipmap-*dpi) e o adaptável do Android 8+
// (fundo + frente, mipmap-anydpi-v26) de cada atalho. Uso:
//   node app/android/gerar-icones.js PASTA_DE_SAIDA
'use strict';

const fs = require('fs');
const path = require('path');
const { iconeDe } = require('../../src/site/icones');

const saida = process.argv[2];
if (!saida) { console.error('Uso: node gerar-icones.js PASTA'); process.exit(1); }
const DENSIDADES = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
// o nome do recurso (@mipmap/NOME) e o desenho
const ICONES = { ic_launcher: 'esfera', ic_xadrez: 'xadrez', ic_biblia: 'biblia', ic_automacoes: 'automacoes', ic_treino: 'treino', ic_musica: 'musica', ic_dia: 'dia', ic_estudo: 'estudo', ic_camera: 'camera' };
for (const [nome, k] of Object.entries(DENSIDADES)) {
  const dir = path.join(saida, `mipmap-${nome}`);
  fs.mkdirSync(dir, { recursive: true });
  for (const [recurso, desenho] of Object.entries(ICONES)) {
    fs.writeFileSync(path.join(dir, `${recurso}.png`), iconeDe(desenho, Math.round(48 * k)));
    // a frente do ícone adaptável: 108 dp, o desenho dentro da área segura (o formato vem do aparelho)
    fs.writeFileSync(path.join(dir, `${recurso}_frente.png`), iconeDe(desenho, Math.round(108 * k), { mascaravel: true }));
  }
}
const v26 = path.join(saida, 'mipmap-anydpi-v26');
fs.mkdirSync(v26, { recursive: true });
for (const recurso of Object.keys(ICONES)) {
  fs.writeFileSync(path.join(v26, `${recurso}.xml`), `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/fundo_icone" />
    <foreground android:drawable="@mipmap/${recurso}_frente" />
</adaptive-icon>
`);
}
console.log(`ícones em ${saida}`);

// app/android/gerar-icones.js (v0.59.0) — os ícones do APK, desenhados pelo próprio gemini-code (src/site/icones.js):
// o ícone comum (mipmap-*dpi) e o adaptável do Android 8+ (fundo + frente, mipmap-anydpi-v26). Uso:
//   node app/android/gerar-icones.js PASTA_DE_SAIDA
'use strict';

const fs = require('fs');
const path = require('path');
const { icone } = require('../../src/site/icones');

const saida = process.argv[2];
if (!saida) { console.error('Uso: node gerar-icones.js PASTA'); process.exit(1); }
const DENSIDADES = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
for (const [nome, k] of Object.entries(DENSIDADES)) {
  const dir = path.join(saida, `mipmap-${nome}`);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'ic_launcher.png'), icone(Math.round(48 * k)));
  // a frente do ícone adaptável: 108 dp, a esfera dentro da área segura (o formato vem do aparelho)
  fs.writeFileSync(path.join(dir, 'ic_launcher_frente.png'), icone(Math.round(108 * k), { mascaravel: true }));
}
const v26 = path.join(saida, 'mipmap-anydpi-v26');
fs.mkdirSync(v26, { recursive: true });
fs.writeFileSync(path.join(v26, 'ic_launcher.xml'), `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/fundo_icone" />
    <foreground android:drawable="@mipmap/ic_launcher_frente" />
</adaptive-icon>
`);
console.log(`ícones em ${saida}`);

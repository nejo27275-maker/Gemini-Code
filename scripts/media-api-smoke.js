#!/usr/bin/env node
'use strict';

// Teste real, explicitamente opt-in, da API de vídeo do Gemini.
// Pode consumir cota/créditos; nunca roda em CI e nunca imprime a chave.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const media = require('../src/tools/mediaTools');
const { loadConfig, HOME_DIR } = require('../src/config');
const { mascararSegredos } = require('../src/securityScan');

async function main() {
  if (process.env.GEMINI_CODE_MEDIA_LIVE_TEST !== '1') {
    throw new Error(
      'Teste real desativado para evitar consumo acidental. Revise o custo e execute com GEMINI_CODE_MEDIA_LIVE_TEST=1.'
    );
  }
  const cfg = loadConfig();
  if (!cfg.apiKey) throw new Error('Nenhuma API key Gemini configurada em GEMINI_API_KEY ou ~/.gemini-code/config.json.');
  if (typeof fetch !== 'function') throw new Error('Node.js precisa oferecer fetch global (Node 22+).');

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outputDir = path.resolve(process.env.GEMINI_CODE_MEDIA_OUT_DIR || path.join(HOME_DIR, 'media-api-smoke', timestamp));
  fs.mkdirSync(outputDir, { recursive: true, mode: 0o700 });
  try { fs.chmodSync(outputDir, 0o700); } catch { /* permissões POSIX podem não existir */ }

  const report = {
    test: 'gemini-video-api-live-smoke',
    startedAt: new Date().toISOString(),
    model: media.DEFAULT_VIDEO_MODEL,
    generation: null,
    edit: null,
    costWarning: 'Chamadas reais podem consumir cota/créditos da API; consulte seu painel de uso.',
  };

  const generated = await media.makeVideo(
    'A short continuous 3-second cinematic shot of a small red paper boat floating in a clear blue pool, gentle ripples, soft daylight, no text.',
    outputDir,
    { resolution: '360p', aspectRatio: '16:9' }
  );
  const generatedMetadata = media.probeVideo(generated.outPath);
  report.generation = {
    ok: true,
    interactionId: generated.interactionId,
    file: generated.outPath,
    metadata: generatedMetadata,
  };

  if (process.argv.includes('--edit')) {
    if (!generated.interactionId) throw new Error('A geração não devolveu interactionId; edição por continuação não pode ser testada.');
    const edited = await media.editGeneratedVideo(
      generated.interactionId,
      'Change only the lighting to warm late-afternoon sunlight. Keep the same red paper boat, pool, framing and camera movement.',
      outputDir,
      { resolution: '360p', aspectRatio: '16:9' }
    );
    report.edit = {
      ok: true,
      interactionId: edited.interactionId,
      file: edited.outPath,
      metadata: media.probeVideo(edited.outPath),
    };
  }

  report.finishedAt = new Date().toISOString();
  process.stdout.write(JSON.stringify(report, null, 2) + '\n');
}

main().catch((error) => {
  process.stderr.write('media:api-smoke: ' + mascararSegredos(error && error.message || error) + '\n');
  process.exitCode = 1;
});

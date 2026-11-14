'use strict';

// Real local benchmark: creates deterministic synthetic MP4 input, performs
// trim/scale and the 2D hologram-style filter with the installed FFmpeg, then
// reports measured wall time, output size and effective rendered FPS.
// It does not call a paid AI API or claim to measure model-generation latency.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const media = require('../src/tools/mediaTools');

function elapsedMs(fn) {
  const start = process.hrtime.bigint();
  const value = fn();
  return { value, elapsedMs: Number(process.hrtime.bigint() - start) / 1e6 };
}

function parseRate(value) {
  const match = String(value || '').match(/^(\d+)\/(\d+)$/);
  if (!match) return 0;
  const numerator = Number(match[1]);
  const denominator = Number(match[2]);
  return denominator ? numerator / denominator : 0;
}

function measureRender(meta, elapsed) {
  const frames = meta.durationSeconds * parseRate(meta.frameRate);
  return {
    durationSeconds: Number(meta.durationSeconds.toFixed(3)),
    frameRate: meta.frameRate,
    estimatedFrames: Math.round(frames),
    elapsedMs: Number(elapsed.toFixed(2)),
    effectiveFps: elapsed > 0 ? Number((frames / (elapsed / 1000)).toFixed(2)) : 0,
    outputBytes: meta.sizeBytes,
    resolution: meta.width + 'x' + meta.height
  };
}

function runBenchmark() {
  if (!media.ffmpegAvailable()) {
    throw new Error('FFmpeg e ffprobe precisam estar instalados para executar o benchmark real.');
  }

  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-media-benchmark-'));
  try {
    const input = path.join(root, 'synthetic-source.mp4');
    const edited = path.join(root, 'edited-640x360.mp4');
    const hologram = path.join(root, 'hologram-640x360.mp4');

    media.executarBinario('ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-nostdin', '-y',
      '-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=30:duration=6',
      '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=6',
      '-shortest',
      '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '96k',
      input
    ]);

    const inputMetadata = media.probeVideo(input);
    const edit = elapsedMs(() => media.editVideoLocal(input, edited, {
      start: 1,
      duration: 4,
      width: 640,
      height: 360
    }));
    const editMetrics = measureRender(edit.value.metadata, edit.elapsedMs);

    const holo = elapsedMs(() => media.makeHologramVideo(edited, hologram));
    const holoMetrics = measureRender(holo.value.metadata, holo.elapsedMs);

    return {
      benchmark: 'gemini-code-local-video-pipeline',
      measuredAt: new Date().toISOString(),
      note: 'Medições locais reais de FFmpeg; não medem latência nem qualidade do modelo de vídeo na nuvem.',
      environment: {
        platform: process.platform,
        architecture: process.arch,
        node: process.version,
        cpu: os.cpus()[0]?.model || 'unknown',
        logicalCores: os.cpus().length,
        ffmpegVersion: media.executarBinario('ffmpeg', ['-version']).stdout.split(/\r?\n/)[0]
      },
      input: {
        durationSeconds: Number(inputMetadata.durationSeconds.toFixed(3)),
        resolution: inputMetadata.width + 'x' + inputMetadata.height,
        frameRate: inputMetadata.frameRate,
        bytes: inputMetadata.sizeBytes
      },
      trimAndScale: editMetrics,
      hologramStyle2D: holoMetrics,
      artifactsWritten: 2
    };
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

if (require.main === module) {
  try {
    process.stdout.write(JSON.stringify(runBenchmark(), null, 2) + '\n');
  } catch (error) {
    process.stderr.write('MEDIA_BENCHMARK_FAILED: ' + error.message + '\n');
    process.exitCode = 1;
  }
}

module.exports = { runBenchmark, measureRender };

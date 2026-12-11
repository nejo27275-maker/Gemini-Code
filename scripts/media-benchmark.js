#!/usr/bin/env node
'use strict';

// Benchmark local and reproducible: generates its own source MP4 and measures
// real FFmpeg/ffprobe work. It does not call paid remote media APIs.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { performance } = require('node:perf_hooks');
const media = require('../src/tools/mediaTools');

const REPETITIONS = 3;
const WIDTH = 640;
const HEIGHT = 360;
const FPS = 30;
const DURATION_SECONDS = 4;

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function countFrames(filePath) {
  const result = media.executarBinario('ffprobe', [
    '-v', 'error',
    '-count_frames',
    '-select_streams', 'v:0',
    '-show_entries', 'stream=nb_read_frames',
    '-of', 'default=noprint_wrappers=1:nokey=1',
    filePath
  ], { timeoutMs: 30_000, maxBuffer: 1024 * 1024 });
  const frames = Number(result.stdout.trim());
  if (!Number.isInteger(frames) || frames < 1) throw new Error('ffprobe não conseguiu contar os frames do MP4.');
  return frames;
}

// v0.84.0: cada operação pode ser assíncrona (a pirâmide usa o src/holograma.js): espera terminar antes de medir
async function measure(label, work, outputForRun) {
  const durations = [];
  let lastResult;
  let lastOutput;
  for (let i = 0; i < REPETITIONS; i++) {
    const output = outputForRun(i);
    const start = performance.now();
    lastResult = await work(output);
    durations.push(performance.now() - start);
    lastOutput = (lastResult && lastResult.outPath) || output;
  }
  const elapsedMs = median(durations);
  const metadata = media.probeVideo(lastOutput);
  const frames = countFrames(lastOutput);
  return {
    operation: label,
    repetitions: REPETITIONS,
    medianMs: Number(elapsedMs.toFixed(2)),
    minMs: Number(Math.min(...durations).toFixed(2)),
    maxMs: Number(Math.max(...durations).toFixed(2)),
    output: {
      width: metadata.width,
      height: metadata.height,
      durationSeconds: Number(metadata.durationSeconds.toFixed(3)),
      frames,
      sizeBytes: metadata.sizeBytes
    },
    medianRenderedFps: Number((frames / (elapsedMs / 1000)).toFixed(2)),
    effect: lastResult.effect || 'standard-transcode'
  };
}

async function main() {
  if (!media.ffmpegAvailable()) {
    throw new Error('Benchmark indisponível: instale ffmpeg e ffprobe e tente novamente.');
  }

  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gemini-code-media-benchmark-'));
  try {
    const input = path.join(root, 'source.mp4');
    const sourceStart = performance.now();
    media.executarBinario('ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-nostdin', '-y',
      '-f', 'lavfi', '-i', `testsrc2=size=${WIDTH}x${HEIGHT}:rate=${FPS}`,
      '-f', 'lavfi', '-i', 'sine=frequency=880:sample_rate=48000',
      '-t', String(DURATION_SECONDS),
      '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-shortest',
      input
    ]);
    const sourceGenerationMs = Number((performance.now() - sourceStart).toFixed(2));
    const sourceMetadata = media.probeVideo(input);

    const editing = await measure(
      'local-edit-trim-scale',
      (output) => media.editVideoLocal(input, output, {
        start: 0.5,
        duration: 3,
        width: 320,
        height: 180
      }),
      (index) => path.join(root, `edited-${index}.mp4`)
    );

    const hologram = await measure(
      'hologram-style-2d-filter',
      (output) => media.makeHologramVideo(input, output),
      (index) => path.join(root, `hologram-${index}.mp4`)
    );

    const pyramid = await measure(
      'pyramid-reflection-4-view-layout',
      (output) => media.makePyramidHologramVideo(input, output),
      (index) => path.join(root, `pyramid-${index}.mp4`)
    );

    const version = media.executarBinario('ffmpeg', ['-version'], { timeoutMs: 10_000, maxBuffer: 1024 * 1024 })
      .stdout.split('\n')[0].trim();

    const report = {
      benchmark: 'gemini-code-local-media',
      measuredAt: new Date().toISOString(),
      machine: {
        platform: process.platform,
        architecture: process.arch,
        node: process.version,
        cpuModel: os.cpus()[0]?.model || 'unknown',
        logicalCpuCount: os.cpus().length
      },
      ffmpeg: version,
      fixture: {
        generatedLocally: true,
        width: sourceMetadata.width,
        height: sourceMetadata.height,
        durationSeconds: Number(sourceMetadata.durationSeconds.toFixed(3)),
        sizeBytes: sourceMetadata.sizeBytes,
        sourceGenerationMs
      },
      measurements: [editing, hologram, pyramid],
      limitations: [
        'Mede transcodificação local em CPU; não é benchmark de geração por IA.',
        'Os filtros hologram-style-2d e pyramid-reflection-4-view são efeitos/layouts 2D; a pirâmide 4 vistas exige refletor físico e não cria holografia volumétrica real.',
        'Os tempos variam conforme CPU, build do FFmpeg, carga do sistema e armazenamento.'
      ]
    };
    process.stdout.write(JSON.stringify(report, null, 2) + '\n');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

main().catch((error) => {
  process.stderr.write(`media:benchmark: ${error.message}\n`);
  process.exitCode = 1;
});

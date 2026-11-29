'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const publicacao = require('../src/videoPublicacao');

function resposta(status, dados = {}, headers = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (nome) => headers[String(nome).toLowerCase()] || null },
    json: async () => dados,
  };
}

function videoTemp() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-publicar-'));
  const arquivo = path.join(dir, 'video.mp4');
  fs.writeFileSync(arquivo, Buffer.alloc(4096, 7));
  return { dir, arquivo };
}

test('TikTok: consulta privacidade, inicializa, envia bytes e consulta estado', async () => {
  const { dir, arquivo } = videoTemp();
  const chamadas = [];
  const fetchFn = async (url, options = {}) => {
    chamadas.push({ url: String(url), options });
    if (String(url).includes('/creator_info/query/')) {
      return resposta(200, { data: { privacy_level_options: ['SELF_ONLY', 'PUBLIC_TO_EVERYONE'] }, error: { code: 'ok' } });
    }
    if (String(url).includes('/video/init/')) {
      const body = JSON.parse(options.body);
      assert.equal(body.post_info.privacy_level, 'SELF_ONLY');
      assert.equal(body.source_info.total_chunk_count, 1);
      return resposta(200, { data: { publish_id: 'publish-1', upload_url: 'https://open-upload.tiktokapis.com/video/?token=upload' }, error: { code: 'ok' } });
    }
    if (String(url).startsWith('https://open-upload.tiktokapis.com/')) {
      assert.equal(options.method, 'PUT');
      assert.equal(options.headers['Content-Range'], 'bytes 0-4095/4096');
      assert.equal(options.body.length, 4096);
      return resposta(201, {});
    }
    if (String(url).includes('/status/fetch/')) {
      return resposta(200, { data: { status: 'PUBLISH_COMPLETE' }, error: { code: 'ok' } });
    }
    throw new Error('URL inesperada: ' + url);
  };
  const result = await publicacao.publicar({ rede: 'tiktok', arquivo, titulo: 'Meu vídeo' }, {
    env: { GEMINI_CODE_TIKTOK_ACCESS_TOKEN: 'token-falso-para-teste' }, fetchFn,
  });
  assert.equal(result.status, 'PUBLISH_COMPLETE');
  assert.equal(result.publishId, 'publish-1');
  assert.equal(chamadas.length, 4);
  assert.equal(chamadas[0].options.headers.Authorization, 'Bearer token-falso-para-teste');
  assert.equal(chamadas[2].options.headers.Authorization, undefined, 'o token OAuth não vai para o host de upload');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('YouTube: usa upload resumível, privacidade privada por padrão e valida servidor', async () => {
  const { dir, arquivo } = videoTemp();
  const chamadas = [];
  const fetchFn = async (url, options = {}) => {
    chamadas.push({ url: String(url), options });
    if (String(url).includes('uploadType=resumable')) {
      const body = JSON.parse(options.body);
      assert.equal(body.status.privacyStatus, 'private');
      return resposta(200, {}, { location: 'https://www.googleapis.com/upload/youtube/v3/videos?upload_id=abc' });
    }
    return resposta(200, { id: 'yt-123', status: { uploadStatus: 'uploaded' } });
  };
  const result = await publicacao.publicar({ rede: 'youtube', arquivo, titulo: 'Teste' }, {
    env: { GEMINI_CODE_YOUTUBE_ACCESS_TOKEN: 'token-falso-para-teste' }, fetchFn,
  });
  assert.equal(result.url, 'https://youtu.be/yt-123');
  assert.equal(chamadas.length, 2);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('recusa endereço de upload externo e token ausente', async () => {
  const { dir, arquivo } = videoTemp();
  const fetchFn = async (url) => {
    if (String(url).includes('/creator_info/query/')) {
      return resposta(200, { data: { privacy_level_options: ['SELF_ONLY'] }, error: { code: 'ok' } });
    }
    return resposta(200, { data: { publish_id: 'x', upload_url: 'https://servidor-falso.example/upload' }, error: { code: 'ok' } });
  };
  await assert.rejects(
    () => publicacao.publicar({ rede: 'tiktok', arquivo, titulo: 'Teste' }, {
      env: { GEMINI_CODE_TIKTOK_ACCESS_TOKEN: 'token' }, fetchFn,
    }),
    /servidor de upload inesperado/
  );
  await assert.rejects(
    () => publicacao.publicar({ rede: 'youtube', arquivo, titulo: 'Teste' }, { env: {}, fetchFn }),
    /GEMINI_CODE_YOUTUBE_ACCESS_TOKEN/
  );
  fs.rmSync(dir, { recursive: true, force: true });
});

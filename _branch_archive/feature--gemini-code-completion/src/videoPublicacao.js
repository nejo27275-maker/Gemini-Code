'use strict';

const fs = require('fs');
const path = require('path');

const MAX_UPLOAD_BYTES = 96 * 1024 * 1024;
const TIKTOK_BASE = 'https://open.tiktokapis.com';
const TIKTOK_UPLOAD_HOSTS = new Set(['open-upload.tiktokapis.com', 'upload.us.tiktokapis.com']);
const YOUTUBE_UPLOAD_HOST = 'www.googleapis.com';

function conferirArquivo(arquivo, cwd = process.cwd()) {
  if (typeof arquivo !== 'string' || !arquivo.trim()) throw new Error('Informe o caminho do vídeo.');
  const absoluto = path.resolve(cwd, arquivo);
  if (path.extname(absoluto).toLowerCase() !== '.mp4') throw new Error('A publicação direta aceita arquivo .mp4 com vídeo H.264.');
  const { isProtected, isSecret } = require('./tools/protectedPaths');
  if (isProtected(absoluto) || isSecret(absoluto)) throw new Error('O vídeo está em um caminho protegido.');
  let st;
  try { st = fs.statSync(absoluto); } catch { throw new Error('Vídeo não encontrado: ' + arquivo); }
  if (!st.isFile() || st.size < 1024) throw new Error('O vídeo está vazio ou é inválido.');
  if (st.size > MAX_UPLOAD_BYTES) throw new Error('Vídeos acima de 96 MB não podem ser enviados por este módulo. Reduza o arquivo ou use o fluxo manual da plataforma.');
  return { arquivo: absoluto, bytes: st.size };
}

async function jsonSeguro(res, nome) {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data.error?.message || data.error?.description || data.message || ('HTTP ' + res.status);
    throw new Error(nome + ' recusou a solicitação: ' + String(msg).slice(0, 600));
  }
  if (data.error && data.error.code && data.error.code !== 'ok') {
    throw new Error(nome + ': ' + String(data.error.message || data.error.code).slice(0, 600));
  }
  return data;
}

async function publicarTikTok(info, pedido, { env = process.env, fetchFn = fetch } = {}) {
  const token = env.GEMINI_CODE_TIKTOK_ACCESS_TOKEN;
  if (!token) throw new Error('Defina GEMINI_CODE_TIKTOK_ACCESS_TOKEN com um token OAuth que tenha o escopo video.publish. Não coloque o token no código nem no Git.');
  const headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json; charset=UTF-8' };

  const creatorRes = await fetchFn(TIKTOK_BASE + '/v2/post/publish/creator_info/query/', {
    method: 'POST', headers, body: '{}', redirect: 'error',
  });
  const creator = await jsonSeguro(creatorRes, 'TikTok creator info');
  const opcoes = creator.data?.privacy_level_options;
  if (!Array.isArray(opcoes) || !opcoes.length) throw new Error('TikTok não devolveu opções de privacidade para esta conta.');
  const privacidade = pedido.privacidade || 'SELF_ONLY';
  if (!opcoes.includes(privacidade)) {
    throw new Error('Privacidade não permitida pela conta TikTok. Opções retornadas: ' + opcoes.join(', ') + '.');
  }

  const conteudo = fs.readFileSync(info.arquivo);
  const chunkSize = conteudo.length < 10 * 1024 * 1024 ? conteudo.length : 10 * 1024 * 1024;
  const chunkCount = Math.max(1, Math.floor(conteudo.length / chunkSize));
  if (chunkCount > 1000) throw new Error('O vídeo exige mais de 1000 partes; reduza o arquivo.');
  const inicio = await fetchFn(TIKTOK_BASE + '/v2/post/publish/video/init/', {
    method: 'POST',
    headers,
    redirect: 'error',
    body: JSON.stringify({
      post_info: {
        title: String(pedido.titulo || '').slice(0, 2200),
        privacy_level: privacidade,
        disable_duet: pedido.desativar_dueto === true,
        disable_comment: pedido.desativar_comentarios === true,
        disable_stitch: pedido.desativar_stitch === true,
        brand_content_toggle: pedido.parceria_paga === true,
        ...(pedido.conteudo_de_marca === true ? { brand_organic_toggle: true } : {}),
        ...(pedido.iaGerado === true ? { is_aigc: true } : {}),
      },
      source_info: { source: 'FILE_UPLOAD', video_size: conteudo.length, chunk_size: chunkSize, total_chunk_count: chunkCount },
    }),
  });
  const criado = await jsonSeguro(inicio, 'TikTok Direct Post');
  const publishId = criado.data?.publish_id;
  const uploadUrl = criado.data?.upload_url;
  if (typeof publishId !== 'string' || !publishId || typeof uploadUrl !== 'string') {
    throw new Error('TikTok não devolveu publish_id e upload_url válidos.');
  }
  let destino;
  try { destino = new URL(uploadUrl); } catch { throw new Error('TikTok devolveu URL de upload inválida.'); }
  if (destino.protocol !== 'https:' || !TIKTOK_UPLOAD_HOSTS.has(destino.hostname)) {
    throw new Error('TikTok devolveu um servidor de upload inesperado; o token não foi enviado para esse endereço.');
  }

  for (let parte = 0; parte < chunkCount; parte++) {
    const first = parte * chunkSize;
    const last = parte === chunkCount - 1 ? conteudo.length - 1 : Math.min(conteudo.length - 1, first + chunkSize - 1);
    const pedaco = conteudo.subarray(first, last + 1);
    const resposta = await fetchFn(uploadUrl, {
      method: 'PUT',
      redirect: 'error',
      headers: {
        'Content-Type': 'video/mp4',
        'Content-Length': String(pedaco.length),
        'Content-Range': 'bytes ' + first + '-' + last + '/' + conteudo.length,
      },
      body: pedaco,
    });
    if (![200, 201, 206].includes(resposta.status)) {
      throw new Error('TikTok falhou ao receber a parte ' + (parte + 1) + '/' + chunkCount + ' (HTTP ' + resposta.status + ').');
    }
  }

  const statusRes = await fetchFn(TIKTOK_BASE + '/v2/post/publish/status/fetch/', {
    method: 'POST', headers, redirect: 'error', body: JSON.stringify({ publish_id: publishId }),
  });
  const statusData = await jsonSeguro(statusRes, 'TikTok status');
  return {
    rede: 'tiktok',
    publishId,
    status: statusData.data?.status || 'upload concluído; publicação em processamento',
    privacidade,
    observacao: 'A conclusão da publicação é assíncrona; confira o estado no TikTok.',
  };
}

async function publicarYouTube(info, pedido, { env = process.env, fetchFn = fetch } = {}) {
  const token = env.GEMINI_CODE_YOUTUBE_ACCESS_TOKEN;
  if (!token) throw new Error('Defina GEMINI_CODE_YOUTUBE_ACCESS_TOKEN com OAuth e escopo https://www.googleapis.com/auth/youtube.upload. Não coloque o token no código nem no Git.');
  const titulo = String(pedido.titulo || '').trim();
  if (!titulo || titulo.length > 100) throw new Error('O título do YouTube deve ter de 1 a 100 caracteres.');
  const privacidade = pedido.privacidade || 'private';
  if (!['private', 'unlisted', 'public'].includes(privacidade)) throw new Error('Privacidade do YouTube deve ser private, unlisted ou public.');

  const conteudo = fs.readFileSync(info.arquivo);
  const metadados = {
    snippet: {
      title: titulo,
      description: String(pedido.descricao || '').slice(0, 5000),
      ...(Array.isArray(pedido.tags) && pedido.tags.length ? { tags: pedido.tags.map(String).slice(0, 20) } : {}),
      categoryId: String(pedido.categoria || '22'),
      defaultLanguage: 'pt-BR',
    },
    status: { privacyStatus: privacidade, ...(pedido.iaGerado === true ? { containsSyntheticMedia: true } : {}) },
  };
  const inicial = await fetchFn('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', {
    method: 'POST',
    redirect: 'error',
    headers: {
      Authorization: 'Bearer ' + token,
      'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Type': 'video/mp4',
      'X-Upload-Content-Length': String(conteudo.length),
    },
    body: JSON.stringify(metadados),
  });
  if (!inicial.ok) await jsonSeguro(inicial, 'YouTube upload initialization');
  const location = inicial.headers.get('location');
  if (!location) throw new Error('YouTube não devolveu o endereço para upload resumível.');
  let uploadUrl;
  try { uploadUrl = new URL(location); } catch { throw new Error('YouTube devolveu endereço de upload inválido.'); }
  if (uploadUrl.protocol !== 'https:' || uploadUrl.hostname !== YOUTUBE_UPLOAD_HOST || !uploadUrl.pathname.startsWith('/upload/youtube/v3/videos')) {
    throw new Error('YouTube devolveu um servidor de upload inesperado; o token não foi enviado para esse endereço.');
  }
  const enviado = await fetchFn(uploadUrl.toString(), {
    method: 'PUT', redirect: 'error',
    headers: {
      Authorization: 'Bearer ' + token,
      'Content-Type': 'video/mp4',
      'Content-Length': String(conteudo.length),
    },
    body: conteudo,
  });
  const resultado = await jsonSeguro(enviado, 'YouTube video upload');
  if (!resultado.id) throw new Error('YouTube não devolveu um ID de vídeo após o envio.');
  return {
    rede: 'youtube',
    videoId: resultado.id,
    url: 'https://youtu.be/' + resultado.id,
    privacidade,
    status: resultado.status?.uploadStatus || 'uploaded',
  };
}

async function publicar(pedido, deps = {}) {
  const rede = String(pedido.rede || '').toLowerCase();
  if (!['tiktok', 'youtube'].includes(rede)) throw new Error('Rede inválida. Use tiktok ou youtube.');
  const info = conferirArquivo(pedido.arquivo, pedido.cwd);
  const titulo = String(pedido.titulo || '').trim();
  if (!titulo) throw new Error('Informe a legenda/título do vídeo.');
  if (rede === 'tiktok') return publicarTikTok(info, { ...pedido, titulo }, deps);
  return publicarYouTube(info, { ...pedido, titulo }, deps);
}

module.exports = { MAX_UPLOAD_BYTES, conferirArquivo, publicarTikTok, publicarYouTube, publicar };

// src/diagnosticoAmbiente.js (v0.93.0) — o que este aparelho deixa o gemini-code fazer, para o "doctor".
// Três coisas que já pareceram defeito do código e eram do ambiente (uma sandbox de nuvem, um firewall, um sistema
// antigo), agora ditas com o motivo e o que fazer:
//  - o UDP: o ligar pela rede e os comandos do RetroArch (a ferramenta "jogo") mandam pacotes UDP. Aqui um pacote vai
//    deste aparelho para ele mesmo (127.0.0.1) e o resultado diz se chegou, ou por que não (o mesmo texto da
//    ferramenta). Nada sai do aparelho;
//  - a pasta temporária: quanto há livre (vídeos, holograma, prints e os testes passam por ela);
//  - o Git: a versão (restaurar uma foto do autoGit usa o "git restore", do Git 2.23).
'use strict';

const dgram = require('dgram');
const fs = require('fs');
const os = require('os');
const { rodarComPrazo } = require('./processoComPrazo');

const PRAZO_UDP_MS = 1500;
const PRAZO_GIT_MS = 5000;
const TEMPORARIA_POUCA_MB = 200;
const GIT_RESTORE = [2, 23];
const SONDA = 'gemini-code-sonda';

/**
 * Um pacote UDP deste aparelho para ele mesmo chega? Só aceita o próprio pacote (de 127.0.0.1, da própria porta).
 * @returns {Promise<{ funciona: boolean, motivo?: string }>} nunca rejeita
 */
function checarUdp({ prazoMs = PRAZO_UDP_MS, criar = () => dgram.createSocket('udp4') } = {}) {
  const { motivoDoUdp } = require('./jogo');
  return new Promise((resolve) => {
    let s = null;
    let fim = false;
    const terminar = (r) => { if (fim) return; fim = true; clearTimeout(timer); try { if (s) s.close(); } catch { /* já fechou */ } resolve(r); };
    const timer = setTimeout(() => terminar({ funciona: false, motivo: 'um pacote mandado para este aparelho não chegou: o UDP está sendo descartado (um firewall, um app de VPN ou de proteção, ou o próprio ambiente).' }), prazoMs);
    try {
      s = criar();
      s.on('error', (e) => terminar({ funciona: false, motivo: motivoDoUdp(e) }));
      s.on('message', (msg, de) => {
        let porta = null;
        try { porta = s.address().port; } catch { /* fechou */ }
        if (de && de.address === '127.0.0.1' && de.port === porta && msg.toString('utf8') === SONDA) terminar({ funciona: true });
      });
      s.bind(0, '127.0.0.1', () => {
        try {
          s.send(SONDA, s.address().port, '127.0.0.1', (e) => { if (e) terminar({ funciona: false, motivo: motivoDoUdp(e) }); });
        } catch (e) { terminar({ funciona: false, motivo: motivoDoUdp(e) }); }
      });
    } catch (e) { terminar({ funciona: false, motivo: motivoDoUdp(e) }); }
  });
}

/** Quanto há livre na pasta temporária (MB), ou null quando o sistema não diz. */
function espacoTemporario({ pasta = os.tmpdir(), statfs = fs.statfsSync } = {}) {
  let livreMB = null;
  try {
    const st = statfs(pasta);
    const bytes = Number(st.bavail) * Number(st.bsize);
    if (Number.isFinite(bytes) && bytes >= 0) livreMB = Math.floor(bytes / 1048576);
  } catch { /* sem statfs, ou a pasta sumiu */ }
  return { pasta, livreMB };
}

/** "git version 2.25.1" → [2, 25, 1]; outra coisa → null. */
function lerVersaoDoGit(texto) {
  const m = /git version (\d{1,4})\.(\d{1,4})(?:\.(\d{1,4}))?/.exec(typeof texto === 'string' ? texto : '');
  return m ? [Number(m[1]), Number(m[2]), Number(m[3] || 0)] : null;
}
const pelo = (v, minimo) => v[0] > minimo[0] || (v[0] === minimo[0] && v[1] >= minimo[1]);

/** A versão do Git, e se ela restaura as fotos do autoGit. */
async function checarGit({ rodar = rodarComPrazo } = {}) {
  const r = await rodar('git', ['--version'], { prazoMs: PRAZO_GIT_MS });
  if (!r.abriu) return { encontrado: false };
  const v = r.codigo === 0 ? lerVersaoDoGit(r.saida) : null;
  if (!v) return { encontrado: true, versao: null };
  return { encontrado: true, versao: v.join('.'), restauraFotos: pelo(v, GIT_RESTORE) };
}

/** Tudo de uma vez (em paralelo). */
async function checarAmbiente({ udp, temporaria, git } = {}) {
  const [u, g] = await Promise.all([checarUdp(udp), checarGit(git)]);
  return { udp: u, temporaria: espacoTemporario(temporaria), git: g };
}

/** Só o que atrapalha, em português, com o que muda para a pessoa (nada quando está tudo certo). */
function avisosDoAmbiente(estado) {
  const avisos = [];
  const e = estado && typeof estado === 'object' ? estado : {};
  if (e.udp && e.udp.funciona === false) {
    avisos.push(`O UDP não funciona aqui: ${e.udp.motivo || 'motivo desconhecido.'} A ferramenta "jogo" (ligar pela rede e os comandos do RetroArch) não vai conseguir mandar nada; o resto do gemini-code não usa UDP.`);
  }
  if (e.temporaria && Number.isFinite(e.temporaria.livreMB) && e.temporaria.livreMB < TEMPORARIA_POUCA_MB) {
    avisos.push(`A pasta temporária (${e.temporaria.pasta}) tem só ${e.temporaria.livreMB} MB livres: vídeos, holograma e prints passam por ela e podem falhar. Libere espaço ou aponte o TMPDIR para uma pasta com mais espaço.`);
  }
  if (e.git && e.git.encontrado && e.git.versao && e.git.restauraFotos === false) {
    avisos.push(`O Git ${e.git.versao} é antigo: restaurar as fotos automáticas (gemini-code checkpoints) precisa do Git ${GIT_RESTORE.join('.')} ou mais novo. Atualize o Git.`);
  }
  return avisos;
}

module.exports = { checarAmbiente, checarUdp, checarGit, espacoTemporario, lerVersaoDoGit, avisosDoAmbiente, TEMPORARIA_POUCA_MB, GIT_RESTORE };

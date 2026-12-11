'use strict';

const secrets = require('../securityScan');
const malware = require('../malwareScan');

const declarations = [{
  name: 'security_scan',
  description: 'Verifica um projeto local em busca de padrões conhecidos de segredos e, quando ClamAV está instalado, executa uma análise antivírus. A verificação não garante ausência de malware.',
  parameters: {
    type: 'object',
    properties: { pasta: { type: 'string', description: 'Pasta específica do projeto; padrão: pasta atual.' } },
  },
}];

async function execute(name, args = {}, deps = {}) {
  if (name !== 'security_scan') throw new Error('Ferramenta de segurança desconhecida: ' + name);
  // v0.90.0: só um caminho em texto (um número virava o erro cru do Node, "paths[0] must be of type string")
  if (args.pasta !== undefined && args.pasta !== null && typeof args.pasta !== 'string') return 'Erro: "pasta" deve ser o caminho de uma pasta (texto).';
  const root = args.pasta || process.cwd();
  try {
    const s = secrets.scanSecrets(root);
    const m = await (deps.scanMalware || malware.scan)(root, deps.malwareOptions || {});
    const linhas = [
      'Pasta: ' + s.root,
      'Arquivos analisados para padrões de segredos: ' + s.scannedFiles,
      'Segredos potenciais: ' + s.findings.length,
      s.summary,
      'Antivírus: ' + m.status + ' — ' + m.message,
    ];
    if (s.findings.length) {
      linhas.push('Ocorrências (sem exibir valores):');
      for (const f of s.findings.slice(0, 30)) linhas.push('- ' + f.file + ':' + f.line + ' — ' + f.type);
    }
    if (m.output) linhas.push('Relatório ClamAV:\n' + m.output.slice(0, 5000));
    return linhas.join('\n');
  } catch (e) {
    // v0.92.0: o motivo em português (era o texto cru do Node: "ENOENT: no such file or directory, lstat '...'")
    const motivo = MOTIVOS[e && e.code];
    return 'Erro na verificação: ' + (motivo ? `${motivo} (${e.code})` : e.message);
  }
}
const MOTIVOS = Object.freeze({
  ENOENT: 'essa pasta não existe', ENOTDIR: 'isso não é uma pasta', EACCES: 'sem permissão para ler essa pasta',
  EPERM: 'sem permissão para ler essa pasta', ENAMETOOLONG: 'o caminho é comprido demais', ELOOP: 'o caminho dá voltas (link que aponta para si mesmo)',
});

module.exports = { declarations, execute };

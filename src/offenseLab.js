'use strict';

// Offense Lab is deliberately a closed, in-memory training simulator.
// It has no network, shell, filesystem, browser, or real-target capability.

const REQUIRED_HEADERS = Object.freeze([
  'content-security-policy',
  'x-content-type-options',
  'referrer-policy',
]);

function mascararSegredo(valor) {
  const texto = String(valor ?? '');
  if (!texto) return '[VAZIO]';
  if (texto.length <= 4) return '[OCULTO]';
  return `${texto.slice(0, 2)}…${texto.slice(-2)}`;
}

function podeAcessar(papel, recurso) {
  if (recurso === 'admin') return papel === 'admin';
  return ['admin', 'editor', 'leitor'].includes(papel);
}

function entradaAceita(valor) {
  return typeof valor === 'string' && valor.length <= 128 && !/[\u0000-\u001F\u007F]/.test(valor);
}

function cabecalhosAusentes(cabecalhos) {
  const normalizados = Object.fromEntries(
    Object.entries(cabecalhos || {}).map(([chave, valor]) => [String(chave).toLowerCase(), String(valor)])
  );
  return REQUIRED_HEADERS.filter((nome) => !normalizados[nome] || !normalizados[nome].trim());
}

const CENARIOS = Object.freeze([
  {
    id: 'segredos',
    titulo: 'Exposição de credenciais',
    descricao: 'Confere o mascaramento de uma credencial fictícia, mantida apenas em memória.',
    executar() {
      const ficticio = 'DEMO_ONLY_SECRET_7F2A';
      const exibido = mascararSegredo(ficticio);
      return { ok: !exibido.includes(ficticio), detalhe: 'Credencial de demonstração mascarada.' };
    },
  },
  {
    id: 'autorizacao',
    titulo: 'Controle de acesso',
    descricao: 'Simula um leitor tentando abrir um recurso administrativo e verifica a recusa.',
    executar() {
      const negouLeitor = !podeAcessar('leitor', 'admin');
      const permitiuAdmin = podeAcessar('admin', 'admin');
      return { ok: negouLeitor && permitiuAdmin, detalhe: 'Papel sem privilégio recusado; papel autorizado aceito.' };
    },
  },
  {
    id: 'entrada',
    titulo: 'Validação de entrada',
    descricao: 'Testa limites e caracteres de controle em valores sintéticos, sem interpretar nem executar conteúdo.',
    executar() {
      const aceitouNormal = entradaAceita('texto de demonstração');
      const recusouExcesso = !entradaAceita('x'.repeat(129));
      const recusouControle = !entradaAceita('texto\u0000nao permitido');
      return { ok: aceitouNormal && recusouExcesso && recusouControle, detalhe: 'Limite de tamanho e caracteres de controle verificados.' };
    },
  },
  {
    id: 'cabecalhos',
    titulo: 'Configuração de segurança web',
    descricao: 'Verifica cabeçalhos em objetos fictícios em memória; não abre URL nem faz requisição HTTP.',
    executar() {
      const fracos = cabecalhosAusentes({ 'content-type': 'text/html' });
      const seguros = cabecalhosAusentes({
        'content-security-policy': "default-src 'self'",
        'x-content-type-options': 'nosniff',
        'referrer-policy': 'no-referrer',
      });
      return { ok: fracos.length === REQUIRED_HEADERS.length && seguros.length === 0, detalhe: 'Configuração fictícia fraca identificada; configuração de referência aprovada.' };
    },
  },
]);

function listar() {
  return CENARIOS.map(({ id, titulo, descricao }) => ({ id, titulo, descricao }));
}

function executar(alvo = 'all') {
  const escolhidos = alvo === 'all' ? CENARIOS : CENARIOS.filter((item) => item.id === alvo);
  if (!escolhidos.length) {
    throw new Error(`Cenário desconhecido: ${alvo}. Use: ${CENARIOS.map((item) => item.id).join(', ')} ou all.`);
  }
  const resultados = escolhidos.map((item) => {
    const resultado = item.executar();
    return { id: item.id, titulo: item.titulo, status: resultado.ok ? 'OK (SIMULADO)' : 'FALHA (SIMULADA)', detalhe: resultado.detalhe };
  });
  return {
    modo: 'OFFENSE LAB — SIMULAÇÃO LOCAL',
    escopo: 'Dados sintéticos em memória; nenhum alvo real é acessado.',
    resultados,
    aprovados: resultados.filter((item) => item.status === 'OK (SIMULADO)').length,
    total: resultados.length,
  };
}

module.exports = { listar, executar, mascararSegredo, podeAcessar, entradaAceita, cabecalhosAusentes };

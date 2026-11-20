'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildGenaitInstruction, runGenait } = require('../src/genait');

function fakeDependencies(overrides = {}) {
  const calls = { checkpoint: null, task: null, runOptions: null, artifact: null, stopped: 0 };
  const deps = {
    checkpoints: {
      createCheckpoint(options) {
        calls.checkpoint = options;
        return { id: 'cp-test-123' };
      }
    },
    agent: {
      async runOnce(task, options) {
        calls.task = task;
        calls.runOptions = options;
        return { text: 'Resultado simulado e verificado.' };
      }
    },
    artifacts: {
      createArtifact(options) {
        calls.artifact = options;
        return { id: 'art-test-456', fileName: 'genait-test.md' };
      }
    },
    toolsIndex: {
      stopMcp() {
        calls.stopped++;
      }
    },
    ...overrides
  };
  return { deps, calls };
}

test('GENAIT cria checkpoint, chama o agente com limites e salva artefato', async () => {
  const { deps, calls } = fakeDependencies();
  const events = [];
  const result = await runGenait('  revise o projeto  ', {
    cwd: '/workspace/projeto',
    deps,
    onCheckpoint: value => events.push(['checkpoint', value.id]),
    onText: value => events.push(['text', value]),
    onArtifact: value => events.push(['artifact', value.id])
  });

  assert.equal(calls.checkpoint.root, '/workspace/projeto');
  assert.equal(calls.checkpoint.reason, 'before-genait');
  assert.equal(calls.task, 'revise o projeto');
  assert.ok(calls.runOptions.extraSystemInstruction.includes('ALTA AUTONOMIA RESPONSÁVEL'));
  assert.ok(calls.runOptions.extraSystemInstruction.includes('Não execute ataques'));
  assert.ok(calls.runOptions.extraSystemInstruction.includes('autorização explícita'));
  assert.equal(calls.artifact.type, 'genait');
  assert.equal(calls.artifact.status, 'concluido');
  assert.equal(calls.artifact.metadata.checkpointId, 'cp-test-123');
  assert.equal(result.text, 'Resultado simulado e verificado.');
  assert.equal(result.checkpoint.id, 'cp-test-123');
  assert.equal(result.artifact.id, 'art-test-456');
  assert.deepEqual(events, [
    ['checkpoint', 'cp-test-123'],
    ['text', 'Resultado simulado e verificado.'],
    ['artifact', 'art-test-456']
  ]);
  assert.equal(calls.stopped, 1);
});

test('GENAIT --sem-checkpoint não cria snapshot e mantém limites de execução', async () => {
  const { deps, calls } = fakeDependencies();
  await runGenait('tarefa pequena', { semCheckpoint: true, deps });

  assert.equal(calls.checkpoint, null);
  assert.equal(calls.artifact.metadata.checkpointId, null);
  assert.ok(calls.runOptions.extraSystemInstruction.includes('Não ignore'));
  assert.equal(calls.stopped, 1);
});

test('GENAIT encerra servidores MCP mesmo quando o agente falha', async () => {
  const { deps, calls } = fakeDependencies({
    agent: {
      async runOnce() {
        throw new Error('falha simulada do provedor');
      }
    }
  });

  await assert.rejects(
    runGenait('investigue o erro', { deps }),
    /falha simulada do provedor/
  );
  assert.equal(calls.artifact, null);
  assert.equal(calls.stopped, 1);
});

test('GENAIT encerra servidores MCP se a criação do checkpoint falhar', async () => {
  const { deps, calls } = fakeDependencies({
    checkpoints: {
      createCheckpoint() {
        throw new Error('workspace não permitido');
      }
    }
  });

  await assert.rejects(
    runGenait('revise os arquivos', { deps }),
    /workspace não permitido/
  );
  assert.equal(calls.task, null);
  assert.equal(calls.stopped, 1);
});

test('GENAIT exige uma tarefa não vazia', async () => {
  const { deps, calls } = fakeDependencies();
  await assert.rejects(runGenait('   ', { deps }), /Informe uma tarefa/);
  assert.equal(calls.stopped, 0);
});

test('instrução do GENAIT mantém limites e tratamento de conteúdo não confiável', () => {
  const instruction = buildGenaitInstruction();
  assert.match(instruction, /permissões da sessão/);
  assert.match(instruction, /conteúdo.*não confiáveis/);
  assert.match(instruction, /Nunca invente sucesso/);
  assert.match(instruction, /alternativa segura/);
});

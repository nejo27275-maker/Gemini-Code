'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { listSkills, readSkill } = require('../src/skills/loader');

test('cyber-defense: a Skill defensiva e descoberta e carregada pelo loader', () => {
  const projectSkills = path.resolve(__dirname, '..', 'skills');
  const skill = listSkills([projectSkills]).find((item) => item.name === 'cyber-defense');

  assert.ok(skill, 'cyber-defense deve aparecer em gemini-code skills list');
  assert.match(skill.description, /defesa cibernetica/i);

  const body = readSkill(skill.path);
  assert.match(body, /hardening/i);
  assert.match(body, /monitorar e detectar/i);
  assert.match(body, /responder a incidentes/i);
  assert.match(body, /Falhas novas, desconhecidas/i);
  assert.match(body, /Nao chame uma falha de zero-day/i);
});

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { inspect } = require('../usb/device-optimizer');

test('device optimizer returns read-only host diagnostics', () => {
  const report = inspect(process.cwd());
  assert.equal(report.mode, 'read-only');
  assert.ok(report.platform);
  assert.ok(report.architecture);
  assert.ok(report.cpuCores >= 1);
  assert.ok(report.memory.totalBytes > 0);
  assert.ok(Array.isArray(report.recommendations));
  assert.ok(report.recommendations.some((item) => item.includes('não aumenta RAM física')));
});

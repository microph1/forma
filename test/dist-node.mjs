// Smoke test of the built package entry @microphi/forma/node: run after `npm run build`.
import assert from 'node:assert/strict';
import { createForma } from '@microphi/forma/node';

const forma = await createForma({ model: { version: 1, units: 'cm', features: [{ id: 'a', op: 'box', size: [10, 10, 10], role: 'air' }] } });
assert.equal(forma.summary.ok, true);
assert.ok(Math.abs(forma.summary.solids[0].litres - 1) < 1e-9);
console.log('dist/node.js: ok,', forma.summary.solids[0].litres, 'L');

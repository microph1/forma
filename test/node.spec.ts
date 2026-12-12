import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { createForma } from '../src/node';

const wasmPath = createRequire(import.meta.url).resolve('replicad-opencascadejs/wasm');

describe('@microphi/forma/node', () => {
  it('builds and measures in process, with the same API', async () => {
    const forma = await createForma({
      wasmPath,
      model: { version: 1, units: 'cm', features: [{ id: 'c1', op: 'box', size: [20, 30, 40], role: 'air' }] },
    });
    expect(forma.summary!.solids[0]!.litres).toBeCloseTo(24, 9);
    await forma.addFeatures([{ id: 'brace', op: 'box', size: [2, 2, 2], role: 'part' }]);
    expect((await forma.measure({ of: { ids: ['c1'] }, minus: { roles: ['part'] } })).litres).toBeCloseTo(24 - 0.008, 9);
  });

  it('takes out only the part of a part that overlaps what is measured', async () => {
    const forma = await createForma({
      wasmPath,
      model: {
        version: 1,
        units: 'cm',
        features: [
          { id: 'c1', op: 'box', size: [10, 10, 10], role: 'air' },
          { id: 'c2', op: 'box', size: [10, 10, 10], at: [20, 0, 0], role: 'air' },
          // half inside c1, half outside any chamber
          { id: 'half', op: 'box', size: [2, 2, 2], at: [5, 0, 0], role: 'part' },
          // wholly inside c2: nothing to do with c1
          { id: 'other', op: 'box', size: [4, 4, 4], at: [20, 0, 0], role: 'part' },
        ],
      },
    });
    const c1 = await forma.measure({ of: { ids: ['c1'] }, minus: { roles: ['part'] } });
    expect(c1.minus).toEqual(['half', 'other']);
    expect(c1.volume).toBeCloseTo(1000 - 4, 9);
    const c2 = await forma.measure({ of: { ids: ['c2'] }, minus: { roles: ['part'] } });
    expect(c2.volume).toBeCloseTo(1000 - 64, 9);
  });
});

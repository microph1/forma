import { ToolRegistry } from '@microphi/agent-tools';
import { beforeEach, describe, expect, it } from 'vitest';
import { Forma, FormaError, type BuildSummary } from '../src/forma';
import type { FormaModel } from '../src/model';
import { validateModel } from '../src/schema';
import { formaTools } from '../src/tools';
import { inProcess } from './kernel';

let forma: Forma;
let tools: ToolRegistry;
let changes: { model: FormaModel; source: string }[];

beforeEach(async () => {
  forma = new Forma(await inProcess());
  tools = new ToolRegistry();
  tools.register(formaTools(forma));
  changes = [];
  forma.on('change', (model, source) => changes.push({ model, source }));
});

const call = <T = BuildSummary>(name: string, input: unknown) => tools.call(name, input) as Promise<T>;

describe('forma tools', () => {
  it('publishes six tools without a view', () => {
    expect(tools.list().map((t) => t.name)).toEqual([
      'forma_get', 'forma_add_features', 'forma_update_feature', 'forma_remove_features', 'forma_measure', 'forma_set_appearance',
    ]);
  });

  it('adds features and answers the rebuild', async () => {
    const out = await call('forma_add_features', {
      features: [
        { id: 'outside', op: 'box', size: [300, 400, 300] },
        { id: 'inside', op: 'box', size: [270, 370, 270] },
        { id: 'walls', op: 'subtract', target: 'outside', tools: ['inside'], role: 'wall' },
        { id: 'air', op: 'box', size: [270, 370, 270], role: 'air' },
      ],
    });
    expect(out.ok).toBe(true);
    expect(out.units).toBe('mm');
    expect(out.solids.map((s) => [s.id, s.role])).toEqual([['walls', 'wall'], ['air', 'air']]);
    expect(out.solids[1]!.litres).toBeCloseTo(27 * 37 * 27 / 1000, 6);
    expect(changes).toHaveLength(1);
    expect(changes[0]!.source).toBe('edit');
  });

  it('inserts after or before a feature', async () => {
    await call('forma_add_features', { features: [{ id: 'a', op: 'box', size: [1, 1, 1] }, { id: 'c', op: 'box', size: [1, 1, 1] }] });
    await call('forma_add_features', { features: [{ id: 'b', op: 'sphere', diameter: 1 }], after: 'a' });
    await call('forma_add_features', { features: [{ id: 'z', op: 'sphere', diameter: 1 }], before: 'a' });
    expect(forma.model.features.map((f) => f.id)).toEqual(['z', 'a', 'b', 'c']);
  });

  it('reports a failing feature without breaking the others', async () => {
    const out = await call('forma_add_features', {
      features: [
        { id: 'a', op: 'box', size: [10, 10, 10] },
        { id: 'f', op: 'fillet', target: 'a', radius: 50 },
        { id: 's', op: 'sphere', diameter: 4, at: [20, 0, 0] },
      ],
    });
    expect(out.ok).toBe(false);
    expect(out.errors.map((e) => e.id)).toEqual(['f']);
    expect(out.errors[0]!.error).toContain('smaller radius');
    expect(out.solids.map((s) => s.id)).toEqual(['s']);
  });

  it('says what to try when a shell is thicker than its solid', async () => {
    const out = await call('forma_add_features', {
      features: [
        { id: 'a', op: 'box', size: [10, 10, 10] },
        { id: 'w', op: 'shell', target: 'a', thickness: 20 },
      ],
    });
    expect(out.errors.map((e) => e.id)).toEqual(['w']);
    expect(out.errors[0]!.error).toContain('thinner wall');
  });

  it('refuses an invalid feature with the reason, and changes nothing', async () => {
    await expect(call('forma_add_features', { features: [{ id: 'a', op: 'box', size: [1, -1, 1] }] })).rejects.toThrow(/size/);
    await expect(call('forma_add_features', { features: [{ id: 'a', op: 'subtract', target: 'nope', tools: ['x'] }] }))
      .rejects.toThrow(/input "nope" is not an earlier feature/);
    expect(forma.model.features).toEqual([]);
    expect(changes).toEqual([]);
  });

  it('refuses a duplicate id', async () => {
    await call('forma_add_features', { features: [{ id: 'a', op: 'box', size: [1, 1, 1] }] });
    await expect(call('forma_add_features', { features: [{ id: 'a', op: 'sphere', diameter: 1 }] })).rejects.toThrow(/already used/);
  });

  it('updates a feature by merging, and removes properties set to null', async () => {
    await call('forma_add_features', { features: [{ id: 'a', op: 'box', size: [10, 10, 10], at: [5, 0, 0] }] });
    const out = await call('forma_update_feature', { id: 'a', set: { size: [10, 20, 10], at: null, role: 'part' } });
    expect(forma.model.features[0]).toEqual({ id: 'a', op: 'box', size: [10, 20, 10], role: 'part' });
    expect(out.solids[0]).toMatchObject({ role: 'part', volume: expect.closeTo(2000, 6) });
    await expect(call('forma_update_feature', { id: 'a', set: { id: 'b' } })).rejects.toThrow(/id cannot change/);
    await expect(call('forma_update_feature', { id: 'zz', set: {} })).rejects.toThrow(/no feature "zz"/);
  });

  it('removes features, refusing to orphan dependents unless cascading', async () => {
    await call('forma_add_features', {
      features: [
        { id: 'a', op: 'box', size: [10, 10, 10] },
        { id: 'b', op: 'sphere', diameter: 4 },
        { id: 'c', op: 'subtract', target: 'a', tools: ['b'] },
        { id: 'd', op: 'fillet', target: 'c', radius: 1 },
        { id: 'e', op: 'sphere', diameter: 1, at: [20, 0, 0] },
      ],
    });
    await expect(call('forma_remove_features', { ids: ['b'] })).rejects.toThrow(/"c" takes a removed feature/);
    const out = await call<BuildSummary & { removed: string[] }>('forma_remove_features', { ids: ['b'], cascade: true });
    expect(out.removed).toEqual(['b', 'c', 'd']);
    expect(forma.model.features.map((f) => f.id)).toEqual(['a', 'e']);
  });

  it('measures air minus parts, in litres', async () => {
    await call('forma_add_features', {
      features: [
        { id: 'air', op: 'box', size: [100, 100, 100], role: 'air' },
        { id: 'port', op: 'cylinder', diameter: 20, length: 100, role: 'part' },
      ],
    });
    const m = await call<{ volume: number; litres: number; of: string[]; minus: string[] }>('forma_measure', { of: { roles: ['air'] }, minus: { roles: ['part'] } });
    expect(m.of).toEqual(['air']);
    expect(m.minus).toEqual(['port']);
    expect(m.litres).toBeCloseTo((1e6 - Math.PI * 100 * 100) / 1e6, 9);
  });

  it('reads the model and its last build', async () => {
    await call('forma_add_features', { features: [{ id: 'a', op: 'box', size: [1, 2, 3] }] });
    const got = await call<{ model: FormaModel; build: BuildSummary }>('forma_get', {});
    expect(got.model.features).toHaveLength(1);
    expect(got.build.solids[0]!.volume).toBeCloseTo(6, 9);
  });
});

describe('the engine', () => {
  it('validates a model a host hands in', async () => {
    await expect(Promise.resolve().then(() => forma.setModel({ version: 2, features: [] } as unknown as FormaModel))).rejects.toBeInstanceOf(FormaError);
    const out = await forma.setModel({ version: 1, units: 'cm', features: [{ id: 'a', op: 'sphere', diameter: 2 }] });
    expect(out.units).toBe('cm');
    expect(changes.map((c) => c.source)).toEqual(['host']);
  });

  it('shares one build between edits made while one runs', async () => {
    let builds = 0;
    forma.on('build', () => builds++);
    await Promise.all([
      forma.addFeatures([{ id: 'a', op: 'box', size: [1, 1, 1] }]),
      forma.addFeatures([{ id: 'b', op: 'box', size: [1, 1, 1], at: [3, 0, 0] }]),
      forma.addFeatures([{ id: 'c', op: 'box', size: [1, 1, 1], at: [6, 0, 0] }]),
    ]);
    expect(builds).toBeLessThanOrEqual(2);
    expect(forma.summary!.solids).toHaveLength(3);
  });

  it('names the problems in a model', () => {
    expect(validateModel({ version: 1, features: [
      { id: 'a', op: 'box', size: [1, 1] },
      { id: 'b', op: 'cone' },
      { id: 'c', op: 'union', target: 'd', tools: ['a'] },
      { id: 'd', op: 'sphere', diameter: 1 },
    ] })).toEqual([
      'model.features[0].size: expected at least 3 items',
      'model.features[1].op: expected one of "box", "cylinder", "sphere", "extrude", "revolve", "loft", "union", "subtract", "intersect", "shell", "fillet", "chamfer", "transform"',
      'model.features[2]: input "d" is not an earlier feature (it comes later: inputs must come first)',
    ]);
  });
});

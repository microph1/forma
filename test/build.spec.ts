import { beforeAll, describe, expect, it } from 'vitest';
import type { Feature, FormaModel, Profile } from '../src/model';
import type { Kernel } from '../src/kernel/build';
import { kernel } from './kernel';

const model = (features: Feature[], units: FormaModel['units'] = 'cm'): FormaModel => ({ version: 1, units, features });
const cone = (r1: number, r2: number, h: number) => (Math.PI * h * (r1 * r1 + r1 * r2 + r2 * r2)) / 3;

let k: Kernel;
beforeAll(async () => {
  k = await kernel();
});

describe('primitives', () => {
  it('centres a box at `at`', () => {
    const out = k.build(model([{ id: 'b', op: 'box', size: [20, 30, 40], at: [10, 0, 0] }]));
    expect(out.features).toEqual([{ id: 'b', op: 'box', ok: true }]);
    expect(out.solids[0]!.volume).toBeCloseTo(24000, 6);
    expect(out.solids[0]!.bounds).toEqual({ min: [0, -15, -20], max: [20, 15, 20] });
    expect(out.solids[0]!.role).toBe('solid');
  });

  it('lays a cylinder along its axis, centred', () => {
    const out = k.build(model([{ id: 'c', op: 'cylinder', diameter: 4, length: 10, axis: 'x' }]));
    expect(out.solids[0]!.volume).toBeCloseTo(Math.PI * 4 * 10, 6);
    const { min, max } = out.solids[0]!.bounds;
    expect(min[0]).toBeCloseTo(-5);
    expect(max[0]).toBeCloseTo(5);
    expect(max[1]).toBeCloseTo(2);
  });

  it('builds a sphere', () => {
    const out = k.build(model([{ id: 's', op: 'sphere', diameter: 10, at: [0, 5, 0] }]));
    expect(out.solids[0]!.volume).toBeCloseTo((4 / 3) * Math.PI * 125, 4);
    expect(out.solids[0]!.bounds.min[1]).toBeCloseTo(0);
  });
});

describe('profiles and sweeps', () => {
  it('extrudes on XZ upwards, with u = x and v = z', () => {
    const out = k.build(model([{
      id: 'e', op: 'extrude', distance: 3,
      plane: { plane: 'XZ', offset: 5 },
      profile: { shape: 'rect', width: 4, height: 2, at: [10, 20] },
    }]));
    const { min, max } = out.solids[0]!.bounds;
    expect(min.map((v) => +v.toFixed(3))).toEqual([8, 5, 19]);
    expect(max.map((v) => +v.toFixed(3))).toEqual([12, 8, 21]);
  });

  it('extrudes on XY towards +z and YZ towards +x', () => {
    const out = k.build(model([
      { id: 'xy', op: 'extrude', distance: 2, plane: { plane: 'XY' }, profile: { shape: 'circle', diameter: 2 } },
      { id: 'yz', op: 'extrude', distance: -2, plane: { plane: 'YZ', offset: 10 }, profile: { shape: 'ellipse', width: 4, height: 2 } },
    ]));
    expect(out.solids[0]!.bounds.max[2]).toBeCloseTo(2);
    const yz = out.solids[1]!.bounds;
    expect(yz.min[0]).toBeCloseTo(8);
    expect(yz.max[0]).toBeCloseTo(10);
    expect(yz.max[1]).toBeCloseTo(2); // width along y
    expect(yz.max[2]).toBeCloseTo(1); // height along z
    expect(out.solids[1]!.volume).toBeCloseTo(Math.PI * 2 * 1 * 2, 4);
  });

  it('extrudes a polygon and a rounded rectangle', () => {
    const out = k.build(model([
      { id: 'p', op: 'extrude', distance: 1, plane: { plane: 'XY' }, profile: { shape: 'polygon', points: [[0, 0], [4, 0], [0, 3]] } },
      { id: 'r', op: 'extrude', distance: 1, plane: { plane: 'XY', offset: 10 }, profile: { shape: 'rect', width: 10, height: 10, radius: 2 } },
    ]));
    expect(out.solids[0]!.volume).toBeCloseTo(6, 6);
    expect(out.solids[1]!.volume).toBeCloseTo(100 - (4 - Math.PI) * 4, 4);
  });

  it('revolves about a world axis, fully or partly', () => {
    const ring: Profile = { shape: 'rect', width: 2, height: 4, at: [5, 0] };
    const out = k.build(model([
      { id: 'full', op: 'revolve', profile: ring, plane: { plane: 'XY' }, axis: 'y' },
      { id: 'quarter', op: 'revolve', profile: ring, plane: { plane: 'XY' }, axis: 'y', degrees: 90 },
    ]));
    expect(out.solids[0]!.volume).toBeCloseTo(Math.PI * (36 - 16) * 4, 4);
    expect(out.solids[1]!.volume).toBeCloseTo((Math.PI * (36 - 16) * 4) / 4, 4);
  });

  it('lofts a hollow tapered tube to its analytic volume', () => {
    const out = k.build(model([
      { id: 'outer', op: 'loft', sections: [
        { profile: { shape: 'circle', diameter: 10 }, plane: { plane: 'XY' } },
        { profile: { shape: 'circle', diameter: 2 }, plane: { plane: 'XY', offset: 60 } },
      ] },
      { id: 'inner', op: 'loft', sections: [
        { profile: { shape: 'circle', diameter: 8.8 }, plane: { plane: 'XY', offset: -0.01 } },
        { profile: { shape: 'circle', diameter: 0.8 }, plane: { plane: 'XY', offset: 60.01 } },
      ] },
      { id: 'tube', op: 'subtract', target: 'outer', tools: ['inner'] },
    ]));
    expect(out.features.every((f) => f.ok)).toBe(true);
    expect(out.solids.map((s) => s.id)).toEqual(['tube']);
    const expected = cone(5, 1, 60) - cone(4.4, 0.4, 60);
    expect(Math.abs(out.solids[0]!.volume - expected) / expected).toBeLessThan(0.001);
  });
});

describe('booleans', () => {
  it('cuts a port through a box, exactly', () => {
    const out = k.build(model([
      { id: 'box', op: 'box', size: [20, 30, 40] },
      { id: 'port', op: 'cylinder', diameter: 7, length: 40 },
      { id: 'cab', op: 'subtract', target: 'box', tools: ['port'] },
    ]));
    expect(out.solids[0]!.volume / 1000).toBeCloseTo(24 - (Math.PI * 3.5 ** 2 * 40) / 1000, 4);
  });

  it('counts an overlap once in a union, and keeps it in an intersection', () => {
    const out = k.build(model([
      { id: 'a', op: 'box', size: [10, 10, 10] },
      { id: 'b', op: 'box', size: [10, 10, 10], at: [5, 0, 0] },
      { id: 'u', op: 'union', target: 'a', tools: ['b'] },
      { id: 'c', op: 'box', size: [10, 10, 10] },
      { id: 'd', op: 'box', size: [10, 10, 10], at: [5, 0, 0] },
      { id: 'i', op: 'intersect', target: 'c', tools: ['d'] },
    ]));
    expect(out.solids.map((s) => [s.id, Math.round(s.volume)])).toEqual([['u', 1500], ['i', 500]]);
  });
});

describe('shell, fillet, chamfer, transform', () => {
  it('hollows inwards with the top open', () => {
    const out = k.build(model([
      { id: 'b', op: 'box', size: [10, 10, 10] },
      { id: 's', op: 'shell', target: 'b', thickness: 1, open: ['top'] },
    ]));
    expect(out.solids[0]!.volume).toBeCloseTo(1000 - 8 * 8 * 9, 6);
    expect(out.solids[0]!.bounds.max[1]).toBeCloseTo(5);
  });

  it('opens several sides, and grows outwards with a negative thickness', () => {
    const out = k.build(model([
      { id: 'b', op: 'box', size: [10, 10, 10] },
      { id: 'tube', op: 'shell', target: 'b', thickness: 1, open: ['front', 'back'] },
    ]));
    expect(out.solids[0]!.volume).toBeCloseTo(1000 - 8 * 8 * 10, 6);
    const grown = k.build(model([
      { id: 'b', op: 'box', size: [10, 10, 10] },
      { id: 's', op: 'shell', target: 'b', thickness: -1, open: ['top'] },
    ]));
    expect(grown.solids[0]!.bounds.max[0]).toBeCloseTo(6);
  });

  it('makes a closed hollow when no side is open', () => {
    const out = k.build(model([
      { id: 'b', op: 'box', size: [10, 10, 10] },
      { id: 's', op: 'shell', target: 'b', thickness: 1 },
    ]));
    expect(out.solids[0]!.volume).toBeCloseTo(1000 - 512, 6);
  });

  it('shells a rounded extrusion', () => {
    const out = k.build(model([
      { id: 'e', op: 'extrude', profile: { shape: 'rect', width: 20, height: 30, radius: 4 }, plane: { plane: 'XY' }, distance: 50 },
      { id: 's', op: 'shell', target: 'e', thickness: 1.8, open: ['front'] },
    ]));
    expect(out.features[1]).toEqual({ id: 's', op: 'shell', ok: true });
    expect(out.solids[0]!.volume / 1000).toBeCloseTo(8.6449, 3);
  });

  it('fillets edges along an axis, and chamfers all', () => {
    const out = k.build(model([
      { id: 'b', op: 'box', size: [10, 10, 10] },
      { id: 'f', op: 'fillet', target: 'b', radius: 1, along: 'z' },
      { id: 'c0', op: 'box', size: [10, 10, 10], at: [20, 0, 0] },
      { id: 'c', op: 'chamfer', target: 'c0', radius: 1 },
    ]));
    expect(out.solids[0]!.volume).toBeCloseTo(1000 - 4 * (1 - Math.PI / 4) * 10, 4);
    expect(out.solids[1]!.volume).toBeLessThan(1000);
  });

  it('mirrors, rotates and translates, in that order', () => {
    const out = k.build(model([
      { id: 'b', op: 'box', size: [2, 2, 2], at: [5, 0, 0] },
      { id: 't', op: 'transform', target: 'b', mirror: 'YZ', rotate: { axis: 'z', degrees: 90 }, translate: [0, 0, 10] },
    ]));
    // mirrored to x = -5, rotated 90° about z to y = -5, moved to z = 10
    const { min, max } = out.solids[0]!.bounds;
    expect((min[1] + max[1]) / 2).toBeCloseTo(-5);
    expect((min[2] + max[2]) / 2).toBeCloseTo(10);
    expect((min[0] + max[0]) / 2).toBeCloseTo(0);
  });
});

describe('errors stay with their feature', () => {
  it('reports a failing feature and its dependents, and builds the rest', () => {
    const out = k.build(model([
      { id: 'a', op: 'box', size: [10, 10, 10] },
      { id: 'bad', op: 'fillet', target: 'a', radius: 20 },
      { id: 'after', op: 'transform', target: 'bad', translate: [1, 0, 0] },
      { id: 'other', op: 'sphere', diameter: 4, at: [30, 0, 0] },
    ]));
    expect(out.features.map((f) => f.ok)).toEqual([true, false, false, true]);
    expect(out.features[1]!.error).toBeTruthy();
    expect(out.features[2]!.error).toBe('input "bad" failed');
    // `a` is consumed by the failed fillet, so only `other` is left
    expect(out.solids.map((s) => s.id)).toEqual(['other']);
  });

  it('reports an empty boolean result', () => {
    const out = k.build(model([
      { id: 'a', op: 'box', size: [1, 1, 1] },
      { id: 'b', op: 'box', size: [1, 1, 1], at: [10, 0, 0] },
      { id: 'i', op: 'intersect', target: 'a', tools: ['b'] },
    ]));
    expect(out.features[2]).toMatchObject({ ok: false, error: expect.stringContaining('empty') });
  });

  it('says which side has no face to open', () => {
    const out = k.build(model([
      { id: 's', op: 'sphere', diameter: 10 },
      { id: 'h', op: 'shell', target: 's', thickness: 1, open: ['top'] },
    ]));
    expect(out.features[1]!.error).toContain('no flat face on the top side');
  });
});

describe('roles and measuring', () => {
  const cabinet = (): FormaModel => model([
    { id: 'outside', op: 'box', size: [30, 40, 30] },
    { id: 'inside', op: 'box', size: [27, 37, 27] },
    { id: 'walls', op: 'subtract', target: 'outside', tools: ['inside'], role: 'wall' },
    { id: 'air', op: 'box', size: [27, 37, 27], role: 'air' },
    { id: 'brace', op: 'cylinder', diameter: 2, length: 27, axis: 'x', role: 'part' },
    { id: 'tube', op: 'cylinder', diameter: 5, length: 10, axis: 'z', at: [0, 10, 0], role: 'part' },
  ]);

  it('gives every solid its role; a boolean inherits its target\'s', () => {
    const out = k.build(model([
      { id: 'a', op: 'box', size: [2, 2, 2], role: 'wall' },
      { id: 'b', op: 'sphere', diameter: 1 },
      { id: 'c', op: 'subtract', target: 'a', tools: ['b'] },
    ]));
    expect(out.solids.map((s) => [s.id, s.role])).toEqual([['c', 'wall']]);
  });

  it('measures air minus the parts inside it, exactly, in litres', () => {
    k.build(cabinet());
    const air = k.measure({ of: { roles: ['air'] }, minus: { roles: ['part'] } });
    const expected = 27 * 37 * 27 - Math.PI * 1 * 27 - Math.PI * 2.5 ** 2 * 10;
    expect(air.of).toEqual(['air']);
    expect(air.minus).toEqual(['brace', 'tube']);
    expect(air.volume).toBeCloseTo(expected, 4);
    expect(air.litres).toBeCloseTo(expected / 1000, 6);
    expect(air.units).toBe('cm');
  });

  it('measures any feature by id, consumed ones included', () => {
    k.build(cabinet());
    const inside = k.measure({ of: { ids: ['inside'] } });
    expect(inside.volume).toBeCloseTo(27 * 37 * 27, 4);
    expect(inside.centreOfMass!.map((v) => Math.abs(+v.toFixed(6)))).toEqual([0, 0, 0]);
    expect(() => k.measure({ of: { ids: ['nope'] } })).toThrow(/"nope" is not a built feature/);
  });

  it('measures everything when no selection is given', () => {
    const out = k.build(model([
      { id: 'a', op: 'box', size: [10, 10, 10] },
      { id: 'b', op: 'box', size: [10, 10, 10], at: [5, 0, 0] },
    ], 'mm'));
    const all = k.measure();
    expect(all.volume).toBeCloseTo(1500, 6); // the overlap counted once
    expect(all.litres).toBeCloseTo(0.0015, 9);
    expect(out.solids).toHaveLength(2);
  });
});

describe('meshes and the cache', () => {
  it('meshes every solid with its edges', () => {
    const out = k.build(model([{ id: 'c', op: 'cylinder', diameter: 10, length: 20 }]));
    const mesh = out.meshes[0]!;
    expect(mesh.vertices.length % 3).toBe(0);
    expect(mesh.normals.length).toBe(mesh.vertices.length);
    expect(mesh.triangles.length % 3).toBe(0);
    expect(mesh.edges.length % 6).toBe(0);
    expect(mesh.edges.length).toBeGreaterThan(0);
  });

  it('does not draw hidden solids differently from how it measures them', () => {
    const out = k.build(model([{ id: 'h', op: 'box', size: [1, 1, 1], hidden: true }]));
    expect(out.solids[0]!.hidden).toBe(true);
    expect(out.meshes[0]!.hidden).toBe(true);
  });

  it('rebuilds a renamed or re-roled feature from the cache, and an edited one from scratch', () => {
    const base = model([
      { id: 'a', op: 'box', size: [10, 10, 10] },
      { id: 'b', op: 'sphere', diameter: 12 },
      { id: 'c', op: 'intersect', target: 'a', tools: ['b'] },
      { id: 'd', op: 'transform', target: 'c', translate: [1, 0, 0] },
    ]);
    const first = k.build(base);
    const renamed = k.build({ ...base, features: base.features.map((f) => (f.id === 'd' ? { ...f, name: 'rounded', role: 'part' } : f)) });
    expect(renamed.solids[0]).toMatchObject({ name: 'rounded', role: 'part', volume: first.solids[0]!.volume });
    const edited = k.build({ ...base, features: base.features.map((f) => (f.id === 'b' ? { ...f, diameter: 14 } : f)) });
    expect(edited.features.filter((f) => !f.ok)).toEqual([]);
    expect(edited.solids[0]!.volume).toBeGreaterThan(first.solids[0]!.volume);
  });
});

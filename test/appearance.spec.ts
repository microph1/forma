import { ToolRegistry } from '@microphi/agent-tools';
import { beforeEach, describe, expect, it } from 'vitest';
import { Forma } from '../src/forma';
import type { FormaModel, ViewAngles } from '../src/model';
import { formaTools } from '../src/tools';
import { inProcess } from './kernel';

let forma: Forma;
let tools: ToolRegistry;
let builds: number;
let changes: FormaModel[];

beforeEach(async () => {
  forma = new Forma(await inProcess());
  tools = new ToolRegistry();
  tools.register(formaTools(forma));
  await forma.setModel({ version: 1, features: [
    { id: 'cab', op: 'box', size: [10, 10, 10], role: 'wall' },
    { id: 'tweeter', op: 'sphere', diameter: 2, at: [0, 0, 6], role: 'part' },
  ] });
  builds = 0;
  changes = [];
  forma.on('build', () => builds++);
  forma.on('change', (model) => changes.push(model));
});

describe('appearance', () => {
  it('is set by a tool, saved with the model, and does not rebuild', async () => {
    const out = await tools.call('forma_set_appearance', { set: {
      background: 'linear-gradient(#12002b, #3b0a5e)',
      roles: { wall: { color: '#1b1035', edges: '#ff2bd6' } },
      features: { tweeter: { emissive: '#00f0ff' } },
      xray: false,
    } });
    expect(out).toEqual({ appearance: {
      background: 'linear-gradient(#12002b, #3b0a5e)',
      roles: { wall: { color: '#1b1035', edges: '#ff2bd6' } },
      features: { tweeter: { emissive: '#00f0ff' } },
      xray: false,
    } });
    expect(forma.model.appearance?.roles?.['wall']?.color).toBe('#1b1035');
    expect(changes).toHaveLength(1);
    expect(builds).toBe(0);
  });

  it('merges field by field; null removes; replace sets it whole', async () => {
    forma.setAppearance({ roles: { wall: { color: '#111', opacity: 0.5 } }, edges: false });
    forma.setAppearance({ roles: { wall: { opacity: null, emissive: '#f0f' } } });
    expect(forma.model.appearance).toEqual({ roles: { wall: { color: '#111', emissive: '#f0f' } }, edges: false });
    forma.setAppearance({ roles: { wall: null } });
    expect(forma.model.appearance).toEqual({ edges: false });
    await tools.call('forma_set_appearance', { replace: { grid: false } });
    expect(forma.model.appearance).toEqual({ grid: false });
    await tools.call('forma_set_appearance', { replace: {} });
    expect(forma.model.appearance).toBeUndefined();
  });

  it('refuses a bad look and changes nothing', async () => {
    await expect(tools.call('forma_set_appearance', { set: { roles: { wall: { opacity: 2 } } } })).rejects.toThrow(/opacity/);
    expect(() => forma.setAppearance({ roles: { wall: { glow: 1 } } })).toThrow(/glow/);
    expect(forma.model.appearance).toBeUndefined();
  });

  it('drops the look of a removed feature', async () => {
    forma.setAppearance({ features: { tweeter: { emissive: '#0ff' } }, xray: true });
    await forma.removeFeatures(['tweeter']);
    expect(forma.model.appearance).toEqual({ xray: true });
  });

  it('is validated when a host hands a model in', async () => {
    expect(() => forma.setModel({ version: 1, features: [], appearance: { background: 3 } } as unknown as FormaModel)).toThrow(/background/);
  });
});

describe('forma_view', () => {
  it('exists only with a view to drive, and passes the request through', async () => {
    expect(tools.has('forma_view')).toBe(false);
    const requests: unknown[] = [];
    const withView = new ToolRegistry();
    withView.register(formaTools(forma, { view: { view: (request): ViewAngles => (requests.push(request), { azimuth: 90, elevation: 0 }) } }));
    expect(await withView.call('forma_view', { view: 'right' })).toEqual({ azimuth: 90, elevation: 0 });
    await expect(withView.call('forma_view', { view: 'diagonal' })).rejects.toThrow(/view/);
    expect(requests).toEqual([{ view: 'right' }]);
  });
});

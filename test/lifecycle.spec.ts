import { describe, expect, it } from 'vitest';
import { Forma } from '../src/forma';
import type { KernelLike } from '../src/kernel/protocol';
import { overlayAppearance, type FormaModel } from '../src/model';

const box: FormaModel = { version: 1, features: [{ id: 'b', op: 'box', size: [1, 1, 1] }] };

/** A kernel that never answers until stopped, then rejects what is pending, like WorkerKernel. */
function stalled(): KernelLike {
  const pending: ((error: Error) => void)[] = [];
  const wait = () => new Promise<never>((_resolve, reject) => pending.push(reject));
  return {
    build: wait,
    measure: wait,
    terminate: () => { for (const reject of pending.splice(0)) reject(new Error('the forma kernel was stopped')); },
  };
}

describe('dispose', () => {
  it('settles pending builds without rejecting, and later calls too', async () => {
    const forma = new Forma(stalled());
    const errors: Error[] = [];
    forma.on('error', (error) => errors.push(error));
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => unhandled.push(reason);
    process.on('unhandledRejection', onUnhandled);

    const build = forma.setModel(box);
    let measured = false;
    void forma.measure({}).then(() => { measured = true; });
    forma.dispose();

    const summary = await build;
    expect(summary.ok).toBe(false);
    expect(summary.errors).toEqual([{ id: 'kernel', error: 'the forma kernel was stopped' }]);
    expect((await forma.rebuild()).ok).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 20));
    process.off('unhandledRejection', onUnhandled);
    expect(measured).toBe(false); // a measurement never settles
    expect(errors).toEqual([]);
    expect(unhandled).toEqual([]);
  });
});

describe('overlayAppearance', () => {
  it('lays the model over the host: per key, and per look field for roles and features', () => {
    const host = {
      roles: { wall: { color: '#aaa', opacity: 0.34, edges: '#fff' }, air: { opacity: 0 } },
      features: { left: { color: '#c00' } },
      background: '#111', edges: true, grid: false,
    };
    const model = { roles: { wall: { color: '#123' } }, features: { tweeter: { emissive: '#0ff' } }, background: '#fff' };
    expect(overlayAppearance(host, model)).toEqual({
      roles: { wall: { color: '#123', opacity: 0.34, edges: '#fff' }, air: { opacity: 0 } },
      features: { left: { color: '#c00' }, tweeter: { emissive: '#0ff' } },
      background: '#fff', edges: true, grid: false,
    });
    expect(overlayAppearance(undefined, model)).toEqual(model);
    expect(overlayAppearance(host, undefined)).toEqual(host);
  });
});

describe('measure', () => {
  it('reuses the last build while the geometry is unchanged', async () => {
    const { inProcess } = await import('./kernel');
    const forma = new Forma(await inProcess());
    let builds = 0;
    const litres: number[] = [];
    // a host that measures on every build: must not set off another
    forma.on('build', () => {
      builds++;
      void forma.measure({ of: { ids: ['b'] } }).then((m) => litres.push(Math.round(m.litres * 1000) / 1000));
    });
    await forma.setModel({ version: 1, units: 'mm', features: [{ id: 'b', op: 'box', size: [100, 100, 100] }] });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(builds).toBe(1);
    expect(litres).toEqual([1]);

    forma.setAppearance({ roles: { solid: { color: '#f00' } } });
    await forma.measure();
    expect(builds).toBe(1); // the appearance is not geometry

    await forma.updateFeature('b', { size: [200, 100, 100] });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(builds).toBe(2);
    expect(litres).toEqual([1, 2]);
  });
});

import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const opencascade = (await import(require.resolve('replicad-opencascadejs'))).default;
const r = await import(require.resolve('replicad'));
r.setOC(await opencascade({ wasmBinary: readFileSync(require.resolve('replicad-opencascadejs/wasm')) }));
const box = () => r.makeBox([0, 0, 0], [10, 10, 10]);
const bb = (s) => s.boundingBox.bounds.map((p) => p.map((v) => +v.toFixed(2)));
for (const [label, fn] of [
  ['top containsPoint', (f) => f.containsPoint([5, 10, 5])],
  ['inPlane ZX 10', (f) => f.inPlane('ZX', 10)],
]) {
  for (const t of [1, -1]) {
    try { const s = box().shell(t, fn); console.log(label, t, r.measureVolume(s).toFixed(1), JSON.stringify(bb(s))); } catch (e) { console.log(label, t, 'ERR', String(e).slice(0, 80)); }
  }
}
try { const s = box().shell({ thickness: 1, filter: (f) => f.containsPoint([5, 10, 5]) }); console.log('obj', r.measureVolume(s).toFixed(1)); } catch (e) { console.log('obj ERR', String(e).slice(0,80)); }

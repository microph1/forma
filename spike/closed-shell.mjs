// Spike: closed hollow, ellipse orientation, negative extrude, partial revolve.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const opencascade = (await import('replicad-opencascadejs')).default;
const r = await import('replicad');
r.setOC(await opencascade({ wasmBinary: readFileSync(require.resolve('replicad-opencascadejs/wasm')) }));
const bb = (s) => s.boundingBox.bounds.map((p) => p.map((v) => +v.toFixed(2)));
const box = () => r.makeBox([0, 0, 0], [10, 10, 10]);
for (const t of [1, -1]) {
  try { const s = box().shell(t, (f) => f.inPlane('XY', 1e6)); console.log('closed', t, r.measureVolume(s).toFixed(1), JSON.stringify(bb(s))); } catch (e) { console.log('closed ERR', t, String(e).slice(0, 120)); }
}
console.log('ellipse', JSON.stringify(bb(r.drawEllipse(2, 5).sketchOnPlane('XY').extrude(1))));
console.log('ellipse rot', JSON.stringify(bb(r.drawEllipse(5, 2).rotate(90).sketchOnPlane('XY').extrude(1))));
console.log('neg extrude', JSON.stringify(bb(r.drawRectangle(2, 2).sketchOnPlane('XY', 3).extrude(-4))));
const rev = r.drawRectangle(2, 4).translate([5, 0]).sketchOnPlane('XY').revolve([0, 1, 0], { origin: [0, 0, 0], angle: 90 });
console.log('revolve 90', r.measureVolume(rev).toFixed(2), (Math.PI * (36 - 16) * 4 / 4).toFixed(2), JSON.stringify(bb(rev)));
const poly = r.draw([0, 0]).lineTo([4, 0]).lineTo([0, 3]).close().sketchOnPlane('ZX', 2).extrude(1);
console.log('poly ZX', JSON.stringify(bb(poly)), r.measureVolume(poly));
const ff = new r.FaceFinder().inPlane('ZX', 10).find(box());
console.log('finder', ff.length);
const vp = r.measureShapeVolumeProperties(box()); console.log('com', vp.volume, vp.centerOfMass);
const b = box(); const c = b.clone(); b.delete(); console.log('clone survives', r.measureVolume(c));

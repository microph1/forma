import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const opencascade = (await import(require.resolve('replicad-opencascadejs'))).default;
const r = await import(require.resolve('replicad'));
r.setOC(await opencascade({ wasmBinary: readFileSync(require.resolve('replicad-opencascadejs/wasm')) }));
const bb = (s) => { const b = s.boundingBox.bounds; return b.map((p) => p.map((v) => +v.toFixed(2))); };
for (const plane of ['XY', 'XZ', 'YZ', 'ZX']) {
  const s = r.drawRectangle(4, 2).translate([10, 20]).sketchOnPlane(plane, 5).extrude(3);
  console.log(plane, JSON.stringify(bb(s)));
}
const rev = r.drawRectangle(2, 4).translate([5, 0]).sketchOnPlane('XY').revolve([0, 1, 0]);
console.log('revolve', JSON.stringify(bb(rev)), (r.measureVolume(rev)).toFixed(2), (Math.PI * (6 * 6 - 4 * 4) * 4).toFixed(2));
console.log(Object.keys(r.drawRectangle(1,1).sketchOnPlane('XY')).slice(0,5), typeof r.drawRectangle(1,1).sketchOnPlane('XY').loftWith);
const box = r.makeBox([0, 0, 0], [10, 10, 10]);
console.log('shell', r.measureVolume(box.shell(1, (f) => f.inPlane('XZ', 10))).toFixed(2), 1000 - 8 * 8 * 9);
console.log('fillet', r.measureVolume(box.fillet(1, (e) => e.inDirection('Z'))).toFixed(2));

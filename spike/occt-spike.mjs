// Spike: replicad (OpenCascade) in Node: exact volumes for the shapes a speaker cabinet needs.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const t0 = performance.now();
const opencascade = (await import(require.resolve('replicad-opencascadejs'))).default;
const replicad = await import(require.resolve('replicad'));
const wasmBinary = readFileSync(require.resolve('replicad-opencascadejs/wasm'));
const oc = await opencascade({ wasmBinary });
replicad.setOC(oc);
const loaded = performance.now() - t0;
const { drawRoundedRectangle, makeBaseBox, makeCylinder, drawCircle, measureVolume } = replicad;

const L = (cm3) => +(cm3 / 1000).toFixed(4);

// 1. a box minus a cylinder (a port through it): exact, overlaps handled
const box = makeBaseBox(20, 30, 40);            // cm, 24 L
const port = makeCylinder(3.5, 40, [0, 0, 0], [0, 0, 1]);
const boxMinusPort = box.cut(port);

// 2. a hollow tapered tube (Nautilus-style): loft from a 10 cm circle to a 2 cm one over 60 cm, 0.6 cm wall
const outer = drawCircle(5).sketchOnPlane('XY', 0).loftWith(drawCircle(1).sketchOnPlane('XY', 60));
const inner = drawCircle(4.4).sketchOnPlane('XY', -0.01).loftWith(drawCircle(0.4).sketchOnPlane('XY', 60.01));
const tube = outer.cut(inner);
const coneVolume = (r1, r2, h) => (Math.PI * h * (r1 * r1 + r1 * r2 + r2 * r2)) / 3;

// 3. two overlapping blocks: the union counts the overlap once
const a = makeBaseBox(10, 10, 10);
const b = makeBaseBox(10, 10, 10).translate([5, 0, 0]);
const union = a.fuse(b);

// 4. a rounded-rectangle shell, extruded: a curved enclosure wall
const shell = drawRoundedRectangle(20, 30, 4).sketchOnPlane().extrude(50).shell(1.8, (f) => f.inPlane('XY', 50));

const t1 = performance.now();
const mesh = tube.mesh({ tolerance: 0.05, angularTolerance: 0.2 });
const t2 = performance.now();

console.log(JSON.stringify({
  wasmMB: +(wasmBinary.length / 1e6).toFixed(1),
  loadMs: Math.round(loaded),
  boxMinusPort: { litres: L(measureVolume(boxMinusPort)), expected: L(24000 - Math.PI * 3.5 ** 2 * 40) },
  taperedTube: { wallLitres: L(measureVolume(tube)), expected: L(coneVolume(5, 1, 60) - coneVolume(4.4, 0.4, 60)) },
  overlapUnion: { litres: L(measureVolume(union)), expected: 1.5 },
  roundedShell: { wallLitres: L(measureVolume(shell)) },
  tubeMesh: { triangles: mesh.triangles.length / 3, ms: Math.round(t2 - t1) },
}, null, 2));

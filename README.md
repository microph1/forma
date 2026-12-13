# @microphi/forma

[![CI](https://github.com/microph1/forma/actions/workflows/ci.yml/badge.svg)](https://github.com/microph1/forma/actions/workflows/ci.yml)

> Agent-first 3D CAD as a web component.

forma is a headless CAD: there is no modelling UI. Agents build and edit a
3D model through tools published on the page with
[`@microphi/agent-tools`](https://github.com/microph1/agent-tools)
(`window.agentTools`), and `<phi-forma>` shows it. Any page pulls in one
script plus the element and gets exact B-rep CAD that agents can drive. All
computation runs in the browser, in a Web Worker running OpenCascade
(through [replicad](https://replicad.xyz)); there is no backend.

- **A feature tree**, typed and validated: boxes, cylinders, spheres;
  profiles (rectangles with rounded corners, circles, ellipses, polygons)
  extruded, revolved or lofted; union, subtract, intersect; shells with open
  sides; fillets and chamfers; transforms.
- **Exact measuring:** volume, litres, area, bounds and centre of mass of any
  selection of solids, minus another.
- **Roles:** each solid left at the end carries a string tag whose meaning
  is the host's (`wall`, `air`, `part`, …); forma tints and measures by it.
- **Per-feature errors:** a failing feature says why and the rest still
  builds.
- **Incremental rebuilds:** an edit rebuilds only what depends on it.

## Install

```sh
npm install https://github.com/microph1/forma/releases/download/v0.1.0/microphi-forma-0.1.0.tgz
```

Each release attaches a prebuilt tarball to its
[GitHub Release](https://github.com/microph1/forma/releases); installing it
needs no registry and no token. `npm install github:microph1/forma#v0.1.0`
also works, but builds the package on your machine.

Or load it from the CDN at [forma.microphi.io](https://forma.microphi.io),
with no install at all; every version stays at its own path, cached for a year,
and `latest/` follows the newest release:

```html
<script type="module" src="https://forma.microphi.io/v0.1.0/forma.js"></script>
```

`dist/` holds three files that are served together:

| File | |
|---|---|
| `forma.js` | the element, the engine and the tools (ESM, ~640 KB, 3D view included) |
| `forma.worker.js` | the kernel worker, started on the first build |
| `replicad_single.wasm` | OpenCascade (22.9 MB; 5.5 MB brotli, 7.2 MB gzip). Serve it with a long-lived cache header: its URL changes with the version. |

## Use

```html
<script type="module" src="/forma/forma.js"></script>

<phi-forma id="cad" style="height: 480px"></phi-forma>

<script type="module">
  const cad = document.getElementById('cad');
  cad.colors = { wall: '#c9a27e', air: '#7fb3d5' };
  cad.model = {
    version: 1,
    units: 'mm',
    features: [
      { id: 'outside', op: 'box', size: [300, 400, 300] },
      { id: 'walls', op: 'shell', target: 'outside', thickness: 18, role: 'wall' },
      { id: 'air', op: 'box', size: [264, 364, 264], role: 'air' },
    ],
  };
  cad.addEventListener('model-change', (e) => save(e.detail));   // an agent edited it
  cad.addEventListener('rebuild', (e) => console.log(e.detail.solids));
</script>
```

The worker is looked up next to `forma.js`; when the files live elsewhere
(e.g. copied into an app's assets) give `worker-src` (and `wasm-src` if the
WASM is not next to the worker). From a bundler, import the module for its
side effect (`import '@microphi/forma'`) and copy `dist/forma.worker.js` and
`dist/replicad_single.wasm` to the served assets.

### The element

| Input | |
|---|---|
| `model` | the model to show: an object, or JSON in the attribute. Setting it does not fire `model-change`. |
| `forma` | the engine: read it back (`cad.forma.measure(...)`), or give your own to share it |
| `transparent` | see-through solids (x-ray); the model's `appearance.xray` overrides it |
| `edges` | draw edges; default `true` |
| `controls` | the fit / x-ray / edges buttons; default `true` |
| `colors` | role → CSS colour, as defaults under the model's `appearance`; other roles get a stable colour from their name |
| `appearance` | the host's look (an `Appearance`, or JSON in the attribute), under the model's own: the model wins per key, and per role or solid per look field. For theme-dependent looks that should not be saved with the model |
| `tools` | `auto` (default): expose the tools as `window.agentTools` unless the page already has it; `none` |
| `registry` | register the tools in this `ToolRegistry` (the host's) instead |
| `worker-src`, `wasm-src` | where the kernel worker and its WASM are served |

| Event | `detail` |
|---|---|
| `model-change` | the model, after an edit made through the tools or the engine |
| `rebuild` | `BuildSummary`: `ok`, `units`, per-feature `features` and `errors`, `solids` (id, name, role, volume, litres, area, bounds), `ms` |
| `forma-error` | `{ message, issues }`: an invalid model, or the kernel failed |

A host app that already publishes its own tools hands its registry to the
element (`cad.registry = registry`), or registers them itself:
`registry.register(formaTools(cad.forma))`.

### The engine

`Forma` holds the model, edits it and rebuilds it in the kernel; the element
and the tools both drive it.

```ts
const forma = cad.forma;
await forma.addFeatures([{ id: 'brace', op: 'cylinder', diameter: 20, length: 264, axis: 'x', role: 'part' }]);
await forma.updateFeature('walls', { thickness: 12 });
await forma.removeFeatures(['brace']);
const air = await forma.measure({ of: { roles: ['air'] }, minus: { roles: ['part'] } });
air.litres;
```

Edits are validated before they apply: an invalid one throws a `FormaError`
listing each problem and leaves the model unchanged.

### In Node

`@microphi/forma/node` gives the same engine with the kernel in process (no
browser, no worker; the WASM is read from the package), for a host's unit
tests or scripts:

```ts
import { createForma } from '@microphi/forma/node';

const forma = await createForma({ model });          // built before it resolves
forma.summary.solids;                                 // volumes, litres, bounds
const c1 = await forma.measure({ of: { ids: ['c1'] }, minus: { roles: ['part'] } });
```

`measure` reuses the last build while the geometry is unchanged, so a host can
measure on every `rebuild` event. After `dispose()` nothing rejects: builds
resolve with an error saying the kernel was stopped, and measurements never
settle.

`minus` is an exact boolean cut: only the parts of `minus` that overlap `of`
are taken out.

## The model

One right-handed frame: x right, y up, z towards the viewer (the front).
Lengths are in the model's `units` (default `mm`).

| Op | |
|---|---|
| `box` | `size: [x, y, z]`, centred at `at` |
| `cylinder` | `diameter`, `length` along `axis` (default `z`), centred at `at` |
| `sphere` | `diameter`, centred at `at` |
| `extrude` | `profile` on `plane`, pushed `distance` along the plane's normal |
| `revolve` | `profile` on `plane`, about the world `axis`, `degrees` (default 360) |
| `loft` | through two or more `sections` (`profile` + `plane`), smooth or `ruled` |
| `union`, `subtract`, `intersect` | `target` with `tools` |
| `shell` | `target` into walls of `thickness` (positive inwards, negative outwards), `open` sides removed |
| `fillet`, `chamfer` | `target`'s edges, all or only those `along` an axis, by `radius` |
| `transform` | `target`: `mirror`, then `rotate`, then `translate` |

Planes are `XY` (normal +z), `XZ` (level, normal +y) and `YZ` (normal +x),
with an `offset` along the normal; a profile's `(u, v)` are XY → (x, y),
XZ → (x, z), YZ → (y, z). Profiles: `rect` (`width`, `height`, optional
corner `radius`), `circle`, `ellipse`, `polygon`, centred at `at`.

A feature used as input by a later one is consumed: not drawn, still
measurable by id. Every feature takes `id`, and optionally `name`, `role`
(default: its target's, else `solid`) and `hidden` (built and measured, not
drawn).

### Appearance

`appearance` (optional) is the model's own look, saved with it and set by
`forma_set_appearance` or `Forma.setAppearance(patch)` (no rebuild):
`roles` and `features` map a role or a solid's id to `{ color, opacity,
emissive, edges }`, plus `background` (a CSS colour or gradient), `xray`,
`edges`, `edgeColor` and `grid`. It is laid over the element's `appearance`
(per key, and per look field for each role and solid) and overrides its `colors`,
`transparent` and `edges`; a solid's look overrides its role's.

## Agent tools

| Tool | |
|---|---|
| `forma_get` | the tree and the last rebuild |
| `forma_add_features` | add features (at the end, or `after` / `before` one); answers the rebuild |
| `forma_update_feature` | merge changes into one feature; `null` removes a property |
| `forma_remove_features` | remove features; `cascade` removes those that use them |
| `forma_measure` | volume, litres, area, bounds, centre of mass of `of` minus `minus` |
| `forma_set_appearance` | the model's look, saved with it: per-role and per-solid colour, opacity, glow (`emissive`), edge colour; background (CSS colour or gradient), x-ray, edges, grid |
| `forma_view` | frame the model from a preset (iso, front, back, left, right, top, bottom) or azimuth/elevation; only where there is a view (the element) |

An agent reads `agentTools.help()`, then `agentTools.describe('forma_add_features')`
for the full schema of every op. Edits answer the rebuild: per-feature ok or
error, and the solids with their volumes.

## Develop

```sh
npm install
npm test          # vitest, against the real OpenCascade kernel in Node
npm start         # the demo at http://localhost:8800/demo/, rebuilt on change
npm run build     # dist/ (bundles) and lib/ (types)
```

Releases are automatic. When CI passes on `main` and there are `feat`, `fix`
or `perf` commits since the last tag, it runs commit-and-tag-version: the next
version from those Conventional Commits, `CHANGELOG.md`, a release commit and
the tag `vX.Y.Z`, pushed to `main`. It then runs the Release workflow, which
tests, builds, packs, attaches the tarball to a GitHub Release and deploys
forma.microphi.io. To choose the version yourself, release by hand; the pushed
tag starts the same workflow:

```sh
npm run release -- --release-as minor
```

The site at forma.microphi.io lives in `site/` (Flux, prerendered to
Declarative Shadow DOM) and `infra/` (CDK: S3 and CloudFront). The Release
workflow deploys it with each version:

```sh
npm run site:serve         # site-dist/ at http://localhost:8801/, after npm run build
```

The design, and what comes next (sections, renders for agents, STEP/STL
export, the script feature, sweeps), is in [docs/design.md](docs/design.md).
Notes for coding agents are in [AGENTS.md](AGENTS.md).

## Licence

MIT © 2026 Davide Cavaliere. The kernel worker loads
[replicad-opencascadejs](https://github.com/sgenoud/replicad), which is
LGPL-2.1: it ships unmodified as its own WASM file, with its licence in
`dist/LICENSE.replicad-opencascadejs.txt`.

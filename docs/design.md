# forma: design

A headless, agent-first 3D CAD delivered as a web component. There is no
modelling UI: agents build and edit the model through tools published on the
page with [`@microphi/agent-tools`](https://github.com/microph1/agent-tools)
(`window.agentTools`), and `<phi-forma>` shows it. All computation runs in
the browser; there is no backend.

forma is domain-agnostic. A host gives meaning to it through **roles**: its
first consumer, speakerlab, tags solids `wall`, `air` and `part`, and feeds
the volume of `air` less the `part`s inside it to its acoustics. Nothing in
forma knows about loudspeakers.

## Decisions

- **Kernel:** OpenCascade through [replicad](https://replicad.xyz)
  (`replicad` 1.2.2 + `replicad-opencascadejs` 1.2.1, LGPL-2.1, shipped as its
  own WASM file). Exact B-rep solids: booleans, lofts, sweeps, shells,
  fillets, exact volumes, STEP/STL export. 22.9 MB raw, 5.5 MB brotli,
  7.2 MB gzip.
- **Where it runs:** a dedicated module Web Worker, started on the first
  build; meshes come back as transferable buffers. The WASM is cached by the
  browser at an immutable, versioned URL. A service worker for offline use
  can come later: it would cache the files, while the worker computes. A
  worker script on another origin (a CDN) is started through a same-origin
  blob that imports it.
- **The model is a feature tree:** typed, validated against JSON Schemas,
  diffable, plus (phase 3) a sandboxed `script` feature as the escape hatch.
- **The model is the whole object**, not decorations on a fixed shape: walls,
  shells and cavities are features. The solids left at the end of the tree
  carry a `role`.
- **Rebuilds are incremental:** each feature's shape is cached under a key
  made of its geometry and its inputs' keys, so an edit rebuilds only what
  depends on it; renaming or re-roling a feature rebuilds nothing.

## The model

```ts
interface FormaModel { version: 1; units?: 'mm' | 'cm' | 'm' | 'in'; features: Feature[] }

type Feature = { id: string; name?: string; role?: string; hidden?: boolean } & (
  | { op: 'box'; size: Vec3; at?: Vec3 }                                  // centred at `at`
  | { op: 'cylinder'; diameter: number; length: number; axis?: Axis; at?: Vec3 }
  | { op: 'sphere'; diameter: number; at?: Vec3 }
  | { op: 'extrude'; profile: Profile; plane: Plane; distance: number }
  | { op: 'revolve'; profile: Profile; plane: Plane; axis: Axis; degrees?: number }
  | { op: 'loft'; sections: { profile: Profile; plane: Plane }[]; ruled?: boolean }
  | { op: 'union' | 'subtract' | 'intersect'; target: string; tools: string[] }
  | { op: 'shell'; target: string; thickness: number; open?: Side[] }
  | { op: 'fillet' | 'chamfer'; target: string; radius: number; along?: Axis }
  | { op: 'transform'; target: string; mirror?: 'XY' | 'XZ' | 'YZ'; rotate?: { axis; degrees; about? }; translate?: Vec3 }
);
```

- **Frame:** right-handed, x right, y up, z towards the viewer (the front).
- **Planes:** `XY` faces the front (normal +z), `XZ` is level (normal +y),
  `YZ` faces the side (normal +x), each with an `offset` along its normal.
  A profile is drawn in the plane's (u, v): XY → (x, y), XZ → (x, z),
  YZ → (y, z). (replicad's own `XZ` has its normal along −y; forma maps its
  `XZ` onto replicad's `ZX` with u and v swapped.)
- **Profiles:** `rect` (optional corner `radius`), `circle`, `ellipse`,
  `polygon`, centred at `at`.
- **Consumption:** a feature used as input by a later one is consumed: it is
  not drawn, but stays measurable by id. What is left at the end is the
  model's solids.
- **Roles:** a string with host-defined meaning; default the target's role,
  else `solid`. forma tints by role and measures by role.
- **Shell:** positive thickness hollows inwards (the outside stays), negative
  grows outwards; `open` names the sides of the target's bounding box whose
  flat faces are removed. No open side gives a closed hollow (inwards only).
- **Errors** stay with their feature: a failing feature reports why, the
  features that use it report `input "x" failed`, and everything else builds.

## Appearance

The model may carry `appearance`: its own look, saved with it, so a host
stores it as is. Role and solid looks (`color`, `opacity`, `emissive`,
`edges`), `background` (CSS colour or gradient), `xray`, `edges`,
`edgeColor`, `grid`. It is laid over the host's `appearance` input (per key,
and per look field for each role and solid). Precedence: solid look > role look > the host's
`colors` > a stable colour from the role's name; `xray`/`edges` override the
element's inputs. Changing it does not rebuild. The camera is not part of
the model: `forma_view` frames it for the agent's session.

## Measuring

`forma_measure` (and `Forma.measure`) measures the union of `of` minus the
union of `minus`, each selected by ids (any built feature) and/or roles (the
solids left at the end): exact volume (and litres from the model's units),
area, bounds and centre of mass. The speakerlab case, air less the parts in
it, is `{ of: { roles: ['air'] }, minus: { roles: ['part'] } }`.

## Tools

| Tool | Does | Phase |
|---|---|---|
| `forma_get` | the tree and the last rebuild | 1 |
| `forma_add_features`, `forma_update_feature`, `forma_remove_features` | edit it; answer the rebuild: per feature ok or its error, the solids with volumes | 1 |
| `forma_measure` | volume, area, bounds, centre of mass of any selection, minus another | 1 |
| `forma_set_appearance` | the model's look, saved with it (role and solid colours, opacity, glow, edges, background, x-ray, grid); no rebuild | 1 |
| `forma_view` | frame the model from a preset view or azimuth/elevation (element only; not saved) | 1 |
| `forma_section` | a cut through the model on a plane, as outlines | 2 |
| `forma_render` | an image of the model from a view (iso, front, side, top), optionally sectioned: how an agent sees its work | 2 |
| `forma_export` | STEP (CNC, CAD tools) or STL (3D printing) | 2 |

## The element

`<phi-forma>` is a Flux component (`@microphi/flux`). Inputs: `model` (object
or JSON attribute), `forma` (share an engine, or read the one it made),
`transparent`, `edges`, `controls`, `colors` (role → colour), `appearance`
(host look under the model's), `tools`
(`auto` | `none`), `registry` (register the tools in the host's registry
instead of exposing them), `worker-src`, `wasm-src`. Outputs: `model-change`
(an edit; the host persists it), `rebuild` (the build summary),
`forma-error`.

## Phases

1. **Kernel and tree** (done): the worker, the feature tree (primitives,
   profiles, extrude, revolve, loft, booleans, shell, fillet/chamfer,
   transform), per-feature errors, measuring, the element drawing the model
   (orbit, edges, role tints, x-ray), the edit and measure tools.
2. **Seeing and making:** `forma_section`, `forma_render` (an offscreen
   render so an agent sees what it built), STEP/STL export.
3. **Escape hatch and paths:** the `script` feature (replicad code run only
   in the worker, with no DOM or network, and flagged when a model is
   shared), sweeps along paths and helices, faces picked by more than the
   bounding-box sides (by normal, by feature), mounting on faces.
4. **Offline and scale:** a service worker caching the kernel, a
   multi-threaded OpenCascade build where cross-origin isolation allows it.

# @microphi/forma: notes for coding agents

Full docs: [README.md](README.md); design and phases: [docs/design.md](docs/design.md).

## Layout

- `src/model.ts`: the feature tree and result types. The model is the source of truth; keep it JSON.
- `src/schema.ts`: JSON Schemas per op (the tools' inputSchema) and `validateModel`.
- `src/kernel/build.ts`: `Kernel`, the builder on replicad. Pure: needs only `setOC`; runs in the worker and in the tests.
- `src/worker.ts`, `src/kernel/client.ts`: the worker and the page's side of it (`WorkerKernel`).
- `src/forma.ts`: `Forma`, the engine: model, edits, validation, rebuild queue, listeners.
- `src/tools.ts`: the `forma_*` agent tools over an engine.
- `src/view/viewer.ts`: the three.js view. `src/forma.component.ts`: `<phi-forma>` (Flux).
- `site/`: forma.microphi.io, a Flux page prerendered by `scripts/site.mjs` (happy-dom, Declarative Shadow DOM) and hydrated; `<phi-forma>` comes in through a slot from the versioned `forma.js`. `infra/`: its CDK stacks (S3 + CloudFront, CORS open, the WASM stored brotli-encoded).

## Rules

- Never use Python. Lengths are in the model's units; the frame is x right, y up, z towards the viewer.
- replicad quirks: its named plane `XZ` has normal −y, so forma's level `XZ` is drawn on `ZX` with u and v swapped; transforms (`translate`, `rotate`, `mirror`) delete the shape they are called on, so the builder clones every input; `shell(t, finder)` takes the finder function form only.
- OpenCascade throws bare WebAssembly exceptions: turn them into a message that says what to try (`message()` in build.ts).
- Cached shapes are shared between builds: never mutate one; clone before any operation.
- New ops: add the type in model.ts, the schema in schema.ts, the case in `make()`, and a test in `test/build.spec.ts` that checks a measured volume against an analytic one.
- Tests run against the real kernel (`test/kernel.ts` starts it once per file); no mocks of OpenCascade.
- Flux: `@Component` with `@Input`/`@Output`/`@ViewChild`; after mutating state from a listener, assign or call `markForCheck(this)`.

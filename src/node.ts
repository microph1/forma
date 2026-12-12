/**
 * @microphi/forma/node: the engine with the kernel in process, for Node (a
 * host's unit tests, scripts). Same Forma API as the element's, no browser,
 * no worker; the WASM is read from this package.
 */
import { readFile } from 'node:fs/promises';
import opencascade from 'replicad-opencascadejs';
import { setOC } from 'replicad';
import { Forma } from './forma';
import { Kernel } from './kernel/build';
import type { KernelLike } from './kernel/protocol';
import type { FormaModel } from './model';

let started: Promise<void> | undefined;

/** Starts OpenCascade once per process (~150 ms). */
function start(wasmPath?: string | URL): Promise<void> {
  started ??= (async () => {
    const wasmBinary = await readFile(wasmPath ?? new URL('./replicad_single.wasm', import.meta.url));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    setOC(await (opencascade as any)({ wasmBinary }));
  })();
  return started;
}

/** A kernel in this process, behind the same interface as the worker. */
export async function createLocalKernel(options: { wasmPath?: string | URL } = {}): Promise<KernelLike> {
  await start(options.wasmPath);
  const kernel = new Kernel();
  return {
    build: async (model) => kernel.build(model),
    measure: async (query) => kernel.measure(query),
  };
}

/** A Forma engine on an in-process kernel; with a model, built before it resolves. */
export async function createForma(options: { model?: FormaModel; wasmPath?: string | URL } = {}): Promise<Forma> {
  const forma = new Forma(await createLocalKernel(options));
  if (options.model) await forma.setModel(options.model);
  return forma;
}

export { Forma, FormaError, summarise } from './forma';
export type { BuildSummary, SolidSummary, ChangeSource, FormaListeners } from './forma';
export type { KernelLike } from './kernel/protocol';
export { formaTools } from './tools';
export type { ToolRegistryLike, ViewControl } from './tools';
export { validateModel, validateFeature, validateAppearance, featureSchema, profileSchema, planeSchema, appearanceSchema, lookSchema } from './schema';
export * from './model';

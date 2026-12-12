import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import opencascade from 'replicad-opencascadejs';
import { setOC } from 'replicad';
import { Kernel } from '../src/kernel/build';
import type { KernelLike } from '../src/kernel/protocol';

let ready: Promise<void> | undefined;

/** The real OpenCascade kernel, started once per test file. */
export async function kernel(): Promise<Kernel> {
  ready ??= (async () => {
    const require = createRequire(import.meta.url);
    const wasmBinary = readFileSync(require.resolve('replicad-opencascadejs/wasm'));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    setOC(await (opencascade as any)({ wasmBinary }));
  })();
  await ready;
  return new Kernel();
}

/** The engine's view of the kernel, in process: what the worker does in the browser. */
export async function inProcess(): Promise<KernelLike> {
  const k = await kernel();
  return {
    build: async (model) => k.build(model),
    measure: async (query) => k.measure(query),
  };
}

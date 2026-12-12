/**
 * The kernel's Web Worker: starts OpenCascade on first use and builds models
 * off the main thread. Meshes go back as transferable buffers.
 */
import opencascade from 'replicad-opencascadejs';
import { setOC } from 'replicad';
import { Kernel } from './kernel/build';
import type { KernelRequest, KernelResponse } from './kernel/protocol';
import type { BuildResult } from './model';

declare const self: {
  onmessage: ((event: MessageEvent<KernelRequest>) => void) | null;
  postMessage(message: KernelResponse, transfer: Transferable[]): void;
};

let kernel: Promise<Kernel> | undefined;

function start(wasmUrl?: string): Promise<Kernel> {
  kernel ??= (async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const oc = await (opencascade as any)(wasmUrl ? { locateFile: () => wasmUrl } : {});
    setOC(oc);
    return new Kernel();
  })();
  return kernel;
}

function transfers(result: BuildResult): Transferable[] {
  return result.meshes.flatMap((m) => [m.vertices.buffer, m.normals.buffer, m.triangles.buffer, m.edges.buffer]);
}

self.onmessage = async ({ data }: MessageEvent<KernelRequest>) => {
  const reply = (response: KernelResponse, transfer: Transferable[] = []) => self.postMessage(response, transfer);
  try {
    if (data.type === 'init') {
      await start(data.wasmUrl);
      reply({ id: data.id, ok: true, result: null });
    } else if (data.type === 'build') {
      const result = (await start()).build(data.model);
      reply({ id: data.id, ok: true, result }, transfers(result));
    } else {
      reply({ id: data.id, ok: true, result: (await start()).measure(data.query) });
    }
  } catch (error) {
    reply({ id: data.id, ok: false, error: error instanceof Error ? error.message : String(error) });
  }
};

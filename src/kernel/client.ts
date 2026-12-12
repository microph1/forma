import type { BuildResult, FormaModel, MeasureQuery, Measurement } from '../model';
import type { KernelLike, KernelRequest, KernelResponse } from './protocol';

export interface WorkerKernelOptions {
  /** The worker script (dist/forma.worker.js). */
  workerUrl: string | URL;
  /** The OpenCascade WASM; default: replicad_single.wasm next to the worker. */
  wasmUrl?: string | URL;
}

type Pending = { resolve: (value: unknown) => void; reject: (error: Error) => void };

/**
 * The kernel in a dedicated module Web Worker, started on the first request.
 * A worker on another origin (a CDN) is started through a same-origin blob
 * that imports it, since browsers only run same-origin worker scripts.
 */
export class WorkerKernel implements KernelLike {
  private worker?: Worker;
  private next = 1;
  private pending = new Map<number, Pending>();

  constructor(private readonly options: WorkerKernelOptions) {}

  build(model: FormaModel): Promise<BuildResult> {
    return this.request({ type: 'build', model }) as Promise<BuildResult>;
  }

  measure(query: MeasureQuery): Promise<Measurement> {
    return this.request({ type: 'measure', query }) as Promise<Measurement>;
  }

  terminate(): void {
    this.worker?.terminate();
    this.worker = undefined;
    for (const { reject } of this.pending.values()) reject(new Error('the forma kernel was stopped'));
    this.pending.clear();
  }

  private start(): Worker {
    const url = new URL(this.options.workerUrl, location.href);
    let worker: Worker;
    if (url.origin === location.origin) {
      worker = new Worker(url, { type: 'module', name: 'forma-kernel' });
    } else {
      const shim = URL.createObjectURL(new Blob([`import ${JSON.stringify(url.href)};`], { type: 'text/javascript' }));
      worker = new Worker(shim, { type: 'module', name: 'forma-kernel' });
    }
    worker.onmessage = ({ data }: MessageEvent<KernelResponse>) => {
      const pending = this.pending.get(data.id);
      if (!pending) return;
      this.pending.delete(data.id);
      if (data.ok) pending.resolve(data.result);
      else pending.reject(new Error(data.error));
    };
    worker.onerror = (event) => {
      const error = new Error(`the forma kernel worker failed to start (${event.message || url.href}): check that the worker and its WASM are served`);
      for (const { reject } of this.pending.values()) reject(error);
      this.pending.clear();
    };
    const wasmUrl = this.options.wasmUrl ? new URL(this.options.wasmUrl, location.href).href : undefined;
    this.post(worker, { type: 'init', ...(wasmUrl ? { wasmUrl } : {}) }).catch(() => undefined);
    return worker;
  }

  private request(message: DistributiveOmit<KernelRequest, 'id'>): Promise<unknown> {
    this.worker ??= this.start();
    return this.post(this.worker, message);
  }

  private post(worker: Worker, message: DistributiveOmit<KernelRequest, 'id'>): Promise<unknown> {
    const id = this.next++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      worker.postMessage({ ...message, id });
    });
  }
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

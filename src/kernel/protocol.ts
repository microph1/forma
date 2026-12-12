import type { BuildResult, FormaModel, MeasureQuery, Measurement } from '../model';

/** What the page asks the worker. */
export type KernelRequest =
  | { id: number; type: 'init'; wasmUrl?: string }
  | { id: number; type: 'build'; model: FormaModel }
  | { id: number; type: 'measure'; query: MeasureQuery };

/** What the worker answers, by request id. */
export type KernelResponse =
  | { id: number; ok: true; result: unknown }
  | { id: number; ok: false; error: string };

/** The kernel as the engine sees it: in a worker in the browser, in process in tests. */
export interface KernelLike {
  build(model: FormaModel): Promise<BuildResult>;
  measure(query: MeasureQuery): Promise<Measurement>;
  terminate?(): void;
}

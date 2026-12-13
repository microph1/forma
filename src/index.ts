/**
 * @microphi/forma: agent-first 3D CAD as a web component. Importing this
 * module defines `<phi-forma>`.
 */
import 'reflect-metadata';
import { App, bootstrap } from '@microphi/flux';
import { FormaComponent } from './forma.component';
import type { Forma, BuildSummary } from './forma';
import type { Appearance, FormaModel } from './model';

@App({ declarations: [FormaComponent] })
class FormaApp {}

bootstrap(FormaApp);

export * from './model';
export { validateModel, validateFeature, validateAppearance, featureSchema, profileSchema, planeSchema, appearanceSchema, lookSchema } from './schema';
export { Forma, FormaError, summarise } from './forma';
export type { BuildSummary, SolidSummary, ChangeSource, FormaListeners } from './forma';
export { WorkerKernel } from './kernel/client';
export type { WorkerKernelOptions } from './kernel/client';
export type { KernelLike } from './kernel/protocol';
export { formaTools } from './tools';
export { colourOf } from './view/viewer';
export { VERSION } from './version';
export type { ToolRegistryLike, ViewControl } from './tools';

/** `<phi-forma>` as the host page sees it. */
export interface PhiFormaElement extends HTMLElement {
  model?: FormaModel | string;
  forma?: Forma;
  transparent?: boolean | string;
  edges?: boolean | string;
  controls?: boolean | string;
  colors?: Record<string, string>;
  /** The host's look, under the model's own appearance. */
  appearance?: Appearance | string;
  tools?: 'auto' | 'none';
  registry?: import('./tools').ToolRegistryLike;
  workerSrc?: string;
  wasmSrc?: string;
  addEventListener<K extends keyof PhiFormaEventMap>(type: K, listener: (this: PhiFormaElement, ev: PhiFormaEventMap[K]) => unknown, options?: boolean | AddEventListenerOptions): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void;
}

export interface PhiFormaEventMap extends HTMLElementEventMap {
  'model-change': CustomEvent<FormaModel>;
  rebuild: CustomEvent<BuildSummary>;
  'forma-error': CustomEvent<{ message: string; issues: string[] }>;
}

declare global {
  interface HTMLElementTagNameMap {
    'phi-forma': PhiFormaElement;
  }
}

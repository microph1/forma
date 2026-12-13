/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  Component, EventEmitter, Input, Output, ViewChild, html, markForCheck,
  type OnChanges, type OnDestroy, type OnViewInit,
} from '@microphi/flux';
import { expose, ToolRegistry } from '@microphi/agent-tools';
import { Forma, FormaError, type BuildSummary } from './forma';
import { WorkerKernel } from './kernel/client';
import { overlayAppearance, type Appearance, type FormaModel, type ViewAngles, type ViewName } from './model';
import { validateAppearance } from './schema';
import { formaTools, type ToolRegistryLike } from './tools';
import { VIEWS, Viewer } from './view/viewer';
import { VERSION } from './version';


const flag = (value: unknown, otherwise: boolean): boolean =>
  value === undefined || value === null ? otherwise : value !== false && value !== 'false';

@Component({
  selector: 'phi-forma',
  template: html`
    <style>
      :host { display: block; position: relative; min-height: 240px; height: 100%; background: var(--forma-background, transparent); font: 12px/1.4 system-ui, sans-serif; color: var(--forma-text, #2b323b); }
      .stage { position: absolute; inset: 0; overflow: hidden; }
      .stage canvas { display: block; width: 100%; height: 100%; touch-action: none; }
      .bar { position: absolute; top: 8px; right: 8px; display: flex; gap: 4px; }
      .bar button { font: inherit; padding: 3px 8px; border: 1px solid rgb(0 0 0 / 0.15); border-radius: 4px; background: rgb(255 255 255 / 0.85); color: inherit; cursor: pointer; }
      .bar button.on { background: var(--forma-accent, #2b323b); border-color: transparent; color: #fff; }
      .status { position: absolute; left: 8px; bottom: 8px; padding: 2px 6px; border-radius: 4px; background: rgb(255 255 255 / 0.8); }
      .errors { position: absolute; left: 8px; top: 8px; max-width: 60%; margin: 0; padding: 6px 8px 6px 22px; border-radius: 4px; background: rgb(255 240 240 / 0.92); color: #8a1f1f; }
    </style>
    <div class="stage" #stage></div>
    <div class="bar" fx-if="controlsOn">
      <button title="Frame the model" (click)="fit()">fit</button>
      <button title="See through the solids" [class.on]="transparentOn" (click)="toggleTransparent()">x-ray</button>
      <button title="Show the edges" [class.on]="edgesOn" (click)="toggleEdges()">edges</button>
    </div>
    <ul class="errors" fx-if="errors.length > 0">
      <li fx-for="e of errors; track e.id"><b>{{ e.id }}</b>: {{ e.error }}</li>
    </ul>
    <div class="status" fx-if="status">{{ status }}</div>
  `,
})
export class FormaComponent implements OnViewInit, OnChanges<FormaComponent>, OnDestroy {
  /** The model to show (an object, or JSON in the attribute). Setting it does not fire `model-change`. */
  @Input() model?: FormaModel | string;
  /** The engine: give one to share it, or read the one the element made. */
  @Input() forma?: Forma;
  /** See-through solids. */
  @Input() transparent?: boolean | string;
  /** Draw edges; default true. */
  @Input() edges?: boolean | string;
  /** The fit / x-ray / edges buttons; default true. */
  @Input() controls?: boolean | string;
  /** Role → CSS colour. */
  @Input() colors?: Record<string, string>;
  /**
   * The host's look (an object, or JSON in the attribute), under the model's own
   * appearance: the model wins per key, and per role or feature per look field.
   * For theme-dependent looks that should not be saved with the model.
   */
  @Input() appearance?: Appearance | string;
  /** `auto` (default): expose the tools as window.agentTools unless the page already has it. `none`: don't. */
  @Input() tools?: 'auto' | 'none';
  /** Register the tools in this registry instead of exposing them. */
  @Input() registry?: ToolRegistryLike;
  /** The kernel worker; default dist/forma.worker.js next to this script. */
  @Input() workerSrc?: string;
  /** The OpenCascade WASM; default next to the worker. */
  @Input() wasmSrc?: string;

  /** The model changed through an edit (an agent tool or the engine); the host persists it. */
  @Output('model-change') modelChange = new EventEmitter<FormaModel>();
  /** A rebuild finished: per-feature outcome and the solids with their volumes. */
  @Output('rebuild') rebuilt = new EventEmitter<BuildSummary>();
  /** A model could not be shown, or the kernel failed. */
  @Output('forma-error') failed = new EventEmitter<{ message: string; issues: string[] }>();

  @ViewChild('stage') stage!: HTMLDivElement;

  status = '';
  errors: { id: string; error: string }[] = [];
  transparentOn = false;
  edgesOn = true;
  controlsOn = true;

  private viewer?: Viewer;
  private engine?: Forma;
  private owned = false;
  private teardown: (() => void)[] = [];
  private untools?: () => void;
  private builtFeatures = '';
  private hostLook: Appearance = {};

  fxOnChanges(changes: Partial<Record<keyof FormaComponent, unknown>>): void {
    this.controlsOn = flag(this.controls, true);
    if ('appearance' in changes) this.readHostLook();
    if (!this.viewer) return; // the first changes arrive before the view; fxOnViewInit applies them
    this.applyLook();
    const engineChanged = 'forma' in changes && this.forma !== this.engine;
    if (engineChanged) this.attach();
    else if ('model' in changes) this.show(this.model);
    if (engineChanged || 'tools' in changes || 'registry' in changes) this.publishTools();
  }

  fxOnViewInit(): void {
    this.viewer = new Viewer(this.stage);
    this.applyLook();
    this.attach();
    this.publishTools();
  }

  fxOnDestroy(): void {
    this.untools?.();
    this.untools = undefined;
    this.detach();
    this.viewer?.dispose();
    this.viewer = undefined;
  }

  fit(): void {
    this.viewer?.fit();
  }

  /** Points the camera (a preset or angles) and frames the model; nothing given: frames it from where it looks now. */
  view(request: { view?: ViewName; azimuth?: number; elevation?: number } = {}): ViewAngles {
    if (!this.viewer) throw new Error('<phi-forma> has no view yet: it is not connected to the page');
    const preset = request.view ? VIEWS[request.view] : undefined;
    const current = this.viewer.angles;
    const angles = preset ?? (request.azimuth !== undefined || request.elevation !== undefined
      ? { azimuth: request.azimuth ?? current.azimuth, elevation: request.elevation ?? current.elevation }
      : undefined);
    this.viewer.fit(angles);
    return this.viewer.angles;
  }

  /** The model's appearance over the host's defaults: what the view draws. */
  private applyLook(): void {
    const appearance = overlayAppearance(this.hostLook, this.engine?.model.appearance);
    this.transparentOn = appearance.xray ?? flag(this.transparent, false);
    this.edgesOn = appearance.edges ?? flag(this.edges, true);
    this.viewer?.set({ transparent: this.transparentOn, edges: this.edgesOn, colours: this.colors ?? {}, appearance });
  }

  /** The `appearance` input, parsed and checked: an invalid one is reported and drawn as none. */
  private readHostLook(): void {
    this.hostLook = {};
    if (this.appearance === undefined || this.appearance === null || this.appearance === '') return;
    try {
      const look = typeof this.appearance === 'string' ? JSON.parse(this.appearance) as Appearance : this.appearance;
      const issues = validateAppearance(look);
      if (issues.length) throw new FormaError('the appearance input is not valid', issues);
      this.hostLook = look;
    } catch (error) {
      this.fail(error);
    }
  }

  toggleTransparent(): void {
    this.transparentOn = !this.transparentOn;
    this.viewer?.set({ transparent: this.transparentOn });
  }

  toggleEdges(): void {
    this.edgesOn = !this.edgesOn;
    this.viewer?.set({ edges: this.edgesOn });
  }

  /** Binds the view to the engine given, or to a new one with its own worker. */
  private attach(): void {
    this.detach();
    let engine = this.forma;
    if (!engine) {
      const workerUrl = this.workerSrc ?? new URL('./forma.worker.js', import.meta.url).href;
      engine = new Forma(new WorkerKernel({ workerUrl, ...(this.wasmSrc ? { wasmUrl: this.wasmSrc } : {}) }));
      this.owned = true;
    }
    this.engine = engine;
    this.forma = engine; // the host reads the engine back from the element

    this.teardown.push(
      engine.on('change', (model, source) => {
        if (source === 'edit') this.modelChange.emit(model);
        this.applyLook();
        const features = JSON.stringify(model.features);
        if (features !== this.builtFeatures) this.status = 'building…';
        this.builtFeatures = features;
        markForCheck(this);
      }),
      engine.on('build', (result, summary) => {
        this.viewer?.show(result.meshes);
        this.errors = summary.errors;
        this.status = `${summary.solids.length} solid${summary.solids.length === 1 ? '' : 's'} · ${summary.ms} ms`;
        markForCheck(this);
        this.rebuilt.emit(summary);
      }),
      engine.on('error', (error) => this.fail(error)),
    );

    if (this.model !== undefined) this.show(this.model);
    else if (engine.result) this.viewer?.show(engine.result.meshes);
  }

  private detach(): void {
    for (const off of this.teardown) off();
    this.teardown = [];
    if (this.owned) this.engine?.dispose();
    this.owned = false;
    this.engine = undefined;
  }

  private show(model: FormaModel | string | undefined): void {
    if (!this.engine || model === undefined || model === '') return;
    try {
      const parsed = typeof model === 'string' ? JSON.parse(model) as FormaModel : model;
      this.engine.setModel(parsed).catch(() => undefined); // reported through the engine's error listener
    } catch (error) {
      this.fail(error);
    }
  }

  private fail(error: unknown): void {
    const message = error instanceof Error ? error.message : String(error);
    this.status = error instanceof FormaError ? 'invalid model' : 'kernel error';
    this.errors = [{ id: 'model', error: message.split('\n')[0]! }];
    markForCheck(this);
    this.failed.emit({ message, issues: error instanceof FormaError ? error.issues : [] });
  }

  private publishTools(): void {
    this.untools?.();
    this.untools = undefined;
    if (!this.engine) return;
    const tools = formaTools(this.engine, { view: { view: (request) => this.view(request) } });
    if (this.registry) {
      this.untools = this.registry.register(tools);
    } else if (this.tools !== 'none' && (globalThis as any).agentTools === undefined) {
      const registry = new ToolRegistry();
      registry.register(tools);
      this.untools = expose(registry, {
        app: { name: 'forma', version: VERSION, description: 'Agent-first 3D CAD: a feature tree built with OpenCascade. Edit it with the forma_* tools; the page shows the model.' },
      });
    }
  }
}

/**
 * The engine: holds the model, edits it, rebuilds it in the kernel and tells
 * listeners. `<phi-forma>` draws it and the agent tools drive it; a host can
 * use it directly too.
 */
import type { KernelLike } from './kernel/protocol';
import {
  LITRES_PER_CUBIC_UNIT, emptyModel, inputsOf,
  type BuildResult, type Feature, type FeatureResult, type FormaModel, type MeasureQuery, type Measurement,
  type Appearance, type Bounds, type Role, type Units,
} from './model';
import { validateModel } from './schema';

/** A model edit or a model the engine was handed broke a rule; nothing changed. */
export class FormaError extends Error {
  constructor(message: string, readonly issues: string[] = []) {
    super(issues.length ? `${message}:\n${issues.map((i) => `  - ${i}`).join('\n')}` : message);
    this.name = 'FormaError';
  }
}

/** A solid in the build summary: what an edit answers. */
export interface SolidSummary {
  id: string;
  name?: string;
  role: Role;
  hidden?: boolean;
  volume: number;
  litres: number;
  area: number;
  bounds: Bounds;
}

/** What a rebuild answers, without meshes: per-feature outcome and the solids left. */
export interface BuildSummary {
  /** Every feature built. */
  ok: boolean;
  units: Units;
  features: FeatureResult[];
  /** Only the failed features, for a quick read. */
  errors: { id: string; error: string }[];
  solids: SolidSummary[];
  ms: number;
}

export type ChangeSource = 'host' | 'edit';

export interface FormaListeners {
  /** The model changed; `source` is `host` for `setModel`, `edit` for the edit methods (and so the tools). */
  change: (model: FormaModel, source: ChangeSource) => void;
  /** A rebuild finished. */
  build: (result: BuildResult, summary: BuildSummary) => void;
  /** A rebuild failed as a whole (the kernel did not start, or crashed). */
  error: (error: Error) => void;
}

const clone = <T>(value: T): T => structuredClone(value);

/** What a build depends on: the appearance does not count. */
const geometryOf = (model: FormaModel): string => JSON.stringify([model.units ?? 'mm', model.features]);

const STOPPED ='the forma kernel was stopped';

/** A promise that never settles: what a disposed engine answers a measurement with. */
const never = <T>(): Promise<T> => new Promise<T>(() => undefined);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** `patch` merged into `base`, `depth` levels of objects deep; null removes a key, and an emptied object goes too. */
function merge(base: Record<string, unknown>, patch: Record<string, unknown>, depth: number): Record<string, unknown> {
  const out: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) {
      delete out[key];
    } else if (depth > 1 && isRecord(value) && isRecord(out[key])) {
      const inner = merge(out[key] as Record<string, unknown>, value, depth - 1);
      if (Object.keys(inner).length) out[key] = inner;
      else delete out[key];
    } else {
      out[key] = value;
    }
  }
  return out;
}

export function summarise(model: FormaModel, result: BuildResult): BuildSummary {
  const units = model.units ?? 'mm';
  return {
    ok: result.features.every((f) => f.ok),
    units,
    features: result.features,
    errors: result.features.filter((f) => !f.ok).map((f) => ({ id: f.id, error: f.error ?? 'failed' })),
    solids: result.solids.map((s) => ({ ...s, litres: s.volume * LITRES_PER_CUBIC_UNIT[units] })),
    ms: result.ms,
  };
}

export class Forma {
  private current: FormaModel = emptyModel();
  private last?: { result: BuildResult; summary: BuildSummary };
  private queued?: Promise<BuildSummary>;
  private running: Promise<unknown> = Promise.resolve();
  private listeners: { [K in keyof FormaListeners]: Set<FormaListeners[K]> } = { change: new Set(), build: new Set(), error: new Set() };
  private disposed = false;
  /** The geometry of the last successful build (geometryOf): the kernel holds its shapes. */
  private built?: string;

  constructor(readonly kernel: KernelLike) {}

  /** A copy of the model. */
  get model(): FormaModel {
    return clone(this.current);
  }

  /** The last rebuild, with meshes; undefined before the first. */
  get result(): BuildResult | undefined {
    return this.last?.result;
  }

  /** The last rebuild's summary; undefined before the first. */
  get summary(): BuildSummary | undefined {
    return this.last?.summary;
  }

  on<K extends keyof FormaListeners>(event: K, listener: FormaListeners[K]): () => void {
    this.listeners[event].add(listener);
    return () => this.listeners[event].delete(listener);
  }

  /** Replaces the model (from the host); throws a FormaError and keeps the old one if it is invalid. */
  setModel(model: FormaModel): Promise<BuildSummary> {
    this.commit(clone(model), 'host');
    return this.rebuild();
  }

  /** Inserts features after `after` (an id), or before `before`, or at the end. */
  addFeatures(features: Feature[], where: { after?: string; before?: string } = {}): Promise<BuildSummary> {
    const next = this.model;
    let index = next.features.length;
    if (where.after !== undefined || where.before !== undefined) {
      const anchor = (where.after ?? where.before)!;
      const at = next.features.findIndex((f) => f.id === anchor);
      if (at < 0) throw new FormaError(`no feature "${anchor}" to insert ${where.after !== undefined ? 'after' : 'before'}`);
      index = where.after !== undefined ? at + 1 : at;
    }
    next.features.splice(index, 0, ...clone(features));
    this.commit(next, 'edit');
    return this.rebuild();
  }

  /**
   * Merges `changes` into one feature; a property set to null is removed.
   * The id cannot change.
   */
  updateFeature(id: string, changes: Record<string, unknown>): Promise<BuildSummary> {
    const next = this.model;
    const index = next.features.findIndex((f) => f.id === id);
    if (index < 0) throw new FormaError(`no feature "${id}"; forma_get lists them`);
    if ('id' in changes && changes['id'] !== id) {
      throw new FormaError('a feature\'s id cannot change: remove it and add it again under the new id');
    }
    const merged: Record<string, unknown> = { ...next.features[index], ...clone(changes) };
    for (const [key, value] of Object.entries(merged)) if (value === null) delete merged[key];
    next.features[index] = merged as unknown as Feature;
    this.commit(next, 'edit');
    return this.rebuild();
  }

  /**
   * Removes features. Features that take a removed one as input are removed too
   * with `cascade`; without it the edit is refused, naming them.
   */
  removeFeatures(ids: string[], options: { cascade?: boolean } = {}): Promise<BuildSummary & { removed: string[] }> {
    const next = this.model;
    const missing = ids.filter((id) => !next.features.some((f) => f.id === id));
    if (missing.length) throw new FormaError(`no feature ${missing.map((id) => `"${id}"`).join(', ')}`);
    const removed = new Set(ids);
    for (const f of next.features) {
      if (!removed.has(f.id) && inputsOf(f).some((input) => removed.has(input))) {
        if (!options.cascade) {
          const users = next.features.filter((g) => !removed.has(g.id) && inputsOf(g).some((input) => removed.has(input))).map((g) => `"${g.id}"`);
          throw new FormaError(`${users.join(', ')} take${users.length === 1 ? 's' : ''} a removed feature as input: remove ${users.length === 1 ? 'it' : 'them'} too, or pass cascade: true`);
        }
        removed.add(f.id);
      }
    }
    next.features = next.features.filter((f) => !removed.has(f.id));
    const looks = next.appearance?.features;
    if (looks) {
      for (const id of removed) delete looks[id];
      if (!Object.keys(looks).length) delete next.appearance!.features;
    }
    this.commit(next, 'edit');
    return this.rebuild().then((summary) => ({ ...summary, removed: [...removed] }));
  }

  /**
   * Changes the model's look; no rebuild. `patch` is merged: role and feature
   * looks key by key, each look field by field; null removes what it names.
   * `replace` sets the whole appearance instead.
   */
  setAppearance(patch: Record<string, unknown> | null, options: { replace?: boolean } = {}): Appearance {
    const next = this.model;
    const merged = options.replace || patch === null ? clone(patch ?? {}) : merge((next.appearance ?? {}) as Record<string, unknown>, clone(patch), 3);
    if (Object.keys(merged).length) next.appearance = merged as Appearance;
    else delete next.appearance;
    this.commit(next, 'edit');
    return clone(next.appearance ?? {});
  }

  /** Volume, area, bounds and centre of mass of the union of `of` minus the union of `minus`, on the current model. */
  async measure(query: MeasureQuery = {}): Promise<Measurement> {
    // reuse the last build when the geometry has not changed since: a host
    // that measures on every build must not set off another one
    await this.running;
    if (this.queued || this.built !== geometryOf(this.current)) await this.rebuild();
    if (this.disposed) return never();
    try {
      return await this.kernel.measure(query);
    } catch (error) {
      if (this.disposed) return never();
      throw error;
    }
  }

  /**
   * Builds the current model. Calls made while a build runs share the one
   * build that follows it, so a burst of edits costs two builds, not one each.
   */
  rebuild(): Promise<BuildSummary> {
    if (this.disposed) return Promise.resolve(this.stopped());
    if (this.queued) return this.queued;
    const queued: Promise<BuildSummary> = this.running.then(async () => {
      if (this.queued === queued) this.queued = undefined;
      // disposed while queued: the kernel must not start again
      if (this.disposed) return this.stopped();
      const model = this.model;
      try {
        const result = await this.kernel.build(model);
        const summary = summarise(model, result);
        this.last = { result, summary };
        this.built = geometryOf(model);
        for (const listener of this.listeners.build) listener(result, summary);
        return summary;
      } catch (error) {
        if (this.disposed) return this.stopped();
        this.built = undefined;
        const failure = error instanceof Error ? error : new Error(String(error));
        for (const listener of this.listeners.error) listener(failure);
        throw failure;
      }
    });
    this.queued = queued;
    this.running = queued.catch(() => undefined);
    return queued;
  }

  /**
   * Stops the kernel. Nothing rejects afterwards: builds, pending or new,
   * resolve with a summary whose error says the kernel was stopped, and a
   * measurement never settles, so a torn-down host leaves no unhandled
   * rejections behind.
   */
  dispose(): void {
    this.disposed = true;
    for (const set of Object.values(this.listeners)) set.clear();
    this.kernel.terminate?.();
  }

  private stopped(): BuildSummary {
    return { ok: false, units: this.current.units ?? 'mm', features: [], errors: [{ id: 'kernel', error: STOPPED }], solids: [], ms: 0 };
  }

  private commit(model: FormaModel, source: ChangeSource): void {
    const issues = validateModel(model);
    if (issues.length) {
      throw new FormaError(source === 'host' ? 'the model is not valid' : 'the edit would make the model invalid; nothing changed', issues);
    }
    this.current = model;
    const copy = this.model;
    for (const listener of this.listeners.change) listener(copy, source);
  }
}

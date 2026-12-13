/**
 * Builds a model with OpenCascade (through replicad). Runs in the worker, and
 * in Node for the tests: it needs only `setOC` to have been called.
 *
 * Shapes are cached by a key made of the feature's geometry and its inputs'
 * keys, so an edit rebuilds only the features it touches and those after them
 * that depend on it.
 */
import * as r from 'replicad';
import type { AnyShape, Drawing, Shape3D, Sketch } from 'replicad';
import {
  DEFAULT_ROLE, LITRES_PER_CUBIC_UNIT, inputsOf, leavesOf,
  type Axis, type Bounds, type BuildResult, type Feature, type FeatureResult, type FormaModel,
  type MeasureQuery, type Measurement, type Plane, type Profile, type Role, type Selection,
  type Side, type SolidMesh, type SolidResult, type Vec3,
} from '../model';

const AXIS: Record<Axis, Vec3> = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };

/** A 2D outline in the plane's (u, v). */
function drawing(profile: Profile, swap: boolean): Drawing {
  const flip = (p: [number, number]): [number, number] => (swap ? [p[1], p[0]] : p);
  const at = flip(profile.at ?? [0, 0]);
  let d: Drawing;
  switch (profile.shape) {
    case 'rect': {
      const [w, h] = flip([profile.width, profile.height]);
      d = profile.radius ? r.drawRoundedRectangle(w, h, profile.radius) : r.drawRectangle(w, h);
      break;
    }
    case 'circle':
      d = r.drawCircle(profile.diameter / 2);
      break;
    case 'ellipse': {
      const [w, h] = flip([profile.width, profile.height]);
      d = r.drawEllipse(w / 2, h / 2);
      break;
    }
    case 'polygon': {
      const [first, ...rest] = profile.points.map(flip);
      const pen = r.draw(first);
      for (const p of rest) pen.lineTo(p);
      d = pen.close();
      break;
    }
  }
  return at[0] || at[1] ? d.translate(at) : d;
}

/**
 * replicad's named plane XZ has its normal along −y; forma's XZ is level with
 * +y up. ZX has the +y normal with u = z, v = x, so the outline is drawn with
 * u and v swapped.
 */
function sketch(profile: Profile, plane: Plane): Sketch {
  const offset = plane.offset ?? 0;
  if (plane.plane === 'XZ') {
    return drawing(profile, true).sketchOnPlane('ZX', offset) as Sketch;
  }
  return drawing(profile, false).sketchOnPlane(plane.plane, offset) as Sketch;
}

function boundsOf(shape: AnyShape): Bounds {
  const [min, max] = shape.boundingBox.bounds as [Vec3, Vec3];
  return { min: [...min] as Vec3, max: [...max] as Vec3 };
}

/** The flat faces lying in the given side of the shape's bounding box, as replicad (plane, coordinate). */
function sidePlane(side: Side, b: Bounds): ['XY' | 'YZ' | 'ZX', number] {
  switch (side) {
    case 'front': return ['XY', b.max[2]];
    case 'back': return ['XY', b.min[2]];
    case 'right': return ['YZ', b.max[0]];
    case 'left': return ['YZ', b.min[0]];
    case 'top': return ['ZX', b.max[1]];
    case 'bottom': return ['ZX', b.min[1]];
  }
}

function asSolid(shape: AnyShape, what: string): Shape3D {
  if (!(shape instanceof r._3DShape)) {
    throw new Error(`${what} did not produce a solid`);
  }
  return shape as Shape3D;
}

type Built = (id: string) => Shape3D;

function make(f: Feature, input: Built): Shape3D {
  switch (f.op) {
    case 'box': {
      const [x, y, z] = f.at ?? [0, 0, 0];
      const [sx, sy, sz] = f.size;
      return r.makeBox([x - sx / 2, y - sy / 2, z - sz / 2], [x + sx / 2, y + sy / 2, z + sz / 2]);
    }
    case 'cylinder': {
      const dir = AXIS[f.axis ?? 'z'];
      const at = f.at ?? [0, 0, 0];
      const base = at.map((c, i) => c - (dir[i]! * f.length) / 2) as Vec3;
      return r.makeCylinder(f.diameter / 2, f.length, base, dir);
    }
    case 'sphere': {
      const s = r.makeSphere(f.diameter / 2);
      return f.at ? s.translate(f.at) : s;
    }
    case 'extrude':
      if (f.distance === 0) throw new Error('distance is 0: nothing to extrude');
      return sketch(f.profile, f.plane).extrude(f.distance);
    case 'revolve':
      return sketch(f.profile, f.plane).revolve(AXIS[f.axis], { origin: [0, 0, 0], angle: f.degrees ?? 360 });
    case 'loft': {
      const [first, ...rest] = f.sections.map((s) => sketch(s.profile, s.plane));
      return first!.loftWith(rest, { ruled: f.ruled ?? false });
    }
    case 'union':
    case 'subtract':
    case 'intersect': {
      let shape = input(f.target);
      for (const id of f.tools) {
        const tool = input(id);
        const next = f.op === 'union' ? shape.fuse(tool) : f.op === 'subtract' ? shape.cut(tool) : shape.intersect(tool);
        shape.delete();
        tool.delete();
        shape = asSolid(next, f.op);
      }
      return shape;
    }
    case 'shell': {
      const target = input(f.target);
      const b = boundsOf(target);
      const open = f.open ?? [];
      if (open.length === 0) {
        if (f.thickness <= 0) {
          throw new Error('a closed shell hollows inwards only: give a positive thickness, or subtract the solid from a larger one');
        }
        // with no face removed, OpenCascade answers the inner offset alone
        const inner = target.clone().shell(f.thickness, (finder) => finder.inPlane('XY', b.max[2] + 1e6));
        const hollow = target.cut(inner);
        inner.delete();
        target.delete();
        return asSolid(hollow, 'shell');
      }
      for (const side of open) {
        const [plane, at] = sidePlane(side, b);
        if (new r.FaceFinder().inPlane(plane, at).find(target).length === 0) {
          throw new Error(`no flat face on the ${side} side of "${f.target}" to open`);
        }
      }
      const shelled = target.shell(f.thickness, (finder) => finder.either(open.map((side) => {
        const [plane, at] = sidePlane(side, b);
        return (g) => g.inPlane(plane, at);
      })));
      return shelled;
    }
    case 'fillet':
    case 'chamfer': {
      const target = input(f.target);
      const along = f.along;
      const filter = along ? (e: r.EdgeFinder) => e.inDirection(along.toUpperCase() as 'X' | 'Y' | 'Z') : undefined;
      return f.op === 'fillet' ? target.fillet(f.radius, filter) : target.chamfer(f.radius, filter);
    }
    case 'transform': {
      let shape = input(f.target);
      if (f.mirror) shape = shape.mirror(f.mirror === 'XZ' ? 'ZX' : f.mirror, [0, 0, 0]);
      if (f.rotate) shape = shape.rotate(f.rotate.degrees, f.rotate.about ?? [0, 0, 0], AXIS[f.rotate.axis]);
      if (f.translate) shape = shape.translate(f.translate);
      return shape;
    }
  }
}

/** What makes a feature's shape: its geometry, not its name, role or visibility. */
function geometryOf(f: Feature): string {
  const { name: _name, role: _role, hidden: _hidden, id: _id, ...geometry } = f;
  return JSON.stringify(geometry);
}

function message(error: unknown, f: Feature): string {
  // OpenCascade throws a bare WebAssembly exception (or a pointer) with no text,
  // or hands replicad an empty shape it then reports in its own terms
  if (error instanceof Error && !/has not type, it is null/.test(error.message)) return error.message;
  const hint = f.op === 'fillet' || f.op === 'chamfer' ? ': try a smaller radius, or only the edges `along` one axis'
    : f.op === 'shell' ? ': try a thinner wall'
      : '';
  return `OpenCascade could not ${f.op} this geometry${hint}`;
}

export interface MeshOptions {
  /** Chordal deviation as a fraction of the model's size; default 0.001. */
  tolerance?: number;
  /** Radians; default 0.2. */
  angularTolerance?: number;
}

/**
 * Builds models and keeps the last build's shapes, so measuring any feature
 * (consumed ones included) needs no rebuild. One per worker.
 */
export class Kernel {
  /** geometry key → shape, from the last build */
  private cache = new Map<string, Shape3D>();
  /** feature id → its key, in the last build */
  private keys = new Map<string, string>();
  private roles = new Map<string, Role>();
  private leaves: string[] = [];
  private units: FormaModel['units'] = 'mm';

  build(model: FormaModel, options: MeshOptions = {}): BuildResult {
    const t0 = performance.now();
    const next = new Map<string, Shape3D>();
    const keys = new Map<string, string>();
    const roles = new Map<string, Role>();
    const failed = new Map<string, string>();
    const features: FeatureResult[] = [];

    for (const f of model.features) {
      const inputs = inputsOf(f);
      const broken = inputs.find((id) => failed.has(id) || !keys.has(id));
      if (broken !== undefined) {
        const error = failed.has(broken) ? `input "${broken}" failed` : `input "${broken}" is not an earlier feature`;
        failed.set(f.id, error);
        features.push({ id: f.id, op: f.op, ok: false, error });
        continue;
      }
      const key = `${f.op}:${geometryOf(f)}<${inputs.map((id) => keys.get(id)).join(',')}>`;
      roles.set(f.id, f.role ?? (inputs.length ? roles.get(inputs[0]!)! : DEFAULT_ROLE));
      try {
        let shape = next.get(key) ?? this.cache.get(key);
        if (!shape) {
          shape = asSolid(make(f, (id) => next.get(keys.get(id)!)!.clone()), f.op);
          if (!(measure(shape).volume > 0)) {
            shape.delete();
            throw new Error('the result is empty (no volume)');
          }
        }
        next.set(key, shape);
        keys.set(f.id, key);
        features.push({ id: f.id, op: f.op, ok: true });
      } catch (error) {
        const error_ = message(error, f);
        failed.set(f.id, error_);
        features.push({ id: f.id, op: f.op, ok: false, error: error_ });
      }
    }

    for (const [key, shape] of this.cache) {
      if (!next.has(key)) shape.delete();
    }
    this.cache = next;
    this.keys = keys;
    this.roles = roles;
    this.units = model.units ?? 'mm';
    this.leaves = leavesOf(model).filter((id) => keys.has(id));

    const byId = new Map(model.features.map((f) => [f.id, f]));
    const solids: SolidResult[] = [];
    const meshes: SolidMesh[] = [];
    let size = 0;
    for (const id of this.leaves) {
      const b = boundsOf(this.shape(id));
      size = Math.max(size, Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]));
    }
    const tolerance = Math.max(size * (options.tolerance ?? 0.001), 1e-4);
    for (const id of this.leaves) {
      const f = byId.get(id)!;
      const shape = this.shape(id);
      const m = measure(shape);
      const role = roles.get(id)!;
      const hidden = f.hidden || undefined;
      solids.push({ id, ...(f.name ? { name: f.name } : {}), role, ...(hidden ? { hidden } : {}), volume: m.volume, area: m.area, bounds: boundsOf(shape) });
      const mesh = shape.mesh({ tolerance, angularTolerance: options.angularTolerance ?? 0.2 });
      const edges = shape.meshEdges({ tolerance, angularTolerance: options.angularTolerance ?? 0.2 });
      meshes.push({
        id,
        role,
        ...(hidden ? { hidden } : {}),
        vertices: new Float32Array(mesh.vertices),
        normals: new Float32Array(mesh.normals),
        triangles: new Uint32Array(mesh.triangles),
        edges: new Float32Array(edges.lines),
      });
    }

    return { features, solids, meshes, ms: Math.round(performance.now() - t0) };
  }

  /** Measures the union of `of` minus the union of `minus`, on the last build. */
  measure(query: MeasureQuery = {}): Measurement {
    const of = this.select(query.of, 'of') ;
    const minus = query.minus ? this.select(query.minus, 'minus') : [];
    const units = this.units ?? 'mm';
    const empty: Measurement = { of, minus, units, volume: 0, litres: 0, area: 0 };
    if (of.length === 0) return empty;

    let shape = this.shape(of[0]!).clone();
    for (const id of of.slice(1)) shape = replace(shape, shape.fuse(this.shape(id)));
    for (const id of minus) shape = replace(shape, shape.cut(this.shape(id)));
    try {
      const m = measure(shape);
      if (!(m.volume > 1e-9)) return empty;
      return { of, minus, units, volume: m.volume, litres: m.volume * LITRES_PER_CUBIC_UNIT[units], area: m.area, bounds: boundsOf(shape), centreOfMass: m.centre };
    } finally {
      shape.delete();
    }
  }

  private shape(id: string): Shape3D {
    return this.cache.get(this.keys.get(id)!)!;
  }

  private select(selection: Selection | undefined, what: string): string[] {
    if (!selection || (!selection.ids && !selection.roles)) {
      return [...this.leaves];
    }
    const ids = new Set<string>();
    for (const id of selection.ids ?? []) {
      if (!this.keys.has(id)) {
        throw new Error(`${what}: "${id}" is not a built feature${this.roles.has(id) ? '' : ' of the model'}`);
      }
      ids.add(id);
    }
    for (const role of selection.roles ?? []) {
      for (const id of this.leaves) if (this.roles.get(id) === role) ids.add(id);
    }
    return [...ids];
  }
}

function replace(old: Shape3D, next: AnyShape): Shape3D {
  old.delete();
  return next as Shape3D;
}

function measure(shape: Shape3D): { volume: number; area: number; centre: Vec3 } {
  const v = r.measureShapeVolumeProperties(shape);
  const s = r.measureShapeSurfaceProperties(shape);
  const out = { volume: v.volume, area: s.area, centre: [...v.centerOfMass] as Vec3 };
  v.delete();
  s.delete();
  return out;
}

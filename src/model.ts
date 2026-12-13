/**
 * The model: a feature tree, typed, validated and diffable. It is what a host
 * stores and what agents edit; the worker builds it with OpenCascade.
 *
 * One right-handed frame for every feature: x right, y up, z towards the
 * viewer (the front). Lengths are in the model's `units`.
 */

export type Vec3 = [number, number, number];
export type Vec2 = [number, number];
export type Axis = 'x' | 'y' | 'z';
export type Units = 'mm' | 'cm' | 'm' | 'in';

/**
 * A plane through the origin, or offset along its normal.
 * XY faces the front (normal +z), XZ is level (normal +y), YZ faces the side (normal +x).
 */
export interface Plane {
  plane: 'XY' | 'XZ' | 'YZ';
  offset?: number;
}

/**
 * A closed 2D outline on a plane, in the plane's own axes (u, v):
 * XY → (x, y), XZ → (x, z), YZ → (y, z). Centred at `at` (default the origin).
 */
export type Profile = { at?: Vec2 } & (
  | { shape: 'rect'; width: number; height: number; radius?: number }
  | { shape: 'circle'; diameter: number }
  | { shape: 'ellipse'; width: number; height: number }
  | { shape: 'polygon'; points: Vec2[] }
);

/** One side of a shape's bounding box: front +z, back −z, right +x, left −x, top +y, bottom −y. */
export type Side = 'front' | 'back' | 'left' | 'right' | 'top' | 'bottom';

/**
 * A role says what a solid left at the end of the tree is. Its meaning
 * belongs to the host (e.g. `wall`, `air`, `part`); forma only groups,
 * tints and measures by it.
 */
export type Role = string;
export const DEFAULT_ROLE: Role = 'solid';

interface FeatureBase {
  /** Unique in the model; later features refer to it. */
  id: string;
  name?: string;
  /** What the solid is if it is left at the end of the tree; default: its target's role, else `solid`. */
  role?: Role;
  /** Built and measured, not drawn. */
  hidden?: boolean;
}

export interface BoxFeature extends FeatureBase { op: 'box'; size: Vec3; at?: Vec3 }
export interface CylinderFeature extends FeatureBase { op: 'cylinder'; diameter: number; length: number; axis?: Axis; at?: Vec3 }
export interface SphereFeature extends FeatureBase { op: 'sphere'; diameter: number; at?: Vec3 }
export interface ExtrudeFeature extends FeatureBase { op: 'extrude'; profile: Profile; plane: Plane; distance: number }
export interface RevolveFeature extends FeatureBase { op: 'revolve'; profile: Profile; plane: Plane; axis: Axis; degrees?: number }
export interface LoftFeature extends FeatureBase { op: 'loft'; sections: { profile: Profile; plane: Plane }[]; ruled?: boolean }
export interface BooleanFeature extends FeatureBase { op: 'union' | 'subtract' | 'intersect'; target: string; tools: string[] }
export interface ShellFeature extends FeatureBase { op: 'shell'; target: string; thickness: number; open?: Side[] }
export interface EdgeFeature extends FeatureBase { op: 'fillet' | 'chamfer'; target: string; radius: number; along?: Axis }
export interface TransformFeature extends FeatureBase {
  op: 'transform';
  target: string;
  /** Applied in this order: mirror, rotate, translate. */
  mirror?: Plane['plane'];
  rotate?: { axis: Axis; degrees: number; about?: Vec3 };
  translate?: Vec3;
}

/**
 * Primitives are centred at `at` (default the origin); a cylinder lies along
 * `axis` (default z). A feature used as input by a later one is consumed:
 * it is not drawn, but stays measurable by id.
 */
export type Feature =
  | BoxFeature
  | CylinderFeature
  | SphereFeature
  | ExtrudeFeature
  | RevolveFeature
  | LoftFeature
  | BooleanFeature
  | ShellFeature
  | EdgeFeature
  | TransformFeature;

export type Op = Feature['op'];

export const OPS: readonly Op[] = [
  'box', 'cylinder', 'sphere', 'extrude', 'revolve', 'loft',
  'union', 'subtract', 'intersect', 'shell', 'fillet', 'chamfer', 'transform',
];

/** How a solid is drawn. Colours are CSS colours (`#ff2bd6`, `rgb(…)`, `hotpink`). */
export interface Look {
  color?: string;
  /** 0 (invisible) to 1 (opaque); default 1, or the x-ray opacity. */
  opacity?: number;
  /** A colour the surface gives off whatever the light: neon, LEDs. */
  emissive?: string;
  /** Edge colour for this solid. */
  edges?: string;
}

/**
 * The model's own look, kept with it. It overrides the host's defaults (the
 * element's `colors`, `transparent`, `edges`); a feature's look overrides its role's.
 */
export interface Appearance {
  /** Role → look. */
  roles?: Record<Role, Look>;
  /** Solid (feature id) → look. */
  features?: Record<string, Look>;
  /** Behind the model: a CSS colour or gradient (`linear-gradient(#1a0b2e, #ff2bd6)`). */
  background?: string;
  /** See-through solids. */
  xray?: boolean;
  /** Draw edges. */
  edges?: boolean;
  /** Default edge colour. */
  edgeColor?: string;
  /** Draw the ground grid; default true. */
  grid?: boolean;
}

/**
 * `over` laid on `under`: each key of `over` wins, and per role or feature
 * the looks merge field by field. `<phi-forma>` draws the model's appearance
 * over the host's `appearance` this way.
 */
export function overlayAppearance(under: Appearance = {}, over: Appearance = {}): Appearance {
  const looks = (a?: Record<string, Look>, b?: Record<string, Look>): Record<string, Look> | undefined => {
    if (!a || !b) return b ?? a;
    const out: Record<string, Look> = { ...a };
    for (const [key, look] of Object.entries(b)) out[key] = { ...a[key], ...look };
    return out;
  };
  const out: Appearance = { ...under, ...over };
  const roles = looks(under.roles, over.roles);
  const features = looks(under.features, over.features);
  if (roles) out.roles = roles;
  if (features) out.features = features;
  return out;
}

export interface FormaModel {
  version: 1;
  /** Default `mm`. */
  units?: Units;
  features: Feature[];
  appearance?: Appearance;
}

export function emptyModel(units: Units = 'mm'): FormaModel {
  return { version: 1, units, features: [] };
}

/** The features a feature takes as input, by id. */
export function inputsOf(f: Feature): string[] {
  switch (f.op) {
    case 'union':
    case 'subtract':
    case 'intersect':
      return [f.target, ...f.tools];
    case 'shell':
    case 'fillet':
    case 'chamfer':
    case 'transform':
      return [f.target];
    default:
      return [];
  }
}

/** The ids of the features nothing later takes as input: the model's solids. */
export function leavesOf(model: FormaModel): string[] {
  const consumed = new Set(model.features.flatMap(inputsOf));
  return model.features.map((f) => f.id).filter((id) => !consumed.has(id));
}

/** Litres in one cubic unit. */
export const LITRES_PER_CUBIC_UNIT: Record<Units, number> = {
  mm: 1e-6,
  cm: 1e-3,
  m: 1e3,
  in: 0.016387064,
};

// ---------------------------------------------------------------------------
// What the kernel answers

export interface Bounds { min: Vec3; max: Vec3 }

/** A feature's outcome in the last rebuild. */
export interface FeatureResult {
  id: string;
  op: Op;
  ok: boolean;
  /** Why it failed: its own error, or which input failed. */
  error?: string;
}

/** A solid left at the end of the tree. */
export interface SolidResult {
  id: string;
  name?: string;
  role: Role;
  hidden?: boolean;
  /** In cubic units. */
  volume: number;
  /** In square units. */
  area: number;
  bounds: Bounds;
}

/** A solid's surface for the view: triangles, and its edges as line segments. */
export interface SolidMesh {
  id: string;
  role: Role;
  hidden?: boolean;
  vertices: Float32Array;
  normals: Float32Array;
  triangles: Uint32Array;
  edges: Float32Array;
}

export interface BuildResult {
  features: FeatureResult[];
  solids: SolidResult[];
  meshes: SolidMesh[];
  /** Kernel time, ms. */
  ms: number;
}

/** Selects solids, or any built feature (consumed ones included), by id and/or role. */
export interface Selection {
  ids?: string[];
  roles?: Role[];
}

/** What to measure: the union of `of`, minus the union of `minus`. */
export interface MeasureQuery {
  /** Default: every solid. */
  of?: Selection;
  minus?: Selection;
}

export interface Measurement {
  /** The features measured, after resolving roles. */
  of: string[];
  minus: string[];
  units: Units;
  /** In cubic units, exact (B-rep). */
  volume: number;
  litres: number;
  /** In square units. */
  area: number;
  /** Absent when the result is empty. */
  bounds?: Bounds;
  centreOfMass?: Vec3;
}

// ---------------------------------------------------------------------------
// The view (not part of the model)

export type ViewName = 'iso' | 'front' | 'back' | 'left' | 'right' | 'top' | 'bottom';

/** Where the camera looks from, in degrees: azimuth 0 is the front (+z), 90 the right (+x); elevation 90 looks straight down. */
export interface ViewAngles { azimuth: number; elevation: number }

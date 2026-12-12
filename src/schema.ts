/**
 * JSON Schemas for the model, shared by the agent tools (as their
 * inputSchema) and by `validateModel` (for models a host hands in).
 */
import { validate, type JsonSchema } from '@microphi/agent-tools';
import { inputsOf, OPS, type Feature, type FormaModel, type Op } from './model';

const length = (description: string): JsonSchema => ({ type: 'number', exclusiveMinimum: 0, description });
const number = (description: string): JsonSchema => ({ type: 'number', description });
const vec3 = (description: string): JsonSchema => ({ type: 'array', items: { type: 'number' }, minItems: 3, maxItems: 3, description });
const vec2 = (description: string): JsonSchema => ({ type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2, description });
const ref = (description: string): JsonSchema => ({ type: 'string', minLength: 1, description });
const axis: JsonSchema = { enum: ['x', 'y', 'z'] };

export const planeSchema: JsonSchema = {
  type: 'object',
  required: ['plane'],
  additionalProperties: false,
  description: 'XY faces the front (normal +z), XZ is level (normal +y), YZ faces the side (normal +x).',
  properties: {
    plane: { enum: ['XY', 'XZ', 'YZ'] },
    offset: number('Distance along the normal; default 0.'),
  },
};

const at2 = vec2('Centre in the plane\'s (u, v): XY → (x, y), XZ → (x, z), YZ → (y, z); default [0, 0].');

export const profileSchema: JsonSchema = {
  description: 'A closed outline on a plane, centred at `at`.',
  oneOf: [
    {
      type: 'object',
      required: ['shape', 'width', 'height'],
      additionalProperties: false,
      properties: {
        shape: { const: 'rect' },
        width: length('Along u.'),
        height: length('Along v.'),
        radius: { type: 'number', minimum: 0, description: 'Corner radius.' },
        at: at2,
      },
    },
    {
      type: 'object',
      required: ['shape', 'diameter'],
      additionalProperties: false,
      properties: { shape: { const: 'circle' }, diameter: length(''), at: at2 },
    },
    {
      type: 'object',
      required: ['shape', 'width', 'height'],
      additionalProperties: false,
      properties: { shape: { const: 'ellipse' }, width: length('Along u.'), height: length('Along v.'), at: at2 },
    },
    {
      type: 'object',
      required: ['shape', 'points'],
      additionalProperties: false,
      properties: {
        shape: { const: 'polygon' },
        points: { type: 'array', minItems: 3, items: vec2('(u, v)'), description: 'Vertices in order; closed automatically.' },
        at: at2,
      },
    },
  ],
};

const common: Record<string, JsonSchema> = {
  id: { type: 'string', minLength: 1, maxLength: 64, pattern: '^[A-Za-z0-9_.-]+$', description: 'Unique; later features refer to it.' },
  name: { type: 'string' },
  role: { type: 'string', minLength: 1, description: 'What the solid is if left at the end (host-defined, e.g. wall, air, part). Default: its target\'s role, else "solid".' },
  hidden: { type: 'boolean', description: 'Built and measured, not drawn.' },
};

const variant = (op: Op | Op[], required: string[], properties: Record<string, JsonSchema>, description: string): JsonSchema => ({
  type: 'object',
  description,
  required: ['id', 'op', ...required],
  additionalProperties: false,
  properties: {
    ...common,
    op: Array.isArray(op) ? { enum: op } : { const: op },
    ...properties,
  },
});

const at3 = vec3('Centre; default [0, 0, 0].');

export const FEATURE_SCHEMAS: Record<string, JsonSchema> = {
  box: variant('box', ['size'], { size: { ...vec3('[x, y, z] lengths.'), items: { type: 'number', exclusiveMinimum: 0 } }, at: at3 }, 'A box centred at `at`.'),
  cylinder: variant('cylinder', ['diameter', 'length'], {
    diameter: length(''),
    length: length('Along the axis.'),
    axis: { ...axis, description: 'Default z.' },
    at: at3,
  }, 'A cylinder along `axis`, centred at `at`.'),
  sphere: variant('sphere', ['diameter'], { diameter: length(''), at: at3 }, 'A sphere centred at `at`.'),
  extrude: variant('extrude', ['profile', 'plane', 'distance'], {
    profile: profileSchema,
    plane: planeSchema,
    distance: number('Along the plane normal; negative goes the other way.'),
  }, 'A profile on a plane pushed along the plane\'s normal.'),
  revolve: variant('revolve', ['profile', 'plane', 'axis'], {
    profile: profileSchema,
    plane: planeSchema,
    axis: { ...axis, description: 'The world axis through the origin to revolve about; it must lie in the profile\'s plane and not cross the profile.' },
    degrees: { type: 'number', exclusiveMinimum: 0, maximum: 360, description: 'Default 360.' },
  }, 'A profile revolved about a world axis.'),
  loft: variant('loft', ['sections'], {
    sections: {
      type: 'array',
      minItems: 2,
      items: { type: 'object', required: ['profile', 'plane'], additionalProperties: false, properties: { profile: profileSchema, plane: planeSchema } },
      description: 'Two or more profiles, in order along the loft.',
    },
    ruled: { type: 'boolean', description: 'Straight faces between sections; default smooth.' },
  }, 'A solid through two or more sections.'),
  boolean: variant(['union', 'subtract', 'intersect'], ['target', 'tools'], {
    target: ref('The feature cut from / joined with.'),
    tools: { type: 'array', minItems: 1, items: ref(''), description: 'Features joined to, cut from or intersected with the target.' },
  }, 'union, subtract or intersect: the target with the tools. Inputs are consumed.'),
  shell: variant('shell', ['target', 'thickness'], {
    target: ref(''),
    thickness: { type: 'number', description: 'Wall thickness; positive hollows inwards (the outside stays), negative grows outwards.' },
    open: { type: 'array', items: { enum: ['front', 'back', 'left', 'right', 'top', 'bottom'] }, description: 'Faces removed: those flush with these sides of the target\'s bounding box. Empty or absent: a closed hollow.' },
  }, 'Hollows the target into walls.'),
  edges: variant(['fillet', 'chamfer'], ['target', 'radius'], {
    target: ref(''),
    radius: length(''),
    along: { ...axis, description: 'Only the edges parallel to this axis; default every edge.' },
  }, 'Rounds (fillet) or bevels (chamfer) the target\'s edges.'),
  transform: variant('transform', ['target'], {
    target: ref(''),
    mirror: { enum: ['XY', 'XZ', 'YZ'], description: 'Mirror through this plane at the origin.' },
    rotate: {
      type: 'object',
      required: ['axis', 'degrees'],
      additionalProperties: false,
      properties: { axis, degrees: { type: 'number' }, about: vec3('A point on the axis; default the origin.') },
    },
    translate: vec3(''),
  }, 'Moves the target: mirror, then rotate, then translate.'),
};

const OP_SCHEMA: Record<Op, JsonSchema> = {
  box: FEATURE_SCHEMAS.box!,
  cylinder: FEATURE_SCHEMAS.cylinder!,
  sphere: FEATURE_SCHEMAS.sphere!,
  extrude: FEATURE_SCHEMAS.extrude!,
  revolve: FEATURE_SCHEMAS.revolve!,
  loft: FEATURE_SCHEMAS.loft!,
  union: FEATURE_SCHEMAS.boolean!,
  subtract: FEATURE_SCHEMAS.boolean!,
  intersect: FEATURE_SCHEMAS.boolean!,
  shell: FEATURE_SCHEMAS.shell!,
  fillet: FEATURE_SCHEMAS.edges!,
  chamfer: FEATURE_SCHEMAS.edges!,
  transform: FEATURE_SCHEMAS.transform!,
};

/** One feature, any op: what tools take. */
export const featureSchema: JsonSchema = {
  description: 'One feature. Every op takes id, and optionally name, role, hidden.',
  oneOf: Object.values(FEATURE_SCHEMAS),
};

/**
 * Every way one feature breaks its op's schema, as `path: problem`. Picks the
 * schema by `op` first, so an agent reads the problem rather than one line per op.
 */
export function validateFeature(feature: unknown, path = 'feature'): string[] {
  if (typeof feature !== 'object' || feature === null || Array.isArray(feature)) {
    return [`${path}: expected an object`];
  }
  const op = (feature as { op?: unknown }).op;
  if (typeof op !== 'string' || !(OPS as readonly string[]).includes(op)) {
    return [`${path}.op: expected one of ${OPS.map((o) => JSON.stringify(o)).join(', ')}`];
  }
  const problems = validate(OP_SCHEMA[op as Op], feature, path);
  const f = feature as Feature;
  if (f.op === 'loft') {
    f.sections?.forEach((s, i) => {
      if (s?.profile?.shape === 'polygon' && i > 0 && f.sections[0]?.profile.shape === 'polygon'
        && s.profile.points.length !== (f.sections[0].profile as { points: unknown[] }).points.length) {
        problems.push(`${path}.sections[${i}].profile.points: lofting polygons need the same number of points in every section`);
      }
    });
  }
  return problems;
}

const colour = (description: string): JsonSchema => ({ type: 'string', minLength: 1, maxLength: 64, description });

export const lookSchema: JsonSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    color: colour('CSS colour of the surface.'),
    opacity: { type: 'number', minimum: 0, maximum: 1, description: '0 invisible … 1 opaque.' },
    emissive: colour('CSS colour the surface glows with regardless of light (neon, LEDs).'),
    edges: colour('CSS colour of its edges.'),
  },
};

const looks = (description: string): JsonSchema => ({ type: 'object', description, additionalProperties: lookSchema });

export const appearanceSchema: JsonSchema = {
  type: 'object',
  additionalProperties: false,
  description: 'The model\'s look, saved with it; overrides the host\'s defaults. A feature\'s look overrides its role\'s.',
  properties: {
    roles: looks('Role → look.'),
    features: looks('Solid (feature id) → look.'),
    background: { type: 'string', maxLength: 512, description: 'CSS colour or gradient behind the model, e.g. "linear-gradient(#1a0b2e, #ff2bd6)".' },
    xray: { type: 'boolean', description: 'See-through solids.' },
    edges: { type: 'boolean', description: 'Draw edges.' },
    edgeColor: colour('Default CSS colour of edges.'),
    grid: { type: 'boolean', description: 'Draw the ground grid; default true.' },
  },
};

/** Every problem with an appearance, as `path: problem`. */
export function validateAppearance(appearance: unknown, path = 'appearance'): string[] {
  return validate(appearanceSchema, appearance, path);
}

/**
 * Every problem with a model, as `path: problem`: shape per op, unique ids,
 * and inputs that name an earlier feature. None: it is valid.
 */
export function validateModel(model: unknown): string[] {
  if (typeof model !== 'object' || model === null) {
    return ['model: expected an object'];
  }
  const m = model as Partial<FormaModel>;
  const problems: string[] = [];
  if (m.version !== 1) problems.push('model.version: expected 1');
  if (m.units !== undefined && !['mm', 'cm', 'm', 'in'].includes(m.units)) problems.push('model.units: expected one of "mm", "cm", "m", "in"');
  if (m.appearance !== undefined) problems.push(...validateAppearance(m.appearance, 'model.appearance'));
  if (!Array.isArray(m.features)) {
    problems.push('model.features: expected an array');
    return problems;
  }
  const seen = new Set<string>();
  m.features.forEach((feature, i) => {
    const path = `model.features[${i}]`;
    const own = validateFeature(feature, path);
    problems.push(...own);
    if (own.length) {
      if (typeof feature?.id === 'string') seen.add(feature.id);
      return;
    }
    if (seen.has(feature.id)) {
      problems.push(`${path}.id: "${feature.id}" is already used by an earlier feature`);
    }
    for (const input of inputsOf(feature)) {
      if (input === feature.id) {
        problems.push(`${path}: "${feature.id}" takes itself as input`);
      } else if (!seen.has(input)) {
        problems.push(`${path}: input "${input}" is not an earlier feature${m.features!.some((f) => f?.id === input) ? ' (it comes later: inputs must come first)' : ''}`);
      }
    }
    seen.add(feature.id);
  });
  return problems;
}

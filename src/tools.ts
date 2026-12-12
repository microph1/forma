/**
 * The agent tools: how an agent reads, edits and measures the model through
 * `window.agentTools`.
 */
import { defineTool, NO_INPUT, type JsonSchema, type Tool } from '@microphi/agent-tools';
import type { Forma } from './forma';
import type { Feature, MeasureQuery, ViewAngles, ViewName } from './model';
import { appearanceSchema, featureSchema } from './schema';

const FRAME = 'Frame: x right, y up, z towards the viewer (front); lengths in the model\'s units (forma_get shows them).';

const selection: JsonSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    ids: { type: 'array', items: { type: 'string' }, description: 'Any built feature, consumed ones included.' },
    roles: { type: 'array', items: { type: 'string' }, description: 'Every solid left at the end with one of these roles.' },
  },
};

/** The camera, for forma_view: what the element offers. */
export interface ViewControl {
  view(request: { view?: ViewName; azimuth?: number; elevation?: number }): ViewAngles;
}

/** The forma tools over one engine, ready for `ToolRegistry.register`; forma_view only with a view to drive. */
export function formaTools(forma: Forma, options: { view?: ViewControl } = {}): Tool[] {
  const get = defineTool({
    name: 'forma_get',
    description: [
      'Returns the 3D model: its feature tree (version, units, features in build order) and the last rebuild:',
      'per-feature ok or error, and the solids left at the end (id, role, volume, litres, area, bounds).',
      'A feature used as input by a later one is consumed: it is not a solid of its own. Read this before editing.',
      FRAME,
    ].join(' '),
    inputSchema: NO_INPUT,
    annotations: { readOnlyHint: true, title: 'Read the model' },
    execute: async () => ({ model: forma.model, build: forma.summary ?? (await forma.rebuild()) }),
  });

  const add = defineTool<{ features: Feature[]; after?: string; before?: string }>({
    name: 'forma_add_features',
    description: [
      'Adds features to the tree, at the end or after/before a feature, and answers the rebuild: per-feature ok or error, and the solids with their volumes.',
      'Primitives (box, cylinder, sphere) are centred at `at`. Profiles (rect with optional corner radius, circle, ellipse, polygon) sit on a plane',
      '(XY, XZ, YZ with an offset) and are extruded, revolved about a world axis, or lofted through sections.',
      'union/subtract/intersect, shell (walls; open sides by name), fillet/chamfer and transform take earlier features by id and consume them.',
      '`role` tags a solid with a host-defined meaning (e.g. wall, air, part); forma tints and measures by it.',
      'A feature that fails reports its error and fails the features after it that use it; the rest still build.',
      FRAME,
    ].join(' '),
    inputSchema: {
      type: 'object',
      required: ['features'],
      additionalProperties: false,
      properties: {
        features: { type: 'array', minItems: 1, items: featureSchema },
        after: { type: 'string', description: 'Insert after this feature id.' },
        before: { type: 'string', description: 'Insert before this feature id.' },
      },
    },
    annotations: { title: 'Add features' },
    execute: ({ features, after, before }) => forma.addFeatures(features, { ...(after !== undefined ? { after } : {}), ...(before !== undefined ? { before } : {}) }),
  });

  const update = defineTool<{ id: string; set: Record<string, unknown> }>({
    name: 'forma_update_feature',
    description: [
      'Changes one feature: `set` is merged into it (nested values such as profile or plane are replaced whole); a property set to null is removed.',
      'The id cannot change. Answers the rebuild like forma_add_features. Features after it that use it rebuild too.',
    ].join(' '),
    inputSchema: {
      type: 'object',
      required: ['id', 'set'],
      additionalProperties: false,
      properties: {
        id: { type: 'string' },
        set: { type: 'object', description: 'Properties of the feature to change, e.g. { "size": [10, 20, 30] } or { "radius": 2, "role": "part" }.' },
      },
    },
    annotations: { idempotentHint: true, title: 'Change a feature' },
    execute: ({ id, set }) => forma.updateFeature(id, set),
  });

  const remove = defineTool<{ ids: string[]; cascade?: boolean }>({
    name: 'forma_remove_features',
    description: 'Removes features. If later features use one as input the edit is refused, naming them, unless cascade is true, which removes them too. Answers the rebuild and the ids removed.',
    inputSchema: {
      type: 'object',
      required: ['ids'],
      additionalProperties: false,
      properties: {
        ids: { type: 'array', minItems: 1, items: { type: 'string' } },
        cascade: { type: 'boolean', description: 'Also remove the features that use them. Default false.' },
      },
    },
    annotations: { destructiveHint: true, title: 'Remove features' },
    execute: ({ ids, cascade }) => forma.removeFeatures(ids, { cascade: cascade ?? false }),
  });

  const measure = defineTool<MeasureQuery>({
    name: 'forma_measure',
    description: [
      'Exact (B-rep) volume, litres, surface area, bounds and centre of mass of the union of `of` minus the union of `minus`.',
      'Select by feature ids (consumed features included) and/or roles of the solids left at the end; no `of` measures every solid.',
      'E.g. the air in a cabinet less the parts inside it: { "of": { "roles": ["air"] }, "minus": { "roles": ["part"] } }.',
    ].join(' '),
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: { of: selection, minus: selection },
    },
    annotations: { readOnlyHint: true, title: 'Measure' },
    execute: (query) => forma.measure(query),
  });

  const appearance = defineTool<{ set?: Record<string, unknown>; replace?: Record<string, unknown> }>({
    name: 'forma_set_appearance',
    description: [
      'Sets the model\'s look, saved with the model: colours, opacity and glow (emissive, for neon or LEDs) per role and per solid,',
      'edge colour, the background behind the model (a CSS colour or gradient), x-ray, edges and the ground grid.',
      'It overrides the host page\'s defaults; a solid\'s look overrides its role\'s. No rebuild.',
      '`set` is merged into the current appearance (role and solid looks key by key, field by field; null removes); `replace` sets it whole.',
      'Returns the appearance now in force. E.g. { "set": { "background": "linear-gradient(#12002b, #3b0a5e)", "roles": { "wall": { "color": "#1b1035", "edges": "#ff2bd6" } }, "features": { "tweeter": { "emissive": "#00f0ff" } } } }.',
    ].join(' '),
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        set: { ...appearanceSchema, description: 'Merged into the current appearance; null removes what it names.' },
        replace: { ...appearanceSchema, description: 'Replaces the whole appearance ({} clears it).' },
      },
    },
    annotations: { idempotentHint: true, title: 'Set the look' },
    execute: ({ set, replace }) => {
      if (set && replace) throw new Error('give either set or replace, not both');
      return { appearance: replace ? forma.setAppearance(replace, { replace: true }) : forma.setAppearance(set ?? {}) };
    },
  });

  const tools: Tool[] = [get, add, update, remove, measure, appearance];

  if (options.view) {
    const view = options.view;
    tools.push(defineTool<{ view?: ViewName; azimuth?: number; elevation?: number }>({
      name: 'forma_view',
      description: [
        'Points the camera and frames the whole model: a preset view (iso, front, back, left, right, top, bottom) or angles in degrees',
        '(azimuth 0 = front/+z, 90 = right/+x; elevation 90 = from above). With nothing given, it frames the model from the current angle.',
        'Returns the angles now in use. The view is not saved with the model.',
      ].join(' '),
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          view: { enum: ['iso', 'front', 'back', 'left', 'right', 'top', 'bottom'] },
          azimuth: { type: 'number', minimum: -360, maximum: 360 },
          elevation: { type: 'number', minimum: -90, maximum: 90 },
        },
      },
      annotations: { readOnlyHint: true, idempotentHint: true, title: 'Frame the view' },
      execute: (input) => view.view(input),
    }));
  }

  return tools;
}

/** Anything with agent-tools' `register`: a host's own ToolRegistry. */
export interface ToolRegistryLike {
  register(tools: Tool[]): () => void;
}

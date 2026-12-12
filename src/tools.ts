/**
 * The agent tools: how an agent reads, edits and measures the model through
 * `window.agentTools`.
 */
import { defineTool, NO_INPUT, type JsonSchema, type Tool } from '@microphi/agent-tools';
import type { Forma } from './forma';
import type { Feature, MeasureQuery } from './model';
import { featureSchema } from './schema';

const FRAME = 'Frame: x right, y up, z towards the viewer (front); lengths in the model\'s units (forma_get shows them).';

const selection: JsonSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    ids: { type: 'array', items: { type: 'string' }, description: 'Any built feature, consumed ones included.' },
    roles: { type: 'array', items: { type: 'string' }, description: 'Every solid left at the end with one of these roles.' },
  },
};

/** The forma tools over one engine, ready for `ToolRegistry.register`. */
export function formaTools(forma: Forma): Tool[] {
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

  return [get, add, update, remove, measure];
}

/** Anything with agent-tools' `register`: a host's own ToolRegistry. */
export interface ToolRegistryLike {
  register(tools: Tool[]): () => void;
}

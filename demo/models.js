// The demo's models, and the scripted agent moves for each: every move is a
// list of forma_* tool calls, made through window.agentTools like an agent would.

const port = [
  { profile: { shape: 'circle', diameter: 70, at: [0, -110] }, plane: { plane: 'XY', offset: 130 } },
  { profile: { shape: 'circle', diameter: 50, at: [0, -110] }, plane: { plane: 'XY', offset: 60 } },
  { profile: { shape: 'circle', diameter: 50, at: [0, -110] }, plane: { plane: 'XY', offset: -40 } },
];

const vaseOutline = (neck) => [[0, 0], [46, 0], [62, 40], [54, 110], [neck, 168], [neck + 6, 200], [0, 200]];

export const models = [
  {
    key: 'cabinet',
    title: 'Speaker cabinet',
    blurb: 'A rounded box shelled into walls, the air inside it, a flared port lofted through three sections and a driver. forma measures the air less the parts, exactly.',
    ops: ['extrude', 'shell', 'loft', 'subtract', 'cylinder'],
    query: { label: 'Net air', unit: 'L', of: { roles: ['air'] }, minus: { roles: ['part'] } },
    model: {
      version: 1,
      units: 'mm',
      features: [
        { id: 'body', op: 'extrude', name: 'Body', profile: { shape: 'rect', width: 220, height: 340, radius: 30 }, plane: { plane: 'XY', offset: -130 }, distance: 260 },
        { id: 'shell', op: 'shell', target: 'body', thickness: 18, role: 'wall' },
        { id: 'port-hole', op: 'cylinder', diameter: 70, length: 40, at: [0, -110, 120] },
        { id: 'driver-hole', op: 'cylinder', diameter: 110, length: 40, at: [0, 60, 120] },
        { id: 'walls', op: 'subtract', name: 'Walls', target: 'shell', tools: ['port-hole', 'driver-hole'] },
        { id: 'cavity', op: 'extrude', name: 'Cavity', profile: { shape: 'rect', width: 184, height: 304, radius: 12 }, plane: { plane: 'XY', offset: -112 }, distance: 224, role: 'air' },
        { id: 'port', op: 'loft', name: 'Port', role: 'part', sections: port },
        { id: 'bore', op: 'cylinder', diameter: 44, length: 200, at: [0, -110, 40] },
        { id: 'tube', op: 'subtract', name: 'Port tube', target: 'port', tools: ['bore'] },
        { id: 'driver', op: 'cylinder', name: 'Driver', diameter: 104, length: 50, at: [0, 60, 105], role: 'part' },
      ],
      appearance: {
        roles: { wall: { color: '#c9a27e' }, air: { color: '#7fb3d5', opacity: 0.35 }, part: { color: '#4a5563' } },
        xray: true,
      },
    },
    moves: [
      {
        label: 'Widen the port',
        say: 'Flare the port mouth by 20 mm and the throat by 10 mm.',
        calls: [['forma_update_feature', { id: 'port', set: { sections: port.map((s, i) => ({ ...s, profile: { ...s.profile, diameter: s.profile.diameter + (i === 0 ? 20 : 10) } })) } }]],
      },
      {
        label: 'Add a brace',
        say: 'Brace the side walls with a 12 mm shelf across the cavity, then measure what it costs in air.',
        calls: [
          ['forma_add_features', { features: [{ id: 'brace', op: 'box', name: 'Brace', role: 'part', size: [184, 12, 150], at: [0, -30, -37] }] }],
          ['forma_measure', { of: { roles: ['air'] }, minus: { roles: ['part'] } }],
        ],
      },
      {
        label: 'Measure the walls',
        say: 'How much material goes into the walls, and where is their centre of mass?',
        calls: [['forma_measure', { of: { ids: ['walls'] } }]],
      },
      {
        label: 'Make it impossible',
        say: 'Shell the body 200 mm thick: forma refuses and says why, and the rest of the tree still builds.',
        calls: [['forma_update_feature', { id: 'shell', set: { thickness: 200 } }]],
      },
    ],
  },
  {
    key: 'vase',
    title: 'Vase',
    blurb: 'An outline revolved into a solid and shelled open at the top. The water is the inside of the vase cut at a fill line: change the line and forma gives the litres.',
    ops: ['revolve', 'shell', 'subtract', 'intersect', 'box'],
    query: { label: 'Water', unit: 'L', of: { roles: ['water'] } },
    model: {
      version: 1,
      units: 'mm',
      features: [
        { id: 'outline', op: 'revolve', name: 'Outline', profile: { shape: 'polygon', points: vaseOutline(30) }, plane: { plane: 'XY' }, axis: 'y' },
        { id: 'vase', op: 'shell', name: 'Glass', target: 'outline', thickness: 3, open: ['top'], role: 'glass' },
        // the glass again, consumed by the cut, so the vase itself stays drawn
        { id: 'wall', op: 'shell', target: 'outline', thickness: 3, open: ['top'] },
        { id: 'inside', op: 'subtract', target: 'outline', tools: ['wall'] },
        { id: 'fill', op: 'box', size: [200, 100, 200], at: [0, 50, 0] },
        { id: 'water', op: 'intersect', name: 'Water', target: 'inside', tools: ['fill'], role: 'water' },
      ],
      appearance: {
        roles: { glass: { color: '#9ec9c2', opacity: 0.3, edges: '#5f8f88' }, water: { color: '#2f7fd6', opacity: 0.8 } },
        edges: true,
      },
    },
    moves: [
      {
        label: 'Fill to 160 mm',
        say: 'Raise the fill line to 160 mm and tell me how much water that is.',
        calls: [
          ['forma_update_feature', { id: 'fill', set: { size: [200, 160, 200], at: [0, 80, 0] } }],
          ['forma_measure', { of: { roles: ['water'] } }],
        ],
      },
      {
        label: 'Pinch the neck',
        say: 'Narrow the neck to 18 mm radius.',
        calls: [['forma_update_feature', { id: 'outline', set: { profile: { shape: 'polygon', points: vaseOutline(18) } } }]],
      },
      {
        label: 'Glass in amber',
        say: 'Tint the glass amber and turn the water into something glowing.',
        calls: [['forma_set_appearance', { set: { background: 'radial-gradient(#3a2a18, #120c06)', roles: { glass: { color: '#e0a040', opacity: 0.18, edges: '#ffcf80' }, water: { color: '#19d3b5', emissive: '#00a88c', opacity: 0.85 } }, grid: false } }]],
      },
    ],
  },
  {
    key: 'bracket',
    title: 'Angle bracket',
    blurb: 'Plates and a gusset unioned, edges filleted, holes placed once and mirrored. Volume and centre of mass are exact from the B-rep, so the mass is too.',
    ops: ['box', 'extrude', 'union', 'fillet', 'transform', 'subtract'],
    query: { label: 'Mass in aluminium', unit: 'g', density: 2.7e-3, of: { roles: ['part'] } },
    model: {
      version: 1,
      units: 'mm',
      features: [
        { id: 'base', op: 'box', name: 'Base', size: [120, 10, 70], at: [0, 5, 5] },
        { id: 'upright', op: 'box', name: 'Upright', size: [120, 80, 10], at: [0, 40, -25] },
        { id: 'gusset', op: 'extrude', name: 'Gusset', profile: { shape: 'polygon', points: [[10, -20], [70, -20], [10, 35]] }, plane: { plane: 'YZ', offset: -4 }, distance: 8 },
        { id: 'frame', op: 'union', target: 'base', tools: ['upright', 'gusset'] },
        { id: 'rounded', op: 'fillet', target: 'frame', radius: 3, along: 'x' },
        { id: 'slot', op: 'cylinder', diameter: 10, length: 30, axis: 'y', at: [40, 5, 20] },
        { id: 'slot-2', op: 'transform', target: 'slot', mirror: 'YZ' },
        { id: 'bolt', op: 'cylinder', diameter: 12, length: 30, at: [38, 55, -25] },
        { id: 'bolt-2', op: 'transform', target: 'bolt', mirror: 'YZ' },
        { id: 'bracket', op: 'subtract', name: 'Bracket', target: 'rounded', tools: ['slot', 'slot-2', 'bolt', 'bolt-2'], role: 'part' },
      ],
      appearance: {
        roles: { part: { color: '#aeb6bf' } },
        edges: true,
        edgeColor: '#39414a',
      },
    },
    moves: [
      {
        label: 'Thicker base',
        say: 'Make the base plate 16 mm and give me the mass in aluminium.',
        calls: [
          ['forma_update_feature', { id: 'base', set: { size: [120, 16, 70], at: [0, 8, 5] } }],
          ['forma_measure', { of: { roles: ['part'] } }],
        ],
      },
      {
        label: 'Chamfer instead',
        say: 'Swap the fillets for 3 mm chamfers.',
        calls: [['forma_update_feature', { id: 'rounded', set: { op: 'chamfer' } }]],
      },
      {
        label: 'Blueprint look',
        say: 'Draw it as a blueprint.',
        calls: [['forma_set_appearance', { set: { background: 'linear-gradient(#0d3b66, #082847)', roles: { part: { color: '#1d5c99', opacity: 0.25, edges: '#e6f1ff' } }, xray: true, edges: true, grid: false } }]],
      },
    ],
  },
];

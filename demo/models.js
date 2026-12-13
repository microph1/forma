// The demo's models, and the scripted agent moves for each: every move is a
// list of forma_* tool calls, made through window.agentTools like an agent would.

// A bookshelf speaker centred at x = cx: a walnut cabinet, the air inside it,
// a cone woofer, a dome tweeter, a bass port and binding posts. Feature ids start with p.
export const speaker = (p, cx) => {
  const ring = (id, d, inner, y, z) => [
    { id: `${id}-o`, op: 'cylinder', diameter: d, length: 4, at: [cx, y, z] },
    { id: `${id}-i`, op: 'cylinder', diameter: inner, length: 6, at: [cx, y, z] },
    { id, op: 'subtract', target: `${id}-o`, tools: [`${id}-i`], role: 'part' },
  ];
  return [
    // cabinet
    { id: `${p}-body`, op: 'extrude', name: `${p} body`, profile: { shape: 'rect', width: 180, height: 300, radius: 20, at: [cx, 150] }, plane: { plane: 'XY', offset: -110 }, distance: 220 },
    { id: `${p}-shell`, op: 'shell', target: `${p}-body`, thickness: 15 },
    { id: `${p}-woofer-hole`, op: 'cylinder', diameter: 120, length: 40, at: [cx, 120, 100] },
    { id: `${p}-tweeter-hole`, op: 'cylinder', diameter: 36, length: 40, at: [cx, 235, 100] },
    { id: `${p}-port-hole`, op: 'cylinder', diameter: 44, length: 40, at: [cx, 40, 100] },
    { id: `${p}-walls`, op: 'subtract', name: `${p} walls`, target: `${p}-shell`, tools: [`${p}-woofer-hole`, `${p}-tweeter-hole`, `${p}-port-hole`], role: 'wall' },
    { id: `${p}-air`, op: 'extrude', name: `${p} air`, profile: { shape: 'rect', width: 150, height: 270, radius: 6, at: [cx, 150] }, plane: { plane: 'XY', offset: -95 }, distance: 190, role: 'air' },
    // woofer: frame, rubber surround (a ring revolved at the origin, moved), cone, dust cap, magnet
    ...ring(`${p}-woofer-frame`, 136, 120, 120, 112),
    { id: `${p}-surround-ring`, op: 'revolve', profile: { shape: 'circle', diameter: 7, at: [55, 112] }, plane: { plane: 'XZ' }, axis: 'z' },
    { id: `${p}-surround`, op: 'transform', target: `${p}-surround-ring`, translate: [cx, 120, 0], role: 'part' },
    { id: `${p}-cone-blank`, op: 'loft', sections: [{ profile: { shape: 'circle', diameter: 106, at: [cx, 120] }, plane: { plane: 'XY', offset: 112 } }, { profile: { shape: 'circle', diameter: 36, at: [cx, 120] }, plane: { plane: 'XY', offset: 84 } }] },
    { id: `${p}-cone`, op: 'shell', name: `${p} cone`, target: `${p}-cone-blank`, thickness: 1.5, open: ['front'], role: 'part' },
    { id: `${p}-cap`, op: 'sphere', diameter: 38, at: [cx, 120, 84], role: 'part' },
    { id: `${p}-magnet`, op: 'cylinder', name: `${p} magnet`, diameter: 76, length: 18, at: [cx, 120, 72], role: 'part' },
    // tweeter
    ...ring(`${p}-tweeter-plate`, 58, 30, 235, 112),
    { id: `${p}-dome`, op: 'sphere', name: `${p} dome`, diameter: 28, at: [cx, 235, 108], role: 'part' },
    { id: `${p}-tweeter-magnet`, op: 'cylinder', diameter: 44, length: 14, at: [cx, 235, 96], role: 'part' },
    // bass port
    { id: `${p}-port-pipe`, op: 'cylinder', diameter: 44, length: 110, at: [cx, 40, 55] },
    { id: `${p}-port-bore`, op: 'cylinder', diameter: 38, length: 120, at: [cx, 40, 55] },
    { id: `${p}-port`, op: 'subtract', name: `${p} port`, target: `${p}-port-pipe`, tools: [`${p}-port-bore`], role: 'part' },
    // binding posts on the back: a terminal plate, + and − posts
    ...terminals(p, cx),
  ];
};

const hexagon = (r, x, y) => Array.from({ length: 6 }, (_, i) => [+(x + r * Math.cos(i * Math.PI / 3)).toFixed(2), +(y + r * Math.sin(i * Math.PI / 3)).toFixed(2)]);

// A post, from the back wall (z = −113) outwards: gold hex base, insulator, chamfered cap, gold tip bored for a banana plug.
const post = (p, sign, x, y) => {
  const q = `${p}-post-${sign}`;
  return [
    { id: `${q}-hex`, op: 'extrude', profile: { shape: 'polygon', points: hexagon(9, x, y) }, plane: { plane: 'XY', offset: -116 }, distance: 3, role: 'terminal' },
    { id: `${q}-insulator`, op: 'cylinder', diameter: 16, length: 6, at: [x, y, -119], role: 'terminal' },
    { id: `${q}-knob`, op: 'cylinder', diameter: 18, length: 10, at: [x, y, -127] },
    { id: `${q}-cap`, op: 'chamfer', name: `${p} ${sign === 'plus' ? '+' : '−'} post`, target: `${q}-knob`, radius: 1.2, role: 'terminal' },
    { id: `${q}-pin`, op: 'cylinder', diameter: 8, length: 6, at: [x, y, -135] },
    { id: `${q}-socket`, op: 'cylinder', diameter: 4, length: 8, at: [x, y, -137] },
    { id: `${q}-tip`, op: 'subtract', target: `${q}-pin`, tools: [`${q}-socket`], role: 'terminal' },
  ];
};

const terminals = (p, cx) => [
  { id: `${p}-terminal-blank`, op: 'box', size: [64, 40, 3], at: [cx, 72, -111.5] },
  { id: `${p}-terminal-plate`, op: 'fillet', name: `${p} terminal plate`, target: `${p}-terminal-blank`, radius: 6, along: 'z', role: 'terminal' },
  ...post(p, 'plus', cx - 16, 72),
  ...post(p, 'minus', cx + 16, 72),
];

const terminalLooks = (p) => {
  const gold = { color: '#d9b44a', opacity: 1 };
  const looks = { [`${p}-terminal-plate`]: { color: '#b9bfc6', opacity: 1 } };
  for (const sign of ['plus', 'minus']) Object.assign(looks, {
    [`${p}-post-${sign}-hex`]: gold,
    [`${p}-post-${sign}-tip`]: gold,
    [`${p}-post-${sign}-insulator`]: { color: '#1a1a1a', opacity: 1 },
    [`${p}-post-${sign}-cap`]: { color: sign === 'plus' ? '#b3121b' : '#151515', opacity: 1 },
  });
  return looks;
};

export const speakerLooks = (p) => ({
  [`${p}-woofer-frame`]: { color: '#8d959e', opacity: 1 }, [`${p}-tweeter-plate`]: { color: '#8d959e', opacity: 1 },
  [`${p}-surround`]: { color: '#141518', opacity: 1 }, [`${p}-cone`]: { color: '#2b2f36', opacity: 1 },
  [`${p}-cap`]: { color: '#1d2025', opacity: 1 }, [`${p}-magnet`]: { color: '#5b636d', opacity: 1 },
  [`${p}-dome`]: { color: '#d9dcdf', opacity: 1 }, [`${p}-tweeter-magnet`]: { color: '#5b636d', opacity: 1 },
  [`${p}-port`]: { color: '#1b1d21', opacity: 1 },
  ...terminalLooks(p),
});

// The amplifier between them: chassis on feet, front panel, VU meter, knobs, LED, heatsink.
const fins = Array.from({ length: 9 }, (_, i) => ({ id: `amp-fin-${i}`, op: 'box', size: [3, 14, 150], at: [-60 + i * 15, 67, -8] }));
const feet = [[-60, -70], [60, -70], [-60, 70], [60, 70]].map(([x, z], i) => ({ id: `amp-foot-${i}`, op: 'cylinder', diameter: 12, length: 4, axis: 'y', at: [x, 2, z], role: 'amp' }));
const amplifier = [
  ...feet,
  { id: 'amp-box', op: 'box', size: [150, 56, 170], at: [0, 32, 0] },
  { id: 'amp-chassis', op: 'fillet', name: 'Amp chassis', target: 'amp-box', radius: 4, along: 'z', role: 'amp' },
  { id: 'amp-plate', op: 'box', size: [160, 64, 6], at: [0, 32, 88] },
  { id: 'amp-panel', op: 'fillet', name: 'Front panel', target: 'amp-plate', radius: 3, along: 'z', role: 'amp' },
  ...fins,
  { id: 'amp-heatsink', op: 'union', name: 'Heatsink', target: 'amp-fin-0', tools: fins.slice(1).map((f) => f.id), role: 'amp' },
  { id: 'amp-vu', op: 'box', name: 'VU meter', size: [50, 22, 2], at: [-30, 38, 91.5], role: 'amp' },
  { id: 'amp-needle-bar', op: 'box', size: [1.2, 17, 1], at: [-30, 37.5, 93] },
  { id: 'amp-needle', op: 'transform', name: 'VU needle', target: 'amp-needle-bar', rotate: { axis: 'z', degrees: -28, about: [-30, 29, 93] }, role: 'amp' },
  { id: 'amp-volume', op: 'cylinder', name: 'Volume', diameter: 34, length: 14, at: [52, 32, 98], role: 'amp' },
  { id: 'amp-volume-cap', op: 'cylinder', diameter: 26, length: 2, at: [52, 32, 106], role: 'amp' },
  { id: 'amp-volume-mark', op: 'box', size: [2.5, 9, 1.5], at: [52, 40, 107.5], role: 'amp' },
  { id: 'amp-bass', op: 'cylinder', name: 'Bass', diameter: 16, length: 10, at: [10, 26, 96], role: 'amp' },
  { id: 'amp-treble', op: 'cylinder', name: 'Treble', diameter: 16, length: 10, at: [28, 26, 96], role: 'amp' },
  { id: 'amp-power', op: 'cylinder', name: 'Power', diameter: 10, length: 4, at: [-68, 22, 93], role: 'amp' },
  { id: 'amp-led', op: 'sphere', name: 'Power LED', diameter: 5, at: [-68, 46, 91], role: 'amp' },
];
const ampLooks = {
  'amp-panel': { color: '#c4c9ce' }, 'amp-heatsink': { color: '#3a3f45' },
  'amp-vu': { color: '#ffd36b', emissive: '#ff9d00' }, 'amp-needle': { color: '#111214' },
  'amp-volume': { color: '#17191c' }, 'amp-volume-cap': { color: '#a7aeb5' }, 'amp-volume-mark': { color: '#ff6a00', emissive: '#ff4d00' },
  'amp-bass': { color: '#17191c' }, 'amp-treble': { color: '#17191c' }, 'amp-power': { color: '#a7aeb5' },
  'amp-led': { color: '#ff2a1a', emissive: '#ff2a1a' },
  ...Object.fromEntries(feet.map((f) => [f.id, { color: '#101113' }])),
};

const brace = (p, cx) => ({ id: `${p}-brace`, op: 'box', name: `${p} brace`, role: 'part', size: [150, 12, 120], at: [cx, 186, -30] });

const vaseOutline = (neck) => [[0, 0], [46, 0], [62, 40], [54, 110], [neck, 168], [neck + 6, 200], [0, 200]];

export const models = [
  {
    key: 'stereo',
    title: 'Stereo set',
    blurb: 'Two bookshelf speakers and an amplifier, over a hundred features. Each cabinet is shelled into walls around its air; the woofers have a revolved surround, a lofted cone shelled open and a magnet, and binding posts wait on the back. forma measures the air left in both cabinets, exactly.',
    ops: ['extrude', 'shell', 'loft', 'revolve', 'transform', 'fillet', 'union', 'subtract'],
    query: { label: 'Net air, both cabinets', unit: 'L', of: { roles: ['air'] }, minus: { roles: ['part'] } },
    model: {
      version: 1,
      units: 'mm',
      features: [...speaker('L', -200), ...speaker('R', 200), ...amplifier],
      appearance: {
        roles: { wall: { color: '#7a4a2a' }, air: { color: '#7fb3d5', opacity: 0.12 }, amp: { color: '#2a2e33', opacity: 1 } },
        features: { ...speakerLooks('L'), ...speakerLooks('R'), ...ampLooks },
        xray: true,
        background: 'linear-gradient(#f4f1ec, #d8d1c6)',
      },
    },
    view: { azimuth: 20, elevation: 18 },
    moves: [
      {
        label: 'Turn it up',
        say: 'Turn the volume up: swing the VU needle into the red.',
        calls: [['forma_update_feature', { id: 'amp-needle', set: { rotate: { axis: 'z', degrees: 30, about: [-30, 29, 93] } } }]],
      },
      {
        label: 'Brace both cabinets',
        say: 'Brace each cabinet with a 12 mm shelf between the woofer and the tweeter, then measure the air it costs.',
        calls: [
          ['forma_add_features', { features: [brace('L', -200), brace('R', 200)] }],
          ['forma_measure', { of: { roles: ['air'] }, minus: { roles: ['part'] } }],
        ],
      },
      {
        label: 'Look at the back',
        say: 'Turn round to the binding posts and tell me how much metal and plastic they are.',
        calls: [
          ['forma_view', { azimuth: 205, elevation: 12 }],
          ['forma_measure', { of: { roles: ['terminal'] } }],
        ],
      },
      {
        label: 'Measure the left woofer',
        say: 'How much space does the left woofer take, and where is its centre of mass?',
        calls: [['forma_measure', { of: { ids: ['L-woofer-frame', 'L-surround', 'L-cone', 'L-cap', 'L-magnet'] } }]],
      },
      {
        label: 'Night mode',
        say: 'Lights down: dark room, glowing meter.',
        calls: [['forma_set_appearance', { set: { background: 'radial-gradient(#2a2320, #0b0908)', grid: false, roles: { wall: { color: '#4a2c18', edges: '#a0683e' } }, features: { 'amp-vu': { color: '#ffb000', emissive: '#ffb000' } } } }]],
      },
      {
        label: 'Make it impossible',
        say: 'Shell the left cabinet 200 mm thick: forma refuses and says why, and the rest of the tree still builds.',
        calls: [['forma_update_feature', { id: 'L-shell', set: { thickness: 200 } }]],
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

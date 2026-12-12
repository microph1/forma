import type { FormaModel } from '../src/model';

/** The model the home page shows: a rounded enclosure, the air inside it, a flared port and a driver. */
export const example: FormaModel = {
  version: 1,
  units: 'mm',
  features: [
    { id: 'body', op: 'extrude', name: 'Body', profile: { shape: 'rect', width: 220, height: 340, radius: 30 }, plane: { plane: 'XY', offset: -130 }, distance: 260 },
    { id: 'shell', op: 'shell', target: 'body', thickness: 18, role: 'wall' },
    { id: 'port-hole', op: 'cylinder', diameter: 70, length: 40, at: [0, -110, 120] },
    { id: 'driver-hole', op: 'cylinder', diameter: 110, length: 40, at: [0, 60, 120] },
    { id: 'walls', op: 'subtract', name: 'Walls', target: 'shell', tools: ['port-hole', 'driver-hole'] },
    { id: 'cavity', op: 'extrude', name: 'Cavity', profile: { shape: 'rect', width: 184, height: 304, radius: 12 }, plane: { plane: 'XY', offset: -112 }, distance: 224, role: 'air' },
    { id: 'port', op: 'loft', name: 'Port', role: 'part', sections: [
      { profile: { shape: 'circle', diameter: 70, at: [0, -110] }, plane: { plane: 'XY', offset: 130 } },
      { profile: { shape: 'circle', diameter: 50, at: [0, -110] }, plane: { plane: 'XY', offset: 60 } },
      { profile: { shape: 'circle', diameter: 50, at: [0, -110] }, plane: { plane: 'XY', offset: -40 } },
    ] },
    { id: 'bore', op: 'cylinder', diameter: 44, length: 200, at: [0, -110, 40] },
    { id: 'tube', op: 'subtract', name: 'Port tube', target: 'port', tools: ['bore'] },
    { id: 'driver', op: 'cylinder', name: 'Driver', diameter: 104, length: 50, at: [0, 60, 105], role: 'part' },
  ],
  appearance: {
    roles: { wall: { color: '#c9a27e' }, air: { color: '#7fb3d5', opacity: 0.35 }, part: { color: '#4a5563' } },
    xray: true,
  },
};

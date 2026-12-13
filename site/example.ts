import type { FormaModel } from '../src/model';
import { speaker, speakerLooks } from '../demo/models.js';

/** The model the home page shows: one of the demo's bookshelf speakers, seen through its walnut cabinet. */
export const example: FormaModel = {
  version: 1,
  units: 'mm',
  features: speaker('speaker', 0),
  appearance: {
    roles: { wall: { color: '#7a4a2a', opacity: 0.35 }, air: { color: '#7fb3d5', opacity: 0.12 } },
    features: speakerLooks('speaker'),
    xray: true,
  },
};

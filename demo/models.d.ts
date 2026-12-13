// Types for what the site imports from models.js (the demo itself loads it untyped).
import type { Feature, Look } from '../src/model';

/** A bookshelf speaker centred at x = cx, on the floor (y = 0), front at z = 110; ids start with p. */
export function speaker(p: string, cx: number): Feature[];
/** The speaker's driver looks, by feature id. */
export function speakerLooks(p: string): Record<string, Look>;
export const models: unknown[];

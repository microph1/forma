import { enableHydrationMarkers, serializeChildrenWithShadowRoots, whenSettled } from '@microphi/flux/lib/ssr';

/**
 * Prerender entry, bundled for Node and run by scripts/site.mjs inside
 * happy-dom: the markers go on before the components render, then main
 * (imported by the caller after this module) defines them.
 */
enableHydrationMarkers();

export async function render(body: HTMLElement): Promise<string> {
  await import('./main');
  await whenSettled(body);
  return serializeChildrenWithShadowRoots(body);
}

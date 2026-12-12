// Bundles the element (dist/forma.js) and the kernel worker (dist/forma.worker.js),
// and copies the OpenCascade WASM next to them. `--serve` also serves the repo
// root with live rebuilds, for the demo at /demo/.
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const root = fileURLToPath(new URL('..', import.meta.url));
const require = createRequire(import.meta.url);
const { version } = JSON.parse(readFileSync(`${root}/package.json`, 'utf8'));
const serve = process.argv.includes('--serve');

const common = {
  absWorkingDir: root,
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  sourcemap: true,
  minify: !serve,
  legalComments: 'linked',
  logLevel: 'info',
  alias: { '@microphi/agent-tools': './node_modules/@microphi/agent-tools/src/index.ts' },
  define: { __FORMA_VERSION__: JSON.stringify(version) },
};

const builds = [
  { ...common, entryPoints: { forma: 'src/index.ts' }, outdir: 'dist' },
  // the emscripten glue imports node modules only when it runs in Node
  { ...common, entryPoints: { 'forma.worker': 'src/worker.ts' }, outdir: 'dist', external: ['node:*'] },
  // the engine with the kernel in process, for Node; reads the WASM next to it
  { ...common, entryPoints: { node: 'src/node.ts' }, outdir: 'dist', platform: 'node', minify: false, external: ['node:*'] },
];

mkdirSync(`${root}/dist`, { recursive: true });
const opencascade = require.resolve('replicad-opencascadejs/wasm');
copyFileSync(opencascade, `${root}/dist/replicad_single.wasm`);
copyFileSync(`${root}/node_modules/replicad-opencascadejs/LICENSE`, `${root}/dist/LICENSE.replicad-opencascadejs.txt`);

if (serve) {
  const contexts = await Promise.all(builds.map((options) => esbuild.context(options)));
  await Promise.all(contexts.map((context) => context.watch()));
  const { port } = await contexts[0].serve({ servedir: root, port: Number(process.env.PORT ?? 8800) });
  console.log(`demo: http://localhost:${port}/demo/`);
} else {
  await Promise.all(builds.map((options) => esbuild.build(options)));
}

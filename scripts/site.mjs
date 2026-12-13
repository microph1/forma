// Builds forma.microphi.io into site-dist/: the home page (Flux, prerendered
// to Declarative Shadow DOM in happy-dom and hydrated on load), the demo,
// llms.txt, and the package's browser files under v<version>/ and latest/.
// The WASM is also written brotli-compressed to site-dist-br/, for the CDN.
// Run `npm run build` first. `--serve` serves site-dist/ on port 8801.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { constants, brotliCompressSync } from 'node:zlib';
import * as esbuild from 'esbuild';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = `${root}site-dist/`;
const { version } = JSON.parse(readFileSync(`${root}package.json`, 'utf8'));
const ORIGIN = 'https://forma.microphi.io';
// the browser files of the package; dist/node.js is for Node only
const CDN_FILES = ['forma.js', 'forma.js.map', 'forma.js.LEGAL.txt', 'forma.worker.js', 'forma.worker.js.map', 'replicad_single.wasm', 'LICENSE.replicad-opencascadejs.txt'];

if (!existsSync(`${root}dist/forma.js`)) {
  throw new Error('dist/ is missing: run npm run build first');
}
rmSync(out, { recursive: true, force: true });
rmSync(`${root}site-dist-br`, { recursive: true, force: true });
mkdirSync(`${out}assets`, { recursive: true });

const common = {
  absWorkingDir: root,
  bundle: true,
  format: 'esm',
  target: 'es2022',
  logLevel: 'warning',
  define: { __SITE_VERSION__: JSON.stringify(version) },
};

// the client bundle, content-hashed
const client = await esbuild.build({
  ...common,
  entryPoints: { site: 'site/main.ts' },
  outdir: `${out}assets`,
  entryNames: '[name]-[hash]',
  platform: 'browser',
  minify: true,
  sourcemap: true,
  metafile: true,
});
const siteJs = Object.keys(client.metafile.outputs).find((file) => file.endsWith('.js')).replace(/^site-dist\//, '/');

// the same components for the server DOM
const server = `${root}site-dist-server/`;
await esbuild.build({ ...common, entryPoints: { 'entry-server': 'site/entry-server.ts' }, outdir: server, platform: 'node' });

const template = readFileSync(`${root}site/index.html`, 'utf8')
  .replace('%FORMA_JS%', `/v${version}/forma.js`)
  .replace('%SITE_JS%', siteJs);
writeFileSync(`${out}index.html`, await prerender(template));
rmSync(server, { recursive: true, force: true });

// the demo, on the released files
mkdirSync(`${out}demo`);
for (const file of readdirSync(`${root}demo`).filter((f) => !f.endsWith('.d.ts'))) {
  writeFileSync(`${out}demo/${file}`, readFileSync(`${root}demo/${file}`, 'utf8').replaceAll('../dist/forma.js', `/v${version}/forma.js`));
}

cpSync(`${root}site/favicon.svg`, `${out}favicon.svg`);

// for agents: the README is the manual
writeFileSync(`${out}llms.txt`, readFileSync(`${root}README.md`, 'utf8'));
writeFileSync(`${out}robots.txt`, `User-agent: *\nAllow: /\n\nSitemap: ${ORIGIN}/sitemap.xml\n`);
writeFileSync(`${out}sitemap.xml`, `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${ORIGIN}/</loc></url>\n  <url><loc>${ORIGIN}/demo/</loc></url>\n</urlset>\n`);

for (const prefix of [`v${version}`, 'latest']) {
  mkdirSync(`${out}${prefix}`);
  for (const file of CDN_FILES) cpSync(`${root}dist/${file}`, `${out}${prefix}/${file}`);
}

// CloudFront compresses nothing over 10 MB: the 23 MB WASM is stored brotli-encoded
mkdirSync(`${root}site-dist-br`);
writeFileSync(`${root}site-dist-br/replicad_single.wasm`, brotliCompressSync(readFileSync(`${root}dist/replicad_single.wasm`), {
  params: { [constants.BROTLI_PARAM_QUALITY]: 9, [constants.BROTLI_PARAM_LGWIN]: 24 },
}));

console.log(`site-dist/ for v${version}: ${readdirSync(out).join(', ')}`);

if (process.argv.includes('--serve')) {
  const context = await esbuild.context({});
  const { port } = await context.serve({ servedir: out, port: Number(process.env.PORT ?? 8801) });
  console.log(`site: http://localhost:${port}/`);
}

async function prerender(html) {
  const { Window } = await import('happy-dom');
  const bodyMatch = html.match(/<body[^>]*>([\s\S]*)<\/body>/);
  const window = new Window({ url: `${ORIGIN}/` });
  // the components read browser globals when imported or mounted
  for (const name of Object.getOwnPropertyNames(window)) {
    if (!(name in globalThis)) Object.defineProperty(globalThis, name, { value: window[name], configurable: true, writable: true });
  }
  for (const name of ['window', 'document', 'navigator', 'localStorage', 'sessionStorage']) {
    Object.defineProperty(globalThis, name, { value: window[name], configurable: true, writable: true });
  }
  // no scripts in the server DOM: the components come from the server build
  const scripts = bodyMatch[1].match(/<script[\s\S]*?<\/script>/g) ?? [];
  window.document.body.innerHTML = bodyMatch[1].replace(/<script[\s\S]*?<\/script>/g, '');
  const { render } = await import(`${server}entry-server.js`);
  const body = await render(window.document.body);
  await window.happyDOM.abort();
  window.close();
  if (!body.includes('shadowrootmode')) throw new Error('the prerender produced no shadow roots');
  return html.replace(bodyMatch[1], () => `${body}\n  ${scripts.join('\n  ')}\n`);
}

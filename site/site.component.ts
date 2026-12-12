import { Component, html } from '@microphi/flux';

declare const __SITE_VERSION__: string;

const version = __SITE_VERSION__;
const origin = 'https://forma.microphi.io';

const tools = [
  { name: 'forma_get', what: 'The model, and the last rebuild: per-feature errors and every solid with its volume.' },
  { name: 'forma_add_features', what: 'Appends features, or inserts them before or after one; validated against the schema first.' },
  { name: 'forma_update_feature', what: 'Changes a feature’s properties; null removes one. Only what depends on it rebuilds.' },
  { name: 'forma_remove_features', what: 'Removes features; refuses when later ones use them, unless it cascades.' },
  { name: 'forma_measure', what: 'Volume, litres, area, bounds and centre of mass of solids, less others: air minus parts.' },
  { name: 'forma_set_appearance', what: 'Colours, opacity, glow and edges per role or per solid; saved with the model.' },
  { name: 'forma_view', what: 'Frames the model from a preset (iso, front, top…) or from given angles.' },
];

const snippets = {
  cdn: `<script type="module" src="${origin}/v${version}/forma.js"></script>

<phi-forma id="cad" style="height: 480px"></phi-forma>
<script type="module">
  document.getElementById('cad').model = {
    version: 1, units: 'mm',
    features: [{ id: 'box', op: 'box', size: [40, 30, 20] }],
  };
</script>`,
  npm: `npm i https://github.com/microph1/forma/releases/download/v${version}/microphi-forma-${version}.tgz`,
  node: `import { createForma } from '@microphi/forma/node';

const forma = await createForma({ model });
console.log(forma.summary.solids);    // id, role, volume, litres, bounds`,
  console: `await agentTools.call('forma_measure', {
  of: { roles: ['air'] }, minus: { roles: ['part'] },
})`,
};

/**
 * The home page of forma.microphi.io. Prerendered (scripts/site.mjs) and
 * adopted on load; the live <phi-forma> comes in through the `viewer` slot,
 * from the page, so the element and its tools load from the versioned CDN path.
 */
@Component({
  selector: 'forma-site',
  template: html`
    <style>
      :host { display: block; --ink: #1f262e; --muted: #5f6a76; --line: #dfe3e8; --paper: #f6f5f2; --accent: #b0703c; color: var(--ink); }
      * { box-sizing: border-box; }
      a { color: inherit; text-underline-offset: 3px; }
      code, pre { font: 13px/1.55 ui-monospace, 'SF Mono', Menlo, monospace; }
      .wrap { max-width: 1120px; margin: 0 auto; padding: 0 24px; }
      nav { display: flex; align-items: center; gap: 20px; padding: 20px 0; font-size: 14px; }
      nav .mark { font-weight: 700; font-size: 18px; letter-spacing: -0.02em; margin-right: auto; text-decoration: none; }
      nav .mark span { color: var(--accent); }
      nav a { color: var(--muted); text-decoration: none; }
      nav a:hover { color: var(--ink); }
      .hero { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: 40px; align-items: center; padding: 32px 0 56px; }
      h1 { font-size: clamp(34px, 4.6vw, 54px); line-height: 1.04; letter-spacing: -0.035em; margin: 0 0 20px; }
      h1 em { font-style: normal; color: var(--accent); }
      .lede { font-size: 18px; line-height: 1.55; color: var(--muted); margin: 0 0 28px; }
      .cta { display: flex; flex-wrap: wrap; gap: 10px; }
      .btn { display: inline-block; padding: 10px 16px; border-radius: 8px; border: 1px solid var(--line); background: #fff; text-decoration: none; font-size: 14px; font-weight: 600; }
      .btn.primary { background: var(--ink); color: #fff; border-color: var(--ink); }
      .stage { position: relative; height: 520px; border-radius: 14px; overflow: hidden; border: 1px solid var(--line); background: linear-gradient(#fdfdfc, #ebe8e2); box-shadow: 0 30px 60px -40px rgb(31 38 46 / 0.45); }
      .stage ::slotted(*) { position: absolute; inset: 0; height: 100%; }
      .caption { margin: 12px 2px 0; font-size: 13px; color: var(--muted); }
      section { padding: 56px 0; border-top: 1px solid var(--line); }
      h2 { font-size: 13px; text-transform: uppercase; letter-spacing: 0.08em; color: var(--accent); margin: 0 0 8px; }
      h3 { font-size: 26px; letter-spacing: -0.02em; margin: 0 0 16px; }
      p { line-height: 1.6; }
      .cols { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 28px; }
      .cols p { color: var(--muted); margin: 6px 0 0; font-size: 15px; }
      .cols b { font-size: 16px; }
      pre { margin: 0; padding: 16px 18px; border-radius: 10px; background: var(--ink); color: #e9e4da; overflow-x: auto; }
      pre.break { white-space: pre-wrap; word-break: break-all; }
      .install { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 24px; }
      .install h4 { margin: 0 0 8px; font-size: 14px; }
      .install .note { margin: 8px 0 0; font-size: 13px; color: var(--muted); }
      table { width: 100%; border-collapse: collapse; font-size: 15px; }
      td { padding: 10px 12px 10px 0; border-bottom: 1px solid var(--line); vertical-align: top; }
      td:first-child { white-space: nowrap; width: 1%; padding-right: 24px; }
      td code { font-size: 14px; }
      td span { color: var(--muted); }
      footer { padding: 32px 0 48px; border-top: 1px solid var(--line); color: var(--muted); font-size: 13px; display: flex; flex-wrap: wrap; gap: 8px 20px; }
      footer .grow { margin-right: auto; }
      @media (max-width: 860px) {
        .hero, .install, .cols { grid-template-columns: minmax(0, 1fr); }
        .stage { height: 380px; }
      }
    </style>

    <div class="wrap">
      <nav>
        <a class="mark" href="/">forma<span>.</span></a>
        <a href="/demo/">Demo</a>
        <a href="/llms.txt">llms.txt</a>
        <a href="https://github.com/microph1/forma">GitHub</a>
      </nav>

      <div class="hero">
        <div>
          <h1>CAD that agents <em>edit</em> and people can see.</h1>
          <p class="lede">A feature tree in JSON, built by OpenCascade in a Web Worker and drawn with three.js, in one web component. Agents change it through tools; you orbit it, measure it and keep the JSON.</p>
          <div class="cta">
            <a class="btn primary" href="#install">Install v{{ version }}</a>
            <a class="btn" href="/demo/">Open the demo</a>
          </div>
        </div>
        <div>
          <div class="stage"><slot name="viewer"></slot></div>
          <p class="caption">Live: this page exposes <code>window.agentTools</code>. Drag to orbit.</p>
        </div>
      </div>

      <section>
        <h2>How it works</h2>
        <div class="cols">
          <div>
            <b>The model is JSON</b>
            <p>Primitives, sketches extruded, revolved and lofted, booleans, shells, fillets. Each feature names its inputs; every solid carries a role.</p>
          </div>
          <div>
            <b>Agents use tools</b>
            <p>Each edit is validated, rebuilt incrementally and answered with per-feature errors that say what to try, so an agent can correct itself.</p>
          </div>
          <div>
            <b>It measures</b>
            <p>Volumes, areas and bounds, and differences between roles: the air in an enclosure less the parts inside it, in litres.</p>
          </div>
        </div>
      </section>

      <section id="install">
        <h2>Install</h2>
        <h3>From this CDN, or as a package</h3>
        <div class="install">
          <div>
            <h4>A script tag</h4>
            <pre>{{ snippets.cdn }}</pre>
            <p class="note">Every version stays at its own path and is cached for a year; the worker and the WASM load next to the script.</p>
          </div>
          <div>
            <h4>npm</h4>
            <pre class="break">{{ snippets.npm }}</pre>
            <p class="note">The release tarball: no registry, no token.</p>
            <h4 style="margin-top: 20px">Node, without a browser</h4>
            <pre>{{ snippets.node }}</pre>
          </div>
        </div>
      </section>

      <section>
        <h2>For agents</h2>
        <h3>Seven tools over one model</h3>
        <table><tbody>
          <tr fx-for="tool of tools; track tool.name">
            <td><code>{{ tool.name }}</code></td>
            <td><span>{{ tool.what }}</span></td>
          </tr>
        </tbody></table>
        <p>Try one in this page’s console:</p>
        <pre>{{ snippets.console }}</pre>
      </section>

      <footer>
        <span class="grow">forma v{{ version }} · MIT · the OpenCascade kernel (replicad-opencascadejs) is LGPL-2.1</span>
        <a href="https://github.com/microph1/forma">github.com/microph1/forma</a>
        <a href="https://www.microphi.io">microphi</a>
      </footer>
    </div>
  `,
})
export class FormaSite {
  version = version;
  tools = tools;
  snippets = snippets;
}

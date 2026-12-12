import 'reflect-metadata';
import { App, bootstrap } from '@microphi/flux';
import { enableHydration } from '@microphi/flux/lib/hydrate';
import type { PhiFormaElement } from '../src/index';
import { example } from './example';
import { FormaSite } from './site.component';

@App({ declarations: [FormaSite] })
class Site {}

// the page is prerendered: adopt its markup instead of replacing it
enableHydration();
bootstrap(Site);

// <phi-forma> is defined by the versioned forma.js the page loads next to this bundle
const cad = document.querySelector<PhiFormaElement>('phi-forma');
if (cad) {
  customElements.whenDefined('phi-forma').then(() => { cad.model = example; });
}

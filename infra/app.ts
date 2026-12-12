import { App } from 'aws-cdk-lib';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CiStack } from './ci.stack';
import { CertificateStack, FormaStack, Site } from './forma.stack';

// `npx cdk deploy FormaCertificate Forma` (the Release workflow, after
// `npm run build && npm run site`), or `npx cdk deploy FormaCi` (once, by hand).
// The account comes from the credentials; zone lookups need it explicit.
const app = new App();
const account = process.env['CDK_DEFAULT_ACCOUNT'];
const region = 'eu-west-1';
const { version } = JSON.parse(readFileSync(join(import.meta.dirname, '../package.json'), 'utf8'));

const site: Site = { zoneName: 'microphi.io', domainName: 'forma.microphi.io' };

const cert = new CertificateStack(app, 'FormaCertificate', site, {
  env: { account, region: 'us-east-1' },
  crossRegionReferences: true,
});

new FormaStack(app, 'Forma', {
  env: { account, region },
  crossRegionReferences: true,
  site,
  certificate: cert.certificate,
  version,
});

new CiStack(app, 'FormaCi', {
  env: { account, region },
  repository: 'microph1/forma',
  roleName: 'forma-github-deploy',
  immutableSubject: 'microph1@55943681/forma@1493915639',
  // an account holds one GitHub OIDC provider; speakerlab's CI stack made it
  existingProviderArn: `arn:aws:iam::${account}:oidc-provider/token.actions.githubusercontent.com`,
});

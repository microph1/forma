import { CfnOutput, RemovalPolicy, Stack, StackProps } from 'aws-cdk-lib';
import { Certificate, CertificateValidation, ICertificate } from 'aws-cdk-lib/aws-certificatemanager';
import {
  CachePolicy, Distribution, Function as CfFunction, FunctionCode, FunctionEventType, HttpVersion,
  PriceClass, ViewerProtocolPolicy,
} from 'aws-cdk-lib/aws-cloudfront';
import { S3BucketOrigin } from 'aws-cdk-lib/aws-cloudfront-origins';
import { AaaaRecord, ARecord, HostedZone, RecordTarget } from 'aws-cdk-lib/aws-route53';
import { CloudFrontTarget } from 'aws-cdk-lib/aws-route53-targets';
import { BlockPublicAccess, Bucket, BucketEncryption } from 'aws-cdk-lib/aws-s3';
import { BucketDeployment, CacheControl, Source } from 'aws-cdk-lib/aws-s3-deployment';
import { Construct } from 'constructs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');

export interface Site {
  /** The Route 53 hosted zone, e.g. microphi.io. */
  zoneName: string;
  /** The site's hostname in that zone, e.g. forma.microphi.io. */
  domainName: string;
}

/** CloudFront only takes certificates from us-east-1, so the cert gets its own stack there. */
export class CertificateStack extends Stack {
  readonly certificate: ICertificate;

  constructor(scope: Construct, id: string, site: Site, props: StackProps) {
    super(scope, id, props);
    const zone = HostedZone.fromLookup(this, 'Zone', { domainName: site.zoneName });
    this.certificate = new Certificate(this, 'Certificate', {
      domainName: site.domainName,
      validation: CertificateValidation.fromDns(zone),
    });
  }
}

export interface FormaProps extends StackProps {
  site: Site;
  certificate: ICertificate;
  /** The package version being deployed: its files go to v<version>/. */
  version: string;
}

/**
 * forma.microphi.io: the site (site-dist/, from `npm run site`) and the
 * package's browser files as a CDN, in one bucket behind CloudFront.
 *
 * - v<version>/: every release, kept for good and cached for a year.
 * - latest/: the newest release, cached five minutes.
 * - the pages: revalidated on every request; assets/ is content-hashed.
 *
 * Every response allows any origin, so other sites load forma.js, its worker
 * and the WASM from here. The WASM is stored brotli-encoded: CloudFront does
 * not compress files over 10 MB.
 */
export class FormaStack extends Stack {
  constructor(scope: Construct, id: string, props: FormaProps) {
    super(scope, id, props);
    const { site, version } = props;
    const dist = join(root, 'site-dist');
    const wasm = join(root, 'site-dist-br');

    // holds every released version: kept if the stack goes
    const bucket = new Bucket(this, 'Site', {
      blockPublicAccess: BlockPublicAccess.BLOCK_ALL,
      encryption: BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      removalPolicy: RemovalPolicy.RETAIN,
    });

    // /demo and /demo/ are /demo/index.html
    const pages = new CfFunction(this, 'IndexRewrite', {
      code: FunctionCode.fromInline(`function handler(event) {
  var request = event.request;
  var uri = request.uri;
  if (uri.endsWith('/')) request.uri = uri + 'index.html';
  else if (uri.lastIndexOf('.') < uri.lastIndexOf('/')) request.uri = uri + '/index.html';
  return request;
}`),
    });

    // Every response allows any origin, whatever the request: the managed CORS
    // policy leaves the header out when the browser sends cache-control: no-cache,
    // and a copy cached without it would then fail a cross-origin load.
    const cors = new CfFunction(this, 'AllowAnyOrigin', {
      code: FunctionCode.fromInline(`function handler(event) {
  var response = event.response;
  response.headers['access-control-allow-origin'] = { value: '*' };
  return response;
}`),
    });

    const distribution = new Distribution(this, 'Cdn', {
      domainNames: [site.domainName],
      certificate: props.certificate,
      defaultRootObject: 'index.html',
      priceClass: PriceClass.PRICE_CLASS_100,
      httpVersion: HttpVersion.HTTP2_AND_3,
      defaultBehavior: {
        origin: S3BucketOrigin.withOriginAccessControl(bucket),
        viewerProtocolPolicy: ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        cachePolicy: CachePolicy.CACHING_OPTIMIZED,
        functionAssociations: [
          { function: pages, eventType: FunctionEventType.VIEWER_REQUEST },
          { function: cors, eventType: FunctionEventType.VIEWER_RESPONSE },
        ],
      },
    });

    const year = [CacheControl.fromString('public, max-age=31536000, immutable')];
    const fiveMinutes = [CacheControl.fromString('public, max-age=300')];
    // the WASM alone is 23 MB: the deployment Lambda needs room to unpack it
    const deploy = (id: string, options: Omit<ConstructorParameters<typeof BucketDeployment>[2], 'destinationBucket'>) =>
      new BucketDeployment(this, id, { destinationBucket: bucket, memoryLimit: 1024, prune: false, ...options });

    // the release first, so no page ever points at a file that is not there yet
    const release = [
      deploy('Version', { sources: [Source.asset(join(dist, `v${version}`), { exclude: ['*.wasm'] })], destinationKeyPrefix: `v${version}/`, cacheControl: year }),
      deploy('VersionWasm', { sources: [Source.asset(wasm)], destinationKeyPrefix: `v${version}/`, cacheControl: year, contentType: 'application/wasm', contentEncoding: 'br' }),
      deploy('Latest', { sources: [Source.asset(join(dist, 'latest'), { exclude: ['*.wasm'] })], destinationKeyPrefix: 'latest/', cacheControl: fiveMinutes }),
      deploy('LatestWasm', { sources: [Source.asset(wasm)], destinationKeyPrefix: 'latest/', cacheControl: fiveMinutes, contentType: 'application/wasm', contentEncoding: 'br' }),
      deploy('Assets', { sources: [Source.asset(join(dist, 'assets'))], destinationKeyPrefix: 'assets/', cacheControl: year }),
    ];
    const pagesDeployment = deploy('Pages', {
      sources: [Source.asset(dist, { exclude: ['v*', 'latest', 'assets'] })],
      cacheControl: [CacheControl.noCache()],
      distribution,
      distributionPaths: ['/*'],
    });
    for (const d of release) pagesDeployment.node.addDependency(d);

    const zone = HostedZone.fromLookup(this, 'Zone', { domainName: site.zoneName });
    const target = RecordTarget.fromAlias(new CloudFrontTarget(distribution));
    new ARecord(this, 'Alias', { zone, recordName: site.domainName, target });
    new AaaaRecord(this, 'AliasV6', { zone, recordName: site.domainName, target });

    new CfnOutput(this, 'Url', { value: `https://${site.domainName}` });
    new CfnOutput(this, 'DistributionId', { value: distribution.distributionId });
    new CfnOutput(this, 'BucketName', { value: bucket.bucketName });
  }
}

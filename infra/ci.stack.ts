import { CfnOutput, Stack, StackProps } from 'aws-cdk-lib';
import { Effect, OpenIdConnectProvider, PolicyStatement, Role, WebIdentityPrincipal } from 'aws-cdk-lib/aws-iam';
import { Construct } from 'constructs';

export interface CiProps extends StackProps {
  /** owner/name on GitHub */
  repository: string;
  /** `owner@id/name@id`: the repo's immutable OIDC subject prefix, when it uses one (GET repos/{repo}/actions/oidc/customization/sub). */
  immutableSubject?: string;
  /** The account's GitHub OIDC provider, when one already exists (an account holds one per URL). */
  existingProviderArn?: string;
  /** The deploy role's name. */
  roleName: string;
}

/**
 * The role GitHub Actions assumes, by OIDC, to run `cdk deploy`: no AWS keys in
 * the repo. It may only assume the CDK bootstrap roles, which do the actual
 * work, and only from this repository. Deployed once, by hand.
 */
export class CiStack extends Stack {
  constructor(scope: Construct, id: string, props: CiProps) {
    super(scope, id, props);

    const providerArn = props.existingProviderArn ?? new OpenIdConnectProvider(this, 'GitHub', {
      url: 'https://token.actions.githubusercontent.com',
      clientIds: ['sts.amazonaws.com'],
    }).openIdConnectProviderArn;

    const role = new Role(this, 'Deploy', {
      roleName: props.roleName,
      assumedBy: new WebIdentityPrincipal(providerArn, {
        StringEquals: { 'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com' },
        // the plain form, and the immutable one (owner and repo ids) GitHub sends when the repo opts in
        StringLike: { 'token.actions.githubusercontent.com:sub': [`repo:${props.repository}:*`, ...(props.immutableSubject ? [`repo:${props.immutableSubject}:*`] : [])] },
      }),
    });
    role.addToPolicy(new PolicyStatement({
      effect: Effect.ALLOW,
      actions: ['sts:AssumeRole'],
      resources: [`arn:aws:iam::${this.account}:role/cdk-*`],
    }));

    new CfnOutput(this, 'RoleArn', { value: role.roleArn });
  }
}

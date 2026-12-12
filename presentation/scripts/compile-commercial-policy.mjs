import {readFile} from 'node:fs/promises';
import {compileEntitlementPublication} from '../server/entitlement-publication.ts';

const [mode, deploymentId, organizationId, generation, file] = process.argv.slice(2);
if (!['commercial', 'legacy'].includes(mode) || !deploymentId || deploymentId !== deploymentId.trim() ||
    !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(organizationId ?? '') ||
    !/^\d{1,18}$/.test(generation ?? '') || process.argv.length > 7 || (mode === 'legacy' && file)) {
  throw Error('Usage: compile-commercial-policy.mjs MODE DEPLOYMENT_ID ORGANIZATION_UUID GENERATION [CONFIG_FILE]');
}
const publication = await compileEntitlementPublication({mode, deploymentId, organizationId}, async () =>
  file ? JSON.parse(await readFile(file, 'utf8')) : null);
for (const issue of publication.issues) console.error(issue.code, issue.field);

const literal = value => value === null ? 'null' :
  "convert_from(decode('" + Buffer.from(value).toString('hex') + "','hex'),'UTF8')";
console.log('select nama_commercial.publish_policy(' +
  [literal(deploymentId), literal(organizationId) + '::uuid', BigInt(generation).toString(),
    literal(publication.status), literal(publication.revision), literal(JSON.stringify(publication.modules)) + '::jsonb'].join(', ') +
  ');');

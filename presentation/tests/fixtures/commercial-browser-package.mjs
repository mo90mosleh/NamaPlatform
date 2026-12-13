import {execFileSync} from 'node:child_process';
import {mkdir,symlink,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';

export async function buildCommercialBrowserFixture(cwd, connection) {
  await mkdir(cwd,{recursive:true});
  await symlink(resolve('pages'),resolve(cwd,'pages'),'dir');
  await writeFile(resolve(cwd,'connection.json'),JSON.stringify(connection),{mode:0o600});
  execFileSync(process.execPath,[resolve('scripts/build-commercial-pages.mjs'),'connection.json'],{cwd});
  return resolve(cwd,'commercial-pages');
}

import {cp, mkdir, readFile, writeFile} from 'node:fs/promises';

const file = process.argv[2];
if (!file || process.argv.length !== 3) throw Error('Provide a commercial connection JSON file.');
const {url, publishableKey, demonstration} = JSON.parse(await readFile(file, 'utf8'));
const endpoint = new URL(url);
const loopback = ['localhost','127.0.0.1','[::1]'].includes(endpoint.hostname);
const anonKey = () => {
  if (typeof publishableKey !== 'string') return false;
  if (publishableKey.startsWith('sb_publishable_')) return true;
  try {return JSON.parse(Buffer.from(publishableKey.split('.')[1],'base64url')).role === 'anon';}
  catch {return false;}
};
if ((!['https:'].includes(endpoint.protocol) && !(loopback && endpoint.protocol === 'http:')) ||
    endpoint.username || endpoint.password || endpoint.search || endpoint.hash || !anonKey()) {
  throw Error('An HTTPS endpoint and a browser publishable/anon key are required.');
}

const html = await readFile('pages/index.html', 'utf8');
const pattern = /(window\.__PORTAL_CONFIG__=)\{[^;]*\}(;)/;
if (!pattern.test(html)) throw Error('The Pages artifact must be built before preparing commercial assets.');
const config = JSON.stringify({commercial:true,authEnabled:true,mode:'public',url,publishableKey,feedbackEnabled:demonstration===true,adminUrl:'/login'}).replaceAll('<','\\u003c');
await mkdir('commercial-pages', {recursive:true});
for (const path of ['assets','favicon.ico','favicon.svg','apple-touch-icon.png','FONT-LICENSE.txt','APQC-ATTRIBUTION.txt']) {
  await cp('pages/'+path,'commercial-pages/'+path,{recursive:true});
}
await writeFile('commercial-pages/index.html', html.replace(pattern, (_, prefix, suffix) => prefix+config+suffix));

// Bundle a separate, offline review entry. The production portal does not import it.
import { build } from 'esbuild';
import { copyFile, mkdir, writeFile } from 'node:fs/promises';
const dir = process.argv[2] ?? 'dist/kpi-review';
await mkdir(dir, { recursive: true });
await build({
  entryPoints: ['portal/kpi-preview/main.tsx'],
  outfile: dir + '/review.js',
  bundle: true,
  format: 'iife',
  jsx: 'automatic',
  minify: true,
  target: 'es2022',
  loader: { '.woff2': 'dataurl', '.png': 'dataurl', '.webp': 'dataurl', '.jpg': 'dataurl' },
  define: { 'process.env.NODE_ENV': '"production"' },
  plugins: [
    {
      name: 'offline-shell',
      setup(builder) {
        const adapters = {
          api: 'export const config=window.__PORTAL_CONFIG__;',
          auth: 'export const authClient=null;export async function signOut(){}',
          'demo-auth': 'export const demoAuth={};',
          'account-lifecycle':
            "export function accountRequest(){return Promise.reject(Error('Offline preview'))} export function passwordError(){return ''} export function validPassword(){return false}",
          'route-preload': 'export function preloadRoute(){}',
        };
        builder.onResolve(
          { filter: /^\.\/(api|auth|demo-auth|account-lifecycle|route-preload)$/ },
          (args) => ({ path: args.path.slice(2), namespace: 'offline' }),
        );
        builder.onLoad({ filter: /.*/, namespace: 'offline' }, (args) => ({ contents: adapters[args.path] }));
      },
    },
  ],
});
const cfg = {
  mode: 'public',
  feedbackEnabled: true,
  accountLifecycle: false,
  demoManagement: false,
  authEnabled: false,
  moduleAvailability: { kpi: true, 'core.feedback': true, 'kpi.power_bi': true },
};
await writeFile(
  dir + '/index.html',
  '<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'self\' \'unsafe-inline\'; style-src \'self\' \'unsafe-inline\'; img-src data: blob:; font-src data:; connect-src \'none\'; worker-src blob:; base-uri \'none\'"><title>نما | بازبینی مدیریت شاخص‌ها</title><link rel="stylesheet" href="./review.css"></head><body><div id="app"></div><script>window.__ORGDEMO_HASH_ROUTING__=true;window.__PORTAL_CONFIG__=' +
    JSON.stringify(cfg) +
    '</script><script src="./review.js"></script></body></html>',
);
await writeFile(
  dir + '/README.txt',
  'Nama KPI design review — extract all files, then open index.html in Chrome or Edge. If local file restrictions apply, run python3 -m http.server 4174 --bind 127.0.0.1 in this folder and open http://127.0.0.1:4174. No credentials or external services required. All definitions, measurements, dashboard preferences and feedback are browser-local preview data.',
);
await writeFile(
  dir + '/start.py',
  `"""Serve this offline preview exclusively on loopback."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import os
import webbrowser

os.chdir(Path(__file__).parent)
with ThreadingHTTPServer(("127.0.0.1", 4174), SimpleHTTPRequestHandler) as server:
    print("http://127.0.0.1:4174/")
    webbrowser.open("http://127.0.0.1:4174/")
    server.serve_forever()
`,
);
await copyFile('portal/kpi-preview/REVIEW.md', dir + '/REVIEW.md');
await copyFile('portal/assets/OFL.txt', dir + '/FONT-LICENSE.txt');

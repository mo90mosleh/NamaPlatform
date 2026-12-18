import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync,readdirSync} from 'node:fs';
import ts from 'typescript';

const routes = new Set(['/dashboard']);
const prefixes = new Set();
const source = ts.createSourceFile('App.tsx', readFileSync('portal/App.tsx', 'utf8'),
  ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const isPath = node => ts.isIdentifier(node) && node.text === 'path';

function addRoute(node, target) {
  assert(node && ts.isStringLiteral(node), 'Route coverage discovery requires a literal path.');
  target.add(node.text);
}

function visit(node) {
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken) {
    if (isPath(node.left)) addRoute(node.right, routes);
    if (isPath(node.right)) addRoute(node.left, routes);
  }
  if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) &&
      isPath(node.expression.expression) && node.expression.name.text === 'startsWith') {
    addRoute(node.arguments[0], prefixes);
  }
  ts.forEachChild(node, visit);
}
visit(source);

// Governance routes are registered by section in the shared process module.
const governance = ts.createSourceFile('process-governance.ts',
  readFileSync('portal/process-governance.ts', 'utf8'), ts.ScriptTarget.Latest, true);
for (const statement of governance.statements.filter(ts.isVariableStatement)) {
  for (const declaration of statement.declarationList.declarations) {
    if (declaration.name.getText() !== 'governanceSections') continue;
    assert(ts.isAsExpression(declaration.initializer) && ts.isArrayLiteralExpression(declaration.initializer.expression));
    for (const section of declaration.initializer.expression.elements) {
      assert(ts.isStringLiteral(section));
      routes.add('/process-governance/' + section.text);
    }
  }
}

const list = JSON.parse(execFileSync(process.execPath,
  ['node_modules/@playwright/test/cli.js', 'test', '--list', '--reporter=json'], {encoding: 'utf8'}));
const cases = new Set();
function collect(suite) {
  for (const spec of suite.specs ?? []) {
    const match = /^responsive route (\/\S+)$/.exec(spec.title);
    if (match) cases.add(match[1].split('?')[0]);
  }
  for (const child of suite.suites ?? []) collect(child);
}
for (const suite of list.suites) collect(suite);
const missing = [
  ...[...routes].filter(route => !cases.has(route)),
  ...[...prefixes].filter(prefix => ![...cases].some(route => route.startsWith(prefix) && route.length > prefix.length)),
];
assert.deepEqual(missing, [], 'Add a responsive route Playwright case for each uncovered path.');
console.log(`Responsive cases cover ${routes.size} exact routes and ${prefixes.size} route families.`);

const tourMissing=JSON.parse(execFileSync(process.execPath,['--import','tsx','--input-type=module','-e',
  "import {hasTour} from './portal/tour-steps.ts';console.log(JSON.stringify(JSON.parse(process.argv[1]).filter(p=>!hasTour(p))))",
  JSON.stringify([...routes,...Array.from(prefixes,p=>p+'example')].filter(path=>path!=='/process-map')) // Legacy redirect has no UI to tour.
],{encoding:'utf8'}));
assert.deepEqual(tourMissing,[], 'Register a tour for every route.');

// Compare registry selectors to production component sources, including composed classes.
const selectors = JSON.parse(execFileSync(process.execPath,['--import','tsx','--input-type=module','-e',
  "import {tourSteps} from './portal/tour-steps.ts';console.log(JSON.stringify([...new Set(JSON.parse(process.argv[1]).flatMap(path=>tourSteps(path,true).map(step=>step.selector)))]))",
  JSON.stringify([...routes,...Array.from(prefixes,p=>p+'example')])],{encoding:'utf8'}));
const components = readdirSync('portal',{recursive:true})
  .filter(name=>name.endsWith('.tsx')).map(name=>readFileSync('portal/'+name,'utf8')).join('\n');
for(const selector of selectors){
  for(const [,name] of selector.matchAll(/\[data-tour="([^"]+)"\]/g)){
    assert(components.includes('tour="'+name+'"'),'Missing tour identifier '+selector);
  }
  for(const [,name] of selector.matchAll(/\.([\w-]+)/g)){
    assert(components.includes(name)||(name==='okr-workspace-monitor'&&components.includes("'okr-workspace layout-page okr-workspace-'+tab")),
      'Missing tour target class '+selector);
  }
  for(const [,name] of selector.matchAll(/\[data-section="([^"]+)"\]/g)){
    assert(components.includes("section('"+name+"'"),'Missing process detail tour section '+selector);
  }
}

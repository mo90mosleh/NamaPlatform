import assert from 'node:assert/strict';
import test from 'node:test';
import {validPassword,validUsername,validEmail,normalizeIdentifier} from '../supabase/functions/nama-accounts/policy.ts';

test('local password policy requires length, a letter and a number without truncation', () => {
  assert.equal(validPassword('local-demo-123'),true);
  assert.equal(validPassword('حروف-۱۲۳۴۵۶۷۸۹'),true);
  assert.equal(validPassword('local-only-letters'),false);
  assert.equal(validPassword('123456789012'),false);
  assert.equal(validPassword('a1'),false);
  assert.equal(validPassword('a1'+'x'.repeat(71)),false);
});
test('username normalization and reserved identifiers preserve shared aliases', () => {
  assert.equal(normalizeIdentifier(' Sample.Name '),'sample.name');
  assert.equal(validUsername('sample.name'),true);
  for(const name of ['admin','demo','a','two words','alice@example.com']) assert.equal(validUsername(name),false);
  assert.equal(validEmail('local+name@example.org'),true);
  assert.equal(validEmail('a@example.org,b@example.org'),false);
});

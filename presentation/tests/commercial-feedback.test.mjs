import assert from 'node:assert/strict';
import test from 'node:test';
import {commercialFeedbackFile,feedbackFile} from '../feedback/feedback-model.ts';

test('commercial demonstration exports remove captured text, record URLs and recognizable credentials',()=>{
  const note={id:'fixture',page:'/kpis/protected-id?token=hidden',url:'https://example.test/secret',
    title:'Protected title',excerpt:'Protected record value',selector:'main > section',tag:'section',x:.5,y:.5,
    viewport:{width:390,height:844},text:'تغییر عنوان · token: raw-secret user@example.test https://example.test/private',
    status:'open',createdAt:'2026-01-01',updatedAt:'2026-01-01'};
  const exported=commercialFeedbackFile([note,{...note,status:'done'}],'2026-01-01');
  assert.equal(exported.format,'orgdocs-feedback');
  assert.equal(exported.version,1);
  assert.equal(exported.notes.length,1);
  assert.equal(exported.notes[0].page,'/kpis');
  assert.equal(exported.notes[0].selector,'main > section');
  assert.match(exported.notes[0].text,/تغییر عنوان/);
  assert.doesNotMatch(JSON.stringify(exported),/raw-secret|example\.test|Protected |protected-id|hidden/);
  assert.equal(feedbackFile([note]).notes[0].excerpt,'Protected record value');
});

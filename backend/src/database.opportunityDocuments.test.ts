import test from 'node:test';
import assert from 'node:assert/strict';
import { hydrateOpportunityDocument } from './database';

test('opportunity document hydration uses MySQL metadata columns as the source of truth', () => {
  const saved = hydrateOpportunityDocument({ id:'doc-1', classification:'T&P Only', documentType:'Job Description', storageKey:'private-key.pdf' }, {
    file_name:'TechNova_JD.pdf', mime_type:'application/pdf', file_size:2048,
    classification:'T&P Review / Publishable Information', created_at:new Date('2026-09-12T10:00:00Z')
  });
  assert.equal(saved.id, 'doc-1');
  assert.equal(saved.classification, 'T&P Review / Publishable Information');
  assert.equal(saved.documentType, 'Job Description');
  assert.equal(saved.fileName, 'TechNova_JD.pdf');
  assert.equal(saved.fileSize, 2048);
  assert.equal(saved.storageKey, 'private-key.pdf');
});

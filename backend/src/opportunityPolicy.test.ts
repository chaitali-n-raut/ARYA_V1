import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPublicProjection, canAccessOpportunityDocument, isCompletePdf, normalizeOpportunityUrl, opportunityUrlFieldErrors, resolveOpportunityTransition, updateDocumentClassification, validateOpportunityUrl } from './opportunityPolicy';

test('publication includes only explicitly selected audience-safe fields', () => {
  const opportunity = { id: 'opp-1', title: 'Engineer', companyName: 'Example', eligibleDepartments: ['CSE'], graduationYears: [2027], salaryMin: 8, contactEmail: 'private@example.test', contactPerson: 'Private Contact', phone: '123', selectionRounds: [{ name: 'Coding', description: 'secret', officialLink: 'https://secret.test' }], tnpApprovedInstructions: 'Approved preparation' };
  const result = buildPublicProjection(opportunity, 'student', ['title','companyName','eligibleDepartments','graduationYears','salaryMin','contactEmail','selectionRounds','tnpApprovedInstructions'], '2026-01-01T00:00:00Z');
  assert.ok(result.projection);
  assert.equal(result.projection.salaryMin, 8);
  assert.equal(result.projection.contactEmail, undefined);
  assert.equal(result.projection.selectionRounds[0].description, undefined);
  assert.equal(result.projection.tnpApprovedInstructions, 'Approved preparation');
});

test('faculty publication rejects fields outside the faculty disclosure allowlist', () => {
  const result = buildPublicProjection({ id: 'o', title: 'Role', companyName: 'Co', eligibleDepartments: ['IT'], graduationYears: [2027], salaryMin: 10 }, 'faculty', ['title','companyName','eligibleDepartments','graduationYears','salaryMin']);
  assert.ok(result.projection);
  assert.equal(result.projection.salaryMin, undefined);
});

test('publication requires a T&P-selected title, company, department and batch', () => {
  const result = buildPublicProjection({ id: 'o' }, 'student', ['salaryMin']);
  assert.equal(result.error, 'Select title before publishing this audience.');
});

test('review transitions reject unauthorized state changes and require a reason', () => {
  assert.equal(resolveOpportunityTransition('Draft','approve','').error, 'This status transition is not allowed.');
  assert.equal(resolveOpportunityTransition('Under Review','reject','').error, 'A reason is required for rejection or requested changes.');
  assert.equal(resolveOpportunityTransition('Under Review','approve','').status, 'Approved');
  assert.equal(resolveOpportunityTransition('Changes Requested','start_review','').status, undefined);
});

test('document validation rejects incomplete or non-PDF file contents', () => {
  assert.equal(isCompletePdf(Buffer.from('%PDF-1.7\nbody\n%%EOF')), true);
  assert.equal(isCompletePdf(Buffer.from('%PDF-1.7\nincomplete')), false);
  assert.equal(isCompletePdf(Buffer.from('plain text')), false);
});

test('optional opportunity URLs accept blank, HTTP, HTTPS and normalized domains', () => {
  assert.equal(validateOpportunityUrl(''), true);
  assert.equal(validateOpportunityUrl('http://example.com/apply'), true);
  assert.equal(validateOpportunityUrl('https://example.com/test'), true);
  assert.equal(normalizeOpportunityUrl('www.example.com/apply'), 'https://www.example.com/apply');
  assert.equal(validateOpportunityUrl('www.example.com/apply'), true);
  assert.equal(validateOpportunityUrl('ht!tp://bad'), false);
  assert.equal(validateOpportunityUrl('https://'), false);
});

test('URL validation reports exact URL fields and leaves venue names as normal text', () => {
  const errors=opportunityUrlFieldErrors({companyWebsite:'',officialTestLink:'not a URL',applicationLink:'https://apply.example.com',venue:'Auditorium A',selectionRounds:[{officialLink:'ftp://round.example.com'}]});
  assert.deepEqual(Object.keys(errors),['officialTestLink','selectionRounds.0.officialLink']);
  assert.match(errors.officialTestLink,/Official Coding Test Link/);
  assert.equal(opportunityUrlFieldErrors({venue:'ftp://meeting.example.com'}).venue,'Venue / Meeting Link must be a valid HTTP or HTTPS URL.');
});

test('document classification updates only the targeted document and rejects unsupported values', () => {
  const first = { id:'one', classification:'T&P Only', storageKey:'private-a.pdf' };
  const second = { id:'two', classification:'T&P Review / Publishable Information', storageKey:'private-b.pdf' };
  const changed = updateDocumentClassification(first, 'T&P Review / Publishable Information');
  assert.equal(changed?.classification, 'T&P Review / Publishable Information');
  assert.equal(first.classification, 'T&P Only');
  assert.equal(second.classification, 'T&P Review / Publishable Information');
  assert.equal(updateDocumentClassification(first, 'Public'), undefined);
});

test('document access stays within the recruiter owner or T&P institution scope', () => {
  const opportunity={id:'opp',tenantId:'school-a',recruiterId:'recruiter-a'};
  const document={opportunityId:'opp',tenantId:'school-a',recruiterId:'recruiter-a'};
  assert.equal(canAccessOpportunityDocument({id:'recruiter-a',tenantId:'school-a',role:'recruiter'},opportunity,document),true);
  assert.equal(canAccessOpportunityDocument({id:'recruiter-b',tenantId:'school-a',role:'recruiter'},opportunity,document),false);
  assert.equal(canAccessOpportunityDocument({id:'recruiter-a',tenantId:'school-b',role:'recruiter'},opportunity,document),false);
  assert.equal(canAccessOpportunityDocument({id:'tnp-a',tenantId:'school-a',role:'tnp'},opportunity,document),true);
  assert.equal(canAccessOpportunityDocument({id:'tnp-b',tenantId:'school-b',role:'tnp'},opportunity,document),false);
  assert.equal(canAccessOpportunityDocument({id:'student-a',tenantId:'school-a',role:'student'},opportunity,document),false);
  assert.equal(canAccessOpportunityDocument({id:'faculty-a',tenantId:'school-a',role:'faculty'},opportunity,document),false);
});

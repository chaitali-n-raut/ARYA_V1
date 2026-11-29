import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeResumeUploadResponse } from './resumeUploadContract';

const extracted = { fullName: null, email: null, phone: null, degree: null, institution: null, department: null, graduationYear: null, cgpa: null, attendance: null, backlogs: null, semesterGrades: [], technicalSkills: [], projects: [], certifications: [], internships: [], codingProblemsSolved: null, leetcodeSolved: null, codechefSolved: null, aptitudeScore: null, communicationScore: null };

test('normalizes the current nested backend upload response', () => {
  const result = normalizeResumeUploadResponse({ success: true, status: 'PARTIALLY_PARSED', resume: { ResumeUploaded: true, ResumeFileName: 'Neha_Joshi_Demo_Resume.pdf', ResumeUploadedAt: '2026-10-08T00:00:00.000Z', ResumeStorageKey: 'stored.pdf', ResumeLastParsedAt: '2026-10-08T00:00:00.000Z' }, extracted, warnings: ['partial'] });
  assert.equal(result.resume.ResumeFileName, 'Neha_Joshi_Demo_Resume.pdf');
  assert.equal(result.resume.ResumeUploaded, true);
  assert.equal(result.status, 'PARTIALLY_PARSED');
  assert.deepEqual(result.warnings, ['partial']);
});

test('normalizes a flat legacy successful response to the same frontend shape', () => {
  const result = normalizeResumeUploadResponse({ success: true, status: 'PARSED', ResumeUploaded: true, ResumeFileName: 'resume.txt', extracted });
  assert.equal(result.resume.ResumeFileName, 'resume.txt');
  assert.deepEqual(result.resume.ResumeStorageKey, undefined);
});

test('normalizes a legacy saved-student response with parsing status in its metadata', () => {
  const result = normalizeResumeUploadResponse({ student: { ResumeUploaded: true, ResumeFileName: 'resume.docx', ResumeParsingStatus: 'PARSED' }, extracted });
  assert.equal(result.status, 'PARSED');
  assert.equal(result.resume.ResumeFileName, 'resume.docx');
});

test('rejects successful responses with no confirmed resume metadata instead of leaking undefined into UI state', () => {
  assert.throws(() => normalizeResumeUploadResponse({ success: true, status: 'PARSED', extracted }), /did not confirm the stored filename/);
});

test('preserves a parsing failure as an uploaded resume result', () => {
  const result = normalizeResumeUploadResponse({ success: true, status: 'FAILED', resume: { ResumeUploaded: true, ResumeFileName: 'scanned.pdf' }, extracted, warnings: ['No readable text'] });
  assert.equal(result.resume.ResumeFileName, 'scanned.pdf');
  assert.equal(result.status, 'FAILED');
});

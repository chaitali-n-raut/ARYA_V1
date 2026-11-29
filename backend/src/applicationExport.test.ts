import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSubmittedApplicationsCsv } from './applicationExport';
import { registrationSpreadsheetColumns } from '../../src/services/registrationSpreadsheet';

const drive: any = {
  id: 'drive-a', companyName: 'Example Corp', role: 'Engineer', registrationQuestions: [
    { id: 'q-name', label: 'Full Name', type: 'short_answer', required: true },
    { id: 'q-email', label: 'Email Address', type: 'email', required: true },
    { id: 'q-long', label: 'Why this role?', type: 'long_answer', required: false },
  ],
};
const student: any = { Student_ID: 'S1', Full_Name: 'Aarav Student', Email: 'aarav@example.test', Phone: '123', Department: 'Engineering', Branch: 'Computer Science', Graduation_Year: 2027, CGPA: 9.1, Backlogs: 0, Attendance_Percentage: 92 };

test('registration spreadsheet deduplicates questions matching standard columns and retains other questions', () => {
  const columns = registrationSpreadsheetColumns(drive);
  assert.equal(columns.filter(column => column.label === 'Full Name').length, 0);
  assert.equal(columns.filter(column => column.label === 'Email Address').length, 0);
  assert.ok(columns.some(column => column.label === 'Email' && column.questionId === 'q-email'));
  assert.ok(columns.some(column => column.label === 'Student Name' && column.questionId === 'q-name'));
  assert.ok(columns.some(column => column.label === 'Why this role?' && column.questionId === 'q-long'));
});

test('CSV contains only selected-drive submissions and safely preserves submitted dynamic answers', () => {
  const submitted: any = { id: 'app-1', driveId: 'drive-a', studentId: 'S1', studentName: 'Aarav Student', companyName: 'Example Corp', role: 'Engineer', packageLPA: '12', appliedDate: '2026-11-29', appliedAt: '2026-11-29T10:00:00.000Z', status: 'Applied', stageNotes: '', registrationAnswers: { 'q-name': 'Aarav', 'q-email': '=HYPERLINK("https://example.test")', 'q-long': 'First line\nSecond line', 'q-legacy': 'Saved historical response' }, registrationQuestionsSnapshot: [...drive.registrationQuestions, { id: 'q-legacy', label: 'Question no longer on current form', type: 'short_answer', required: false }] };
  const otherDriveApplication = { ...submitted, id: 'app-2', driveId: 'drive-b', studentId: 'S2' };
  const result = buildSubmittedApplicationsCsv(drive, [submitted, otherDriveApplication], [student]);
  assert.equal(result.rowCount, 1);
  assert.match(result.csv, /^\uFEFF/);
  assert.match(result.filename, /_Registration_Responses\.csv$/);
  assert.ok(result.csv.includes(`'=HYPERLINK(""https://example.test"")`));
  assert.match(result.csv, /First line\nSecond line/);
  assert.match(result.csv, /Question no longer on current form/);
  assert.match(result.csv, /Saved historical response/);
  assert.doesNotMatch(result.csv, /app-2|S2/);
  assert.equal((result.csv.match(/"Email"/g) || []).length, 1);
});

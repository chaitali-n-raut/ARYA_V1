import test from 'node:test';
import assert from 'node:assert/strict';
import { checkDriveEligibility, sameBranch } from '../../src/services/branch';
import { validateRegistrationAnswers } from '../../src/services/driveRegistration';
import { buildSubmittedApplicationsCsv } from './applicationExport';
import { validateDrive } from './driveValidation';

const student = (patch: Record<string, unknown> = {}) => ({
  tenantId: 'school-a', Student_ID: 'S-1', Full_Name: 'Aarav Patil', Branch: 'Computer Engineering',
  Graduation_Year: 2027, CGPA: 8.2, Backlogs: 0, Attendance_Percentage: 91,
  Technical_Skills: ['TypeScript', 'React'], ...patch
});
const drive = (patch: Record<string, unknown> = {}) => ({
  tenantId: 'school-a', id: 'D-1', companyName: 'Example Co', role: 'Engineer',
  eligibility: { minCGPA: 7, maxBacklogs: 1, allowedBranches: ['Computer Engineering'], graduationYear: 2027, minAttendance: 80 },
  requiredSkills: ['TypeScript'], registrationQuestions: [], ...patch
});

test('accepts a complete matching profile and normalizes known branch aliases safely', () => {
  assert.equal(checkDriveEligibility(student(), drive()).eligible, true);
  assert.equal(sameBranch('CSE', 'Computer Science and Engineering'), true);
  assert.equal(sameBranch('Computer Engineering', 'Computer Science & Engineering'), true);
  assert.equal(sameBranch('Computer', 'Computer Science & Engineering'), false);
  assert.equal(sameBranch('Computer Engineering', 'Computer Science'), true);
});

test('missing or malformed mandatory values fail with a reason instead of passing', () => {
  const result = checkDriveEligibility(student({ CGPA: null, Backlogs: '', Branch: '', Graduation_Year: null, Attendance_Percentage: 'NaN', Technical_Skills: [] }), drive());
  assert.equal(result.eligible, false);
  assert.equal(result.reasons.length, 6);
  assert.match(result.reasons.join(' '), /CGPA is missing/);
  assert.match(result.reasons.join(' '), /Attendance is missing/);
  assert.match(result.reasons.join(' '), /Required skills are not recorded/);
});

test('reports simultaneous cutoff, department, year, backlog, attendance and skills failures', () => {
  const result = checkDriveEligibility(student({ CGPA: 6, Backlogs: 2, Branch: 'Civil Engineering', Graduation_Year: 2026, Attendance_Percentage: 70, Technical_Skills: ['Python'] }), drive());
  assert.equal(result.reasons.length, 6);
});

test('enforces each configured TEC cutoff and required skill independently', () => {
  const check = (patch: Record<string, unknown>, drivePatch: Record<string, unknown> = {}) => checkDriveEligibility(student(patch), drive(drivePatch));
  assert.match(check({ CGPA: 6.99 }).reasons.join(' '), /below required minimum 7/);
  assert.match(check({ Backlogs: 2 }).reasons.join(' '), /exceed maximum 1/);
  assert.match(check({ Graduation_Year: 2026 }).reasons.join(' '), /does not match required batch 2027/);
  assert.match(check({ Technical_Skills: ['React'] }).reasons.join(' '), /Required skills not recorded: TypeScript/);
  assert.equal(check({ Attendance_Percentage: 0 }, { eligibility: { ...drive().eligibility, minAttendance: null } }).eligible, true);
});

test('required skills match exact normalized names and keep Java separate from JavaScript', () => {
  const eligible = (required: string[], skills: string[]) => checkDriveEligibility(
    student({ Technical_Skills: skills }), drive({ requiredSkills: required })
  ).eligible;

  assert.equal(eligible(['Java'], ['JavaScript']), false);
  assert.equal(eligible(['JavaScript'], ['Java']), false);
  assert.equal(eligible(['Python'], ['Python']), true);
  assert.equal(eligible(['pYtHoN'], ['  PYTHON  ']), true);
  assert.equal(eligible(['React'], ['  react   .js ']), true);
  assert.equal(eligible(['Java'], ['Core   Java']), true);
  assert.equal(eligible(['SQL'], ['Structured Query Language']), true);
  assert.equal(eligible(['Java'], ['JavaScript Developer']), false);
  assert.equal(eligible(['React'], ['React Native Developer']), false);
});

test('all configured skills must match; a valid skill does not cover another required skill', () => {
  const result = checkDriveEligibility(
    student({ Technical_Skills: ['Python', 'JavaScript', 'SQL'] }),
    drive({ requiredSkills: ['Python', 'Java', 'SQL', 'React'] })
  );

  assert.equal(result.eligible, false);
  assert.deepEqual(result.reasons, ['Required skills not recorded: Java, React']);
});

test('validates required dynamic answers and rejects values outside configured choices', () => {
  const questions: any[] = [
    { id: 'email', label: 'Email', type: 'email', required: true },
    { id: 'choice', label: 'Track', type: 'dropdown', required: true, options: ['Platform', 'Data'] }
  ];
  assert.equal(Object.keys(validateRegistrationAnswers(questions, { email: 'bad', choice: 'Other' }).errors).length, 2);
  assert.deepEqual(validateRegistrationAnswers(questions, { email: 'student@example.com', choice: 'Data' }).errors, {});
});

test('drive validation rejects missing numeric cutoffs and malformed attendance', () => {
  const valid: any = { companyName: 'Example', role: 'Engineer', description: 'Role', location: 'Pune', packageLPA: '12 LPA', eligibility: { minCGPA: 0, maxBacklogs: 0, graduationYear: 2027, minAttendance: null }, registrationQuestions: [] };
  assert.equal(validateDrive({ ...valid, eligibility: { ...valid.eligibility, minCGPA: null } }), 'Minimum CGPA must be between 0 and 10.');
  assert.equal(validateDrive({ ...valid, eligibility: { ...valid.eligibility, maxBacklogs: '' } }), 'Maximum backlogs must be a non-negative integer.');
  assert.equal(validateDrive({ ...valid, eligibility: { ...valid.eligibility, minAttendance: '' } }), 'Minimum attendance must be between 0 and 100.');
  assert.equal(validateDrive(valid), null);
});

test('CSV includes submitted application only, escapes cells and neutralizes formulas', () => {
  const d: any = drive({ companyName: 'Acme, Inc', registrationQuestions: [{ id: 'q1', label: 'Answer', type: 'long_answer', required: false }] });
  const apps: any[] = [
    { id: 'a1', tenantId: 'school-a', driveId: 'D-1', studentId: 'S-1', status: 'Applied', appliedAt: '2026-01-01', registrationAnswers: { q1: '=1+1, "x"\nnext' } },
    { id: 'a2', tenantId: 'school-a', driveId: 'D-other', studentId: 'S-1', status: 'Applied' }
  ];
  const result = buildSubmittedApplicationsCsv(d, apps, [student() as any]);
  assert.equal(result.rowCount, 1);
  assert.equal(result.filename, 'Acme_Inc_Registration_Responses.csv');
  assert.match(result.csv, /'=1\+1, ""x""\nnext/);
});

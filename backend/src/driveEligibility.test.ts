import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluatePublishedOpportunityEligibility, evaluateStudentDriveEligibility, summarizeDriveEligibility } from './driveEligibility';

const drive: any = {
  tenantId: 'school-a',
  eligibility: { minCGPA: 7, maxBacklogs: 0, graduationYear: 2027, allowedBranches: ['Computer Science & Engineering'] },
  requiredSkills: ['Python', 'Java', 'SQL', 'React']
};

test('a bare Computer branch is resolved only when the linked institutional account confirms it', () => {
  const aarav = { tenantId: 'school-a', Student_ID: 'CSE1', Branch: 'Computer', Department: 'Computer', Graduation_Year: 2027, CGPA: 9.1, Backlogs: 0, Technical_Skills: ['Python', 'Java', 'SQL', 'React'] };
  assert.equal(evaluateStudentDriveEligibility(aarav, drive).eligible, false);
  assert.deepEqual(evaluateStudentDriveEligibility(aarav, drive, 'Computer Engineering'), { eligible: true, reasons: [] });
  assert.match(evaluateStudentDriveEligibility({ ...aarav, accountDepartment: 'Civil Engineering' }, drive).reasons[0], /Branch 'Computer' is not eligible/);
});

test('published opportunity and campus drive retain separate criteria with consistent verified branch resolution', () => {
  const aarav = { tenantId: 'school-a', Student_ID: 'CSE1', Branch: 'Computer', Department: 'Computer', Graduation_Year: 2027, CGPA: 9.1, Backlogs: 0, Technical_Skills: ['Python', 'Java', 'SQL', 'React'] };
  const opportunity = { minCGPA: 7, maxActiveBacklogs: 0, eligibleDepartments: ['Computer Engineering'], graduationYears: [2027], requiredSkills: ['Python', 'Java', 'SQL', 'React'] };
  const separateDrive = { eligibility: { minCGPA: 8, maxBacklogs: 0, graduationYear: 2027, allowedBranches: ['Data Science'] }, requiredSkills: ['Python'] };
  assert.deepEqual(evaluatePublishedOpportunityEligibility(aarav, opportunity, 'Computer Engineering', 'school-a'), { eligible: true, reasons: [] });
  assert.deepEqual(evaluateStudentDriveEligibility(aarav, separateDrive, 'Computer Engineering'), { eligible: false, reasons: ["Branch 'Computer' is not eligible for this drive"] });
});

test('campus drive and published opportunity use the same exact skill eligibility semantics', () => {
  const profile = { tenantId: 'school-a', Student_ID: 'S-JS', Branch: 'Computer Science and Engineering', Graduation_Year: 2027, CGPA: 9, Backlogs: 0, Technical_Skills: ['JavaScript', 'Python 3', 'React.js'] };
  const campusDrive = {
    tenantId: 'school-a',
    eligibility: { minCGPA: 7, maxBacklogs: 0, graduationYear: 2027, allowedBranches: ['Computer Science'] },
    requiredSkills: ['Java', 'Python', 'React']
  };
  const publishedOpportunity = {
    minCGPA: 7, maxActiveBacklogs: 0, eligibleDepartments: ['Computer Science'], graduationYears: [2027],
    requiredSkills: ['Java', 'Python', 'React']
  };

  const driveResult = evaluateStudentDriveEligibility(profile, campusDrive);
  const opportunityResult = evaluatePublishedOpportunityEligibility(profile, publishedOpportunity, undefined, 'school-a');
  assert.equal(driveResult.eligible, false);
  assert.deepEqual(driveResult.reasons, ['Required skills not recorded: Java']);
  assert.deepEqual(opportunityResult, driveResult);

  const validProfile = { ...profile, Technical_Skills: ['Core Java', ' python   3 ', 'ReactJS'] };
  assert.deepEqual(evaluateStudentDriveEligibility(validProfile, campusDrive), { eligible: true, reasons: [] });
  assert.deepEqual(evaluatePublishedOpportunityEligibility(validProfile, publishedOpportunity, undefined, 'school-a'), { eligible: true, reasons: [] });
});

test('backend eligibility summary evaluates persisted students and gives exact reasons', () => {
  const students = [
    { tenantId: 'school-a', Student_ID: 'S-1', Branch: 'Computer Engineering', Graduation_Year: 2027, CGPA: 9.1, Backlogs: 0, Technical_Skills: ['Python', 'Java', 'SQL', 'React'] },
    { tenantId: 'school-a', Student_ID: 'S-2', Branch: 'Computer', Graduation_Year: 2027, CGPA: 9.1, Backlogs: 0, Technical_Skills: ['Python', 'Java', 'SQL', 'React'] },
    { tenantId: 'school-a', Student_ID: 'S-3', Branch: 'Computer Engineering', Graduation_Year: 2027, CGPA: 6.9, Backlogs: 0, Technical_Skills: ['Python', 'Java', 'SQL', 'React'] }
  ];
  const result = summarizeDriveEligibility(drive, students, [
    { tenantId: 'school-a', studentId: 'S-2', role: 'student', active: true, department: 'Computer Engineering' }
  ]);
  assert.equal(result.eligibilityTotal, 3);
  assert.equal(result.eligibilityCount, 2);
  assert.deepEqual(result.eligibilityResults['S-1'], { eligible: true, reasons: [] });
  assert.deepEqual(result.eligibilityResults['S-2'], { eligible: true, reasons: [] });
  assert.match(result.eligibilityResults['S-3'].reasons[0], /below required minimum/);
});

test('unknown required student data is reported as a failed eligibility result', () => {
  const result = summarizeDriveEligibility(drive, [{ tenantId: 'school-a', Student_ID: 'S-4', Branch: 'Computer Engineering' }]);
  assert.equal(result.eligibilityCount, 0);
  assert.ok(result.eligibilityResults['S-4'].reasons.some(reason => /CGPA is missing/.test(reason)));
  assert.ok(result.eligibilityResults['S-4'].reasons.some(reason => /Graduation year is not recorded/.test(reason)));
  assert.ok(result.eligibilityResults['S-4'].reasons.some(reason => /Required skills are not recorded/.test(reason)));
});

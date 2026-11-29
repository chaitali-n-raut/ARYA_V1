import { checkDriveEligibility } from './branch';

export type DriveEligibilityResult = { eligible: boolean; reasons: string[] };

export function evaluateStudentDriveEligibility(student: any, drive: any, accountDepartment?: string): DriveEligibilityResult {
  return checkDriveEligibility({ ...student, accountDepartment }, drive);
}

/** Apply only the criteria present in the recruiter opportunity's student-visible publication. */
export function evaluatePublishedOpportunityEligibility(student: any, opportunity: any, accountDepartment?: string, tenantId?: string): DriveEligibilityResult {
  return evaluateStudentDriveEligibility(student, {
    tenantId,
    eligibility: {
      minCGPA: opportunity.minCGPA,
      maxBacklogs: opportunity.maxActiveBacklogs,
      allowedBranches: opportunity.eligibleDepartments,
      graduationYears: opportunity.graduationYears,
      minAttendance: opportunity.minAttendance
    },
    requiredSkills: opportunity.requiredSkills
  }, accountDepartment);
}

/** Build an institution-scoped eligibility map from persisted student rows on the backend. */
export function summarizeDriveEligibility(drive: any, students: any[], users: any[] = []): {
  eligibilityCount: number;
  eligibilityTotal: number;
  eligibilityResults: Record<string, DriveEligibilityResult>;
} {
  const eligibilityResults: Record<string, DriveEligibilityResult> = {};
  for (const student of students) {
    const user = users.find((candidate: any) => candidate.role === 'student' && candidate.active !== false && candidate.tenantId === student.tenantId && String(candidate.studentId || '').toUpperCase() === String(student.Student_ID).toUpperCase());
    eligibilityResults[String(student.Student_ID).toUpperCase()] = evaluateStudentDriveEligibility(student, drive, user?.department);
  }
  return {
    eligibilityCount: Object.values(eligibilityResults).filter(result => result.eligible).length,
    eligibilityTotal: students.length,
    eligibilityResults
  };
}

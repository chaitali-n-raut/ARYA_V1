export type UserRole = 'student' | 'faculty' | 'tnp' | 'recruiter';


export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  password?: string;
  avatar?: string;
  department?: string;
  studentId?: string; // Links to StudentRecord.Student_ID
  designation?: string;
  organization?: string;
  phone?: string;
  industry?: string;
  companyWebsite?: string;
  createdAt?: string;
  registrationSource?: string;
  isAuthenticated?: boolean;
  /** Recruiters only: drives the T&P office has assigned to this account */
  driveIds?: string[];
  /** false = account disabled by the T&P office */
  active?: boolean;
  shortlistCount?: number;
}

export interface StudentRecord {
  Student_ID: string;
  Full_Name: string;
  Email: string;
  Phone: string;
  College: string;
  Department: string;
  Branch: string;
  Year: number;
  Section: string;
  Graduation_Year: number;
  CGPA: number;
  Attendance_Percentage: number;
  Backlogs: number;
  Degree?: string;
  /** Only semester results actually recorded by the student or an authorized import. */
  Semester_Grades?: SemesterGradeRecord[];
  Current_Semester?: number | null;
  Technical_Skills: string[];
  Certifications: string[];
  Internships: string[];
  Projects: string[];
  Coding_Activity: {
    platform: string;
    problemsSolved: number;
    contestRating: number;
    leetcodeSolved?: number;
    leetcodeRating?: number;
    codechefSolved?: number;
    codechefRating?: number;
    profileUrl?: string;
  };
  Aptitude_Score: number; // 0 - 100 scale (default 0)
  Communication_Score: number; // 0 - 10 scale (default 0)
  Class_Teacher: string;
  Mentor: string;
  Location: string;
  Target_Role?: string;
  Bio?: string;
  Mentorship_Notes?: string[];
  UpdatedAt?: string;
  isProfileCompleted?: boolean;
  ResumeUploaded?: boolean;
  ResumeFileName?: string;
  ResumeUploadedAt?: string;
  /** Server-generated reference to a locally stored file; never a client path. */
  ResumeStorageKey?: string;
  ResumeParsingStatus?: 'NOT_PARSED' | 'PARSED' | 'PARTIALLY_PARSED' | 'FAILED';
  ResumeLastParsedAt?: string;
  ResumeFieldSources?: Record<string, 'resume' | 'manual'>;
  ResumeFieldEvidence?: Record<string, ResumeEvidence>;
  ProjectsDetailed?: ResumeProjectRecord[];
  InternshipsDetailed?: ResumeInternshipRecord[];
  CertificationsDetailed?: ResumeCertificationRecord[];
  AchievementsDetailed?: ResumeAchievementRecord[];
  ResumeActivities?: Partial<Record<ResumeActivityCategory,ResumeActivityRecord[]>>;
  Achievements?: string[];
  SkillGroups?: Record<string, string[]>;
  CompetitiveProfiles?: CompetitiveProfileRecord[];
  /** Current resume library. Legacy Resume* fields remain for old records and integrations. */
  Resumes?: StudentResume[];
  /** Which CSV import batch created this record (undefined = self-registered / legacy) */
  Import_Batch_ID?: string;
  /** Optional: mentor's email, used for exact mentor matching */
  Mentor_Email?: string;
}

export interface StudentResume {
  resumeId: string;
  fileName: string;
  storageKey: string;
  uploadedAt: string;
  parsingStatus: 'NOT_PARSED' | 'PARSED' | 'PARTIALLY_PARSED' | 'FAILED';
  lastParsedAt?: string;
  label: string;
  targetRole?: string;
  skillsSummary?: string;
  isDefault: boolean;
}

export interface SemesterGradeRecord {
  semester: number;
  sgpa: number;
}

export interface ResumeEvidence {
  value: unknown;
  sourceText: string;
  section: string;
  confidence: number;
  method: 'pattern' | 'section_parser' | 'model_assisted';
  needsReview: boolean;
}
export interface ResumeDescription {
  text: string;
  method: 'gemini' | 'rule_based_fallback';
  model?: string;
  sourceFacts: string[];
}
export interface ResumeProjectRecord {
  title: string | null; category: string | null; problem: string | null; objective: string | null;
  technologies: string[]; tools: string[]; features: string[]; implementation: string[];
  contribution: string | null; outcomes: string[]; description: ResumeDescription; evidence: ResumeEvidence[];
}
export interface ResumeInternshipRecord {
  company: string | null; role: string | null; duration: string | null; startDate: string | null; endDate: string | null;
  context?: string | null; year?: number | null; experienceType?: string;
  domain?: string | null; technologies: string[]; responsibilities: string[]; workPerformed: string[]; projects?: string[]; contributions?: string[]; achievements: string[];
  description: ResumeDescription; evidence: ResumeEvidence[];
}
export interface ResumeCertificationRecord {
  name: string; issuer: string | null; issueDate: string | null; expirationDate: string | null; credentialId: string | null; credentialUrl: string | null; evidence: ResumeEvidence[];
  domain?: string | null; skillsCovered?: string[]; description?: ResumeDescription;
}
export type ResumeActivityCategory='professional_experience'|'workshops_training'|'positions_of_responsibility'|'publications_research'|'extracurricular'|'competitions';
export interface ResumeActivityRecord {
  category: ResumeActivityCategory; title: string; organization: string | null; role: string | null;
  startDate: string | null; endDate: string | null; duration: string | null;
  details: string[]; technologies: string[]; outcomes: string[];
  description: ResumeDescription; evidence: ResumeEvidence[];
}
export interface ResumeAchievementRecord {
  title: string; organization: string | null; event: string | null; date: string | null;
  recognition: string | null; category: string | null; details: string[];
  description: ResumeDescription; evidence: ResumeEvidence[];
}
export interface CompetitiveProfileRecord {
  platform: string; problemsSolved: number | null; contestRating: number | null; stars: number | null; profileUrl: string | null; evidence: ResumeEvidence[];
}

export interface ExtractedResumeData {
  fullName: string | null;
  email: string | null;
  phone: string | null;
  degree: string | null;
  institution: string | null;
  department: string | null;
  graduationYear: number | null;
  cgpa: number | null;
  attendance: number | null;
  backlogs: number | null;
  semesterGrades: SemesterGradeRecord[];
  technicalSkills: string[];
  certifications: string[];
  projects: string[];
  internships: string[];
  codingProblemsSolved: number | null;
  leetcodeSolved: number | null;
  leetcodeRating?: number | null;
  codechefSolved: number | null;
  codechefRating?: number | null;
  aptitudeScore: number | null;
  communicationScore: number | null;
  location?: string | null;
  skillGroups?: Record<string, string[]>;
  projectsDetailed?: ResumeProjectRecord[];
  internshipsDetailed?: ResumeInternshipRecord[];
  certificationsDetailed?: ResumeCertificationRecord[];
  achievements?: string[];
  achievementsDetailed?: ResumeAchievementRecord[];
  resumeActivities?: ResumeActivityRecord[];
  sectionDiagnostics?: Record<string,{status:'not_detected'|'records_found'|'present_no_records'|'extraction_failed';recordCount:number}>;
  competitiveProfiles?: CompetitiveProfileRecord[];
  evidence?: Record<string, ResumeEvidence>;
  generation?: { provider: 'gemini' | 'rule_based_fallback'; enabled: boolean; model?: string; notice: string };
  extraction?: { method: string; pages?: number; warnings: string[] };
}

export interface DimensionScore {
  name: string;
  score: number; // 0 - 100
  weight: number; // 0.0 - 1.0
  weightedScore: number;
  status: 'excellent' | 'good' | 'moderate' | 'needs_improvement';
  description: string;
}

export interface XAIFactor {
  name: string;
  impact: 'positive' | 'negative' | 'neutral';
  detail: string;
  actionableAdvice: string;
}

export interface ReadinessEvaluation {
  overallScore: number; // 0 - 100
  tier: 'High Placement Readiness' | 'Moderate Readiness' | 'Early Stage' | 'Critical Intervention';
  tierColor: string;
  dimensions: DimensionScore[];
  positiveFactors: XAIFactor[];
  negativeFactors: XAIFactor[];
  explainabilitySummary: string;
  isDemo: boolean;
}

export interface CareerPathRecommendation {
  id: string;
  title: string;
  category: string;
  matchScore: number; // 0 - 100
  salaryRange: string;
  growthOutlook: string;
  requiredSkills: string[];
  studentMatchingSkills: string[];
  studentMissingSkills: string[];
  overview: string;
  typicalEmployers: string[];
}

export interface SkillGapItem {
  skill: string;
  category: 'Technical' | 'Soft Skill' | 'Domain' | 'Tooling';
  importance: 'High' | 'Medium' | 'Low';
  currentProficiency: 'None' | 'Beginner' | 'Intermediate' | 'Proficient';
  targetProficiency: 'Intermediate' | 'Proficient' | 'Advanced';
  suggestedAction: string;
  estimatedWeeks: number;
}

export interface RoadmapMilestone {
  id: string;
  weekRange: string;
  title: string;
  description: string;
  skillsCovered: string[];
  actionItems: { id: string; text: string; completed: boolean }[];
  status: 'completed' | 'in_progress' | 'upcoming';
}

export interface PlacementDrive {
  id: string;
  companyName: string;
  logoText: string;
  role: string;
  packageLPA: string;
  jobType: 'Full-time' | 'Internship + PPO' | 'Specialist';
  location: string;
  driveDate: string;
  applicationDeadline: string;
  registrationStart?: string;
  eligibility: {
    minCGPA: number;
    maxBacklogs: number;
    allowedBranches: string[];
    graduationYear: number;
    minAttendance?: number | null;
  };
  requiredSkills: string[];
  selectionProcess?: string[];
  description: string;
  totalOpenings: number;
  status?: 'Active' | 'Upcoming' | 'Closed';
  bondDetails?: string;
  createdBy?: string;
  createdAt?: string;
  contactEmail?: string;
  /** Extra free-text eligibility criteria shown to students */
  eligibilityNotes?: string;
  registrationFormTitle?: string;
  registrationInstructions?: string;
  registrationQuestions?: RegistrationQuestion[];
  requireResume?: boolean;
  requiredDocuments?: string[];
  /** Draft (false) drives are invisible to students */
  published: boolean;
  publishedAt?: string;
  /** Server-calculated eligibility for the signed-in student. */
  studentEligibility?: { eligible: boolean; reasons: string[] };
  /** T&P-only server-calculated drive cohort summary. */
  eligibilityCount?: number;
  eligibilityResults?: Record<string, { eligible: boolean; reasons: string[] }>;
  /** @deprecated legacy flag, no demo data is shipped any more */
  isDemo?: boolean;
}

export type RegistrationQuestionType = 'short_answer'|'long_answer'|'email'|'phone'|'number'|'dropdown'|'single_choice'|'multiple_choice'|'checkbox'|'date';
export interface RegistrationQuestion { id:string; label:string; type:RegistrationQuestionType; required:boolean; options?:string[]; }

export type ApplicationStatus =
  | 'Applied'
  | 'Under Review'
  | 'Shortlisted'
  | 'Interview'
  | 'Selected'
  | 'Rejected'
  | 'Waitlisted';

export const APPLICATION_STATUSES: ApplicationStatus[] = [
  'Applied',
  'Under Review',
  'Shortlisted',
  'Interview',
  'Selected',
  'Rejected'
];

export interface JobApplication {
  id: string;
  driveId: string;
  studentId: string;
  studentName?: string;
  companyName: string;
  role: string;
  packageLPA: string;
  appliedDate: string; // YYYY-MM-DD
  appliedAt?: string; // full ISO timestamp
  updatedAt?: string;
  status: ApplicationStatus;
  stageNotes: string;
  resumeFileName?: string;
  resumeId?: string;
  resumeLabelSnapshot?: string;
  resumeTargetRoleSnapshot?: string;
  resumeFileNameSnapshot?: string;
  resumeStorageKeySnapshot?: string;
  registrationAnswers?: Record<string,unknown>;
  registrationQuestionsSnapshot?: RegistrationQuestion[];
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  timestamp: string;
  type: 'alert' | 'drive' | 'roadmap' | 'mentor' | 'agentic';
  read: boolean;
  actionUrl?: string;
  /** If set, only this student sees the notification. Unset = broadcast. */
  studentId?: string;
}

export interface ImportPreviewRow {
  rowNumber: number;
  studentId: string;
  fullName: string;
  email: string;
  cgpa: number;
  attendance: number;
  backlogs: number;
  branch: string;
  status: 'valid' | 'warning' | 'error' | 'duplicate';
  messages: string[];
  rawRecord: Partial<StudentRecord>;
}

export interface ImportSummary {
  totalRows: number;
  validCount: number;
  warningCount: number;
  errorCount: number;
  /** Rows whose Student_ID already exists in the system (skipped, never overwritten) */
  duplicateCount: number;
  importedCount: number;
}

export interface ImportBatch {
  id: string; // e.g. BATCH-001
  label: string; // e.g. Import Batch 001
  fileName: string;
  uploadedAt: string;
  uploadedById: string;
  uploadedByName: string;
  recordCount: number; // students actually stored from this file
  skippedCount: number; // duplicates / invalid rows not stored
}

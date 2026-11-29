export type CareerSkillImportance = 'required' | 'important';
export type CareerEvidenceSource = 'profile_skill' | 'project' | 'internship' | 'certification' | 'resume';
export type CareerEvidenceDomain = 'technicalSkills' | 'projects' | 'internships' | 'certifications' | 'academicBackground';

export interface CanonicalSkillDefinition {
  id: string;
  name: string;
  aliases: readonly string[];
  /** Skills that are useful prerequisites before learning this skill. */
  prerequisites?: readonly string[];
}

export interface CareerSkillMapping {
  /** A single skill or an explicit alternative group (for example, any cloud provider). */
  skillIds: readonly string[];
  label?: string;
  importance: CareerSkillImportance;
  weight: number;
}

export interface CareerAcademicMapping {
  field: 'degree' | 'branch';
  values: readonly string[];
  label: string;
  importance: CareerSkillImportance;
  weight: number;
}

export interface CareerDefinition {
  id: string;
  title: string;
  category: string;
  overview: string;
  catalogueVersion: string;
  skillMappings: readonly CareerSkillMapping[];
  /** Empty unless the degree/branch relationship has been explicitly curated. */
  academicMappings: readonly CareerAcademicMapping[];
}

export interface CareerCatalogue {
  version: string;
  skills: readonly CanonicalSkillDefinition[];
  careers: readonly CareerDefinition[];
}

/** Local adapter keeps this module independent of the shared StudentRecord contract. */
export interface CareerGuidanceProfile {
  technicalSkills?: readonly string[];
  skillGroups?: Readonly<Record<string, readonly string[]>>;
  projects?: readonly string[];
  projectsDetailed?: readonly CareerProjectEvidence[];
  internships?: readonly string[];
  internshipsDetailed?: readonly CareerInternshipEvidence[];
  certifications?: readonly string[];
  certificationsDetailed?: readonly CareerCertificationEvidence[];
  degree?: string | null;
  branch?: string | null;
  isProfileCompleted?: boolean;
  profileCompleteness?: Partial<Record<CareerEvidenceDomain, boolean>>;
  ResumeFieldEvidence?: Readonly<Record<string, CareerResumeEvidence | readonly CareerResumeEvidence[] | undefined>>;
}

export interface CareerResumeEvidence {
  value?: unknown;
  confidence?: number;
  needsReview?: boolean;
  sourceText?: string;
  section?: string;
}

export interface CareerProjectEvidence {
  id?: string;
  title?: string | null;
  technologies?: readonly string[];
  tools?: readonly string[];
  evidence?: readonly CareerResumeEvidence[];
}

export interface CareerInternshipEvidence {
  id?: string;
  company?: string | null;
  role?: string | null;
  technologies?: readonly string[];
  evidence?: readonly CareerResumeEvidence[];
}

export interface CareerCertificationEvidence {
  id?: string;
  name?: string;
  skillsCovered?: readonly string[];
  evidence?: readonly CareerResumeEvidence[];
}

export interface CareerSkillEvidence {
  source: CareerEvidenceSource;
  label: string;
  confidence?: number;
  needsReview?: boolean;
}

export interface MatchedCareerSkill {
  skillId: string;
  name: string;
  importance: CareerSkillImportance;
  evidence: readonly CareerSkillEvidence[];
  /** Weighted record-support score for this skill; not proficiency or mastery. */
  evidenceScore: number;
}

export interface CareerSkillGap {
  label: string;
  skillIds: readonly string[];
  weight: number;
  status: 'matched' | 'missing' | 'unassessed';
}

export interface CareerSupportingRecord {
  id: string;
  title: string;
  matchedSkillIds: readonly string[];
  confidence?: number;
  needsReview?: boolean;
}

export interface CareerAcademicSignal {
  field: CareerAcademicMapping['field'];
  label: string;
  status: 'matched' | 'missing' | 'unassessed';
}

export interface CareerRecommendation {
  careerId: string;
  title: string;
  category: string;
  overview: string;
  catalogueVersion: string;
  /** Null means no career requirements could be assessed from the supplied profile. */
  matchScore: number | null;
  scoreMeaning: 'weighted evidence-supported catalogue coverage; not a placement or hiring probability, proficiency rating, or guarantee';
  matchedSkills: readonly MatchedCareerSkill[];
  missingRequiredSkills: readonly CareerSkillGap[];
  unassessedRequiredSkills: readonly CareerSkillGap[];
  importantSkills: readonly CareerSkillGap[];
  supportingProjects: readonly CareerSupportingRecord[];
  supportingInternships: readonly CareerSupportingRecord[];
  supportingCertifications: readonly CareerSupportingRecord[];
  academicSignals: readonly CareerAcademicSignal[];
  prerequisiteGaps: readonly { skillId: string; skillName: string; missingPrerequisiteIds: readonly string[] }[];
  evidenceCompleteness: { scorePercent: number; knownDomains: readonly CareerEvidenceDomain[]; unknownDomains: readonly CareerEvidenceDomain[] };
  assessedWeight: number;
  catalogueWeight: number;
  explanation: string;
}


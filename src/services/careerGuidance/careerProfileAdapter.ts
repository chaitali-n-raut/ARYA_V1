import type { CareerGuidanceProfile, CareerResumeEvidence } from './careerMatching.types';
import { CAREER_CATALOGUE } from './careerCatalogue';
import { resolveCareerSkillId } from './careerMatching';

/** Narrow read-only view of the already-loaded student profile. */
export interface CareerStudentSource {
  Technical_Skills?: readonly string[];
  SkillGroups?: Readonly<Record<string, readonly string[]>>;
  Projects?: readonly string[];
  Internships?: readonly string[];
  Certifications?: readonly string[];
  ProjectsDetailed?: readonly { id?: string; title?: string | null; technologies?: readonly string[]; tools?: readonly string[]; evidence?: readonly CareerResumeEvidence[] }[];
  InternshipsDetailed?: readonly { id?: string; company?: string | null; role?: string | null; technologies?: readonly string[]; evidence?: readonly CareerResumeEvidence[] }[];
  CertificationsDetailed?: readonly { id?: string; name?: string; skillsCovered?: readonly string[]; evidence?: readonly CareerResumeEvidence[] }[];
  Degree?: string | null;
  Branch?: string | null;
  isProfileCompleted?: boolean;
  ResumeFieldEvidence?: Readonly<Record<string, CareerResumeEvidence | undefined>>;
}

/** Maps explicit structured profile evidence only; it never mines narrative descriptions. */
export function toCareerGuidanceProfile(student: CareerStudentSource): CareerGuidanceProfile {
  const resumeSkillEvidence = student.ResumeFieldEvidence?.Technical_Skills;
  const resumeSkillLabels = splitSkillValues(resumeSkillEvidence?.value);
  const resumeIds = new Set(resumeSkillLabels.map(label => resolveCareerSkillId(label)).filter((id): id is string => !!id));
  const listedSkills = [...(student.Technical_Skills || []), ...Object.values(student.SkillGroups || {}).flat()];
  const uniqueListedSkills = new Map<string, string>();
  for (const label of listedSkills) {
    const id = resolveCareerSkillId(label);
    const key = id || label.trim().toLocaleLowerCase();
    // When a resume carries the same canonical skill, keep its confidence/review metadata once.
    if (key && id && resumeIds.has(id)) continue;
    if (key && !uniqueListedSkills.has(key)) uniqueListedSkills.set(key, label);
  }
  return {
    technicalSkills: [...uniqueListedSkills.values()],
    projects: student.Projects,
    projectsDetailed: student.ProjectsDetailed,
    internships: student.Internships,
    internshipsDetailed: student.InternshipsDetailed,
    certifications: student.Certifications,
    certificationsDetailed: student.CertificationsDetailed?.map(certification => ({
      ...certification,
      // Resume-derived skill lists can be generated from the certificate heading alone.
      // Only retain those associations when the source quote supports them outside its title.
      skillsCovered: (certification.skillsCovered || []).filter(skill => certificationSkillHasIndependentEvidence(certification.name, skill, certification.evidence)),
    })),
    degree: student.Degree,
    branch: student.Branch,
    isProfileCompleted: student.isProfileCompleted,
    ResumeFieldEvidence: resumeSkillEvidence ? { Technical_Skills: resumeSkillEvidence } : undefined,
  };
}

function certificationSkillHasIndependentEvidence(name: string | undefined, skill: string, evidence: readonly CareerResumeEvidence[] | undefined): boolean {
  if (!evidence?.length) return true; // A populated skillsCovered field without resume provenance is structured input.
  const canonicalId = resolveCareerSkillId(skill);
  const canonical = CAREER_CATALOGUE.skills.find(item => item.id === canonicalId);
  const terms = canonical ? [canonical.name, ...canonical.aliases] : [skill];
  return evidence.some(item => {
    if (!item.sourceText?.trim()) return false;
    const source = name?.trim()
      ? item.sourceText.replace(new RegExp(escapeRegExp(name.trim()), 'gi'), ' ')
      : item.sourceText;
    return terms.some(term => new RegExp(`(?<![A-Za-z0-9])${escapeRegExp(term)}(?![A-Za-z0-9])`, 'i').test(source));
  });
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function splitSkillValues(value: unknown): string[] {
  if (typeof value === 'string') return value.split(/[\n,;|]/).map(item => item.trim()).filter(Boolean);
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string')
    .flatMap(item => item.split(/[\n,;|]/).map(part => part.trim()).filter(Boolean));
}

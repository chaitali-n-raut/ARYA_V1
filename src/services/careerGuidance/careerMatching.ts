import { CAREER_CATALOGUE } from './careerCatalogue';
import {
  CareerAcademicSignal, CareerCatalogue, CareerDefinition, CareerEvidenceDomain, CareerEvidenceSource,
  CareerGuidanceProfile, CareerRecommendation, CareerResumeEvidence, CareerSkillEvidence,
  CareerSkillGap, CareerSupportingRecord, MatchedCareerSkill,
} from './careerMatching.types';

const DOMAINS: readonly CareerEvidenceDomain[] = ['technicalSkills', 'projects', 'internships', 'certifications', 'academicBackground'];
const SOURCE_STRENGTH: Readonly<Record<CareerEvidenceSource, number>> = {
  profile_skill: 0.45,
  project: 0.78,
  internship: 0.82,
  certification: 0.68,
  resume: 0.5,
};
const SCORE_MEANING = 'weighted evidence-supported catalogue coverage; not a placement or hiring probability, proficiency rating, or guarantee' as const;

function normalizeToken(value: string): string {
  return value.normalize('NFKC').toLocaleLowerCase().replace(/[^a-z0-9]/g, '');
}

function careerSkillIndex(catalogue: CareerCatalogue): { byId: Map<string, CareerCatalogue['skills'][number]>; aliases: Map<string, string> } {
  const byId = new Map(catalogue.skills.map(skill => [skill.id, skill]));
  const candidates = new Map<string, Set<string>>();
  for (const skill of catalogue.skills) {
    for (const label of [skill.id, skill.name, ...skill.aliases]) {
      const key = normalizeToken(label);
      if (!key) continue;
      const ids = candidates.get(key) || new Set<string>();
      ids.add(skill.id);
      candidates.set(key, ids);
    }
  }
  // A conflicting alias is deliberately left unmapped instead of guessing.
  const aliases = new Map<string, string>();
  for (const [alias, ids] of candidates) if (ids.size === 1) aliases.set(alias, [...ids][0]);
  return { byId, aliases };
}

export function resolveCareerSkillId(label: string, catalogue: CareerCatalogue = CAREER_CATALOGUE): string | undefined {
  const index = careerSkillIndex(catalogue);
  return index.byId.has(label) ? label : index.aliases.get(normalizeToken(label));
}

export function validateCareerCatalogue(catalogue: CareerCatalogue): string[] {
  const errors: string[] = [];
  const skills = new Map(catalogue.skills.map(skill => [skill.id, skill]));
  if (!catalogue.version.trim()) errors.push('Catalogue version is required.');
  if (skills.size !== catalogue.skills.length) errors.push('Canonical skill IDs must be unique.');
  const careers = new Set<string>();
  for (const skill of catalogue.skills) {
    for (const prerequisite of skill.prerequisites || []) if (!skills.has(prerequisite)) errors.push(`${skill.id} has unknown prerequisite ${prerequisite}.`);
  }
  for (const career of catalogue.careers) {
    if (careers.has(career.id)) errors.push(`Duplicate career ID ${career.id}.`);
    careers.add(career.id);
    if (!career.catalogueVersion.trim()) errors.push(`${career.id} has no catalogue version.`);
    for (const mapping of career.skillMappings) {
      if (!Number.isFinite(mapping.weight) || mapping.weight <= 0) errors.push(`${career.id} has an invalid weight.`);
      if (mapping.skillIds.length === 0) errors.push(`${career.id} has an empty skill mapping.`);
      for (const skillId of mapping.skillIds) if (!skills.has(skillId)) errors.push(`${career.id} references unknown skill ${skillId}.`);
    }
    for (const mapping of career.academicMappings) if (!Number.isFinite(mapping.weight) || mapping.weight <= 0 || mapping.values.length === 0) errors.push(`${career.id} has an invalid academic mapping.`);
  }
  return errors;
}

function confidenceOf(evidence: readonly CareerResumeEvidence[] | undefined): number | undefined {
  const values = (evidence || []).map(item => item.confidence).filter((value): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1);
  return values.length ? Math.max(...values) : undefined;
}

function needsReview(evidence: readonly CareerResumeEvidence[] | undefined): boolean | undefined {
  if (!evidence?.length) return undefined;
  if (evidence.some(item => item.needsReview === true || (typeof item.confidence === 'number' && item.confidence < 0.9))) return true;
  if (evidence.every(item => item.needsReview === false && typeof item.confidence === 'number' && item.confidence >= 0.9)) return false;
  return undefined;
}

function evidenceScore(item: CareerSkillEvidence): number {
  const base = SOURCE_STRENGTH[item.source];
  if (item.confidence === undefined) return base;
  const confidence = Math.max(0, Math.min(1, item.confidence));
  if (item.needsReview) return base * confidence * 0.35;
  return base * (0.65 + 0.35 * confidence);
}

function combinedEvidenceScore(items: readonly CareerSkillEvidence[]): number {
  const distinct = new Map<string, CareerSkillEvidence>();
  for (const item of items) distinct.set(`${item.source}|${item.label}|${item.confidence ?? ''}|${item.needsReview ?? ''}`, item);
  const remaining = [...distinct.values()].reduce((product, item) => product * (1 - evidenceScore(item)), 1);
  return Math.round(Math.min(0.95, 1 - remaining) * 100);
}

function asStringList(value: unknown): string[] {
  if (typeof value === 'string') return value.split(/[\n,;|]/).map(item => item.trim()).filter(Boolean);
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string').flatMap(item => item.split(/[\n,;|]/).map(part => part.trim()).filter(Boolean));
}

function resumeEntries(profile: CareerGuidanceProfile): CareerResumeEvidence[] {
  const value = profile.ResumeFieldEvidence?.Technical_Skills;
  return (Array.isArray(value) ? value : value ? [value] : []) as CareerResumeEvidence[];
}

function domainCompleteness(profile: CareerGuidanceProfile): CareerRecommendation['evidenceCompleteness'] {
  const inferred: Record<CareerEvidenceDomain, boolean> = {
    technicalSkills: !!profile.technicalSkills?.length || Object.values(profile.skillGroups || {}).some(values => values.length > 0) || resumeEntries(profile).length > 0,
    projects: !!profile.projects?.length || !!profile.projectsDetailed?.length,
    internships: !!profile.internships?.length || !!profile.internshipsDetailed?.length,
    certifications: !!profile.certifications?.length || !!profile.certificationsDetailed?.length,
    academicBackground: !!profile.degree?.trim() || !!profile.branch?.trim(),
  };
  const known = DOMAINS.filter(domain => profile.profileCompleteness?.[domain] ?? (profile.isProfileCompleted === true || inferred[domain]));
  const unknown = DOMAINS.filter(domain => !known.includes(domain));
  return { scorePercent: Math.round(known.length / DOMAINS.length * 100), knownDomains: known, unknownDomains: unknown };
}

function careerProfileSkills(profile: CareerGuidanceProfile, catalogue: CareerCatalogue) {
  const { aliases } = careerSkillIndex(catalogue);
  const evidence = new Map<string, CareerSkillEvidence[]>();
  const add = (label: string, source: CareerEvidenceSource, sourceLabel: string, metadata?: readonly CareerResumeEvidence[]) => {
    const skillId = aliases.get(normalizeToken(label));
    if (!skillId) return;
    const confidence = confidenceOf(metadata);
    const review = needsReview(metadata);
    const record: CareerSkillEvidence = { source, label: sourceLabel, ...(confidence === undefined ? {} : { confidence }), ...(review === undefined ? {} : { needsReview: review }) };
    const found = evidence.get(skillId) || [];
    found.push(record);
    evidence.set(skillId, found);
  };

  const profileSkillIds = new Set<string>();
  for (const skill of [...(profile.technicalSkills || []), ...Object.values(profile.skillGroups || {}).flat()]) {
    const skillId = aliases.get(normalizeToken(skill));
    if (skillId) profileSkillIds.add(skillId);
  }
  for (const skillId of [...profileSkillIds].sort()) add(skillId, 'profile_skill', `Listed skill: ${catalogue.skills.find(skill => skill.id === skillId)?.name || skillId}`);

  for (const [index, project] of (profile.projectsDetailed || []).entries()) {
    const title = project.title?.trim() || `Project ${index + 1}`;
    const metadata = project.evidence;
    for (const skill of [...(project.technologies || []), ...(project.tools || [])]) add(skill, 'project', `Project: ${title}`, metadata);
  }
  for (const [index, internship] of (profile.internshipsDetailed || []).entries()) {
    const title = [internship.role, internship.company].filter(Boolean).join(' at ') || `Internship ${index + 1}`;
    for (const skill of internship.technologies || []) add(skill, 'internship', `Internship: ${title}`, internship.evidence);
  }
  for (const [index, certification] of (profile.certificationsDetailed || []).entries()) {
    const title = certification.name?.trim() || `Certification ${index + 1}`;
    for (const skill of certification.skillsCovered || []) add(skill, 'certification', `Certification: ${title}`, certification.evidence);
  }
  for (const resumeEvidence of resumeEntries(profile)) {
    for (const skill of asStringList(resumeEvidence.value)) add(skill, 'resume', 'Resume-extracted skill', [resumeEvidence]);
  }
  for (const [skillId, records] of evidence) {
    const unique = new Map<string, CareerSkillEvidence>();
    for (const record of records) {
      const key = record.source === 'profile_skill' || record.source === 'resume'
        ? record.source
        : `${record.source}|${record.label}|${record.confidence ?? ''}|${record.needsReview ?? ''}`;
      const previous = unique.get(key);
      if (!previous || evidenceScore(record) > evidenceScore(previous)) unique.set(key, record);
    }
    evidence.set(skillId, [...unique.values()].sort((a, b) => a.source.localeCompare(b.source) || a.label.localeCompare(b.label)));
  }
  return evidence;
}

function isSkillsInventoryKnown(profile: CareerGuidanceProfile): boolean {
  return profile.profileCompleteness?.technicalSkills ?? profile.isProfileCompleted === true;
}

function gapForMapping(mapping: CareerDefinition['skillMappings'][number], skillNames: ReadonlyMap<string, string>, status: CareerSkillGap['status']): CareerSkillGap {
  return {
    label: mapping.label || mapping.skillIds.map(id => skillNames.get(id) || id).join(' / '),
    skillIds: mapping.skillIds,
    weight: mapping.weight,
    status,
  };
}

function supportingRecords<T extends { id?: string; title?: string | null; name?: string; role?: string | null; company?: string | null; technologies?: readonly string[]; tools?: readonly string[]; skillsCovered?: readonly string[]; evidence?: readonly CareerResumeEvidence[] }>(
  rows: readonly T[], source: 'project' | 'internship' | 'certification', catalogue: CareerCatalogue, roleSkillIds: ReadonlySet<string>,
): CareerSupportingRecord[] {
  const { aliases } = careerSkillIndex(catalogue);
  return rows.map((row, index) => {
    const labels = source === 'project' ? [...(row.technologies || []), ...(row.tools || [])] : source === 'internship' ? [...(row.technologies || [])] : [...(row.skillsCovered || [])];
    const matchedSkillIds = [...new Set(labels.map(label => aliases.get(normalizeToken(label))).filter((id): id is string => !!id && roleSkillIds.has(id)))].sort();
    const title = source === 'project'
      ? row.title?.trim() || `Project ${index + 1}`
      : source === 'internship'
        ? [row.role, row.company].filter(Boolean).join(' at ') || `Internship ${index + 1}`
        : row.name?.trim() || `Certification ${index + 1}`;
    const confidence = confidenceOf(row.evidence);
    return {
      id: row.id?.trim() || `${source}-${index + 1}`,
      title,
      matchedSkillIds,
      ...(confidence === undefined ? {} : { confidence }),
      ...(needsReview(row.evidence) === undefined ? {} : { needsReview: needsReview(row.evidence) }),
    };
  }).filter(row => row.matchedSkillIds.length > 0).sort((a, b) => a.id.localeCompare(b.id));
}

function academicSignals(profile: CareerGuidanceProfile, career: CareerDefinition): { signals: CareerAcademicSignal[]; matchedWeight: number; assessedWeight: number } {
  let matchedWeight = 0;
  let assessedWeight = 0;
  const signals = career.academicMappings.map(mapping => {
    const value = mapping.field === 'degree' ? profile.degree : profile.branch;
    const known = profile.profileCompleteness?.academicBackground ?? (profile.isProfileCompleted === true || !!value?.trim());
    const matched = !!value?.trim() && mapping.values.some(candidate => normalizeToken(candidate) === normalizeToken(value));
    if (known) {
      assessedWeight += mapping.weight;
      if (matched) matchedWeight += mapping.weight;
    }
    return { field: mapping.field, label: mapping.label, status: matched ? 'matched' as const : known ? 'missing' as const : 'unassessed' as const };
  });
  return { signals, matchedWeight, assessedWeight };
}

function scoreCareer(profile: CareerGuidanceProfile, career: CareerDefinition, catalogue: CareerCatalogue, skillEvidence: Map<string, CareerSkillEvidence[]>, completeness: CareerRecommendation['evidenceCompleteness']): CareerRecommendation {
  const skillNames = new Map(catalogue.skills.map(skill => [skill.id, skill.name]));
  const skillsKnown = isSkillsInventoryKnown(profile);
  const matchedSkills = new Map<string, MatchedCareerSkill>();
  const missingRequiredSkills: CareerSkillGap[] = [];
  const unassessedRequiredSkills: CareerSkillGap[] = [];
  const importantSkills: CareerSkillGap[] = [];
  let weightedCoverage = 0;
  let assessedWeight = 0;
  let catalogueWeight = 0;

  for (const mapping of career.skillMappings) {
    catalogueWeight += mapping.weight;
    const supported = mapping.skillIds.map(id => ({ id, evidence: skillEvidence.get(id) || [] })).filter(item => item.evidence.length > 0);
    const mappingIsAssessed = supported.length > 0 || skillsKnown;
    if (mappingIsAssessed) {
      assessedWeight += mapping.weight;
      const groupScore = supported.length ? Math.max(...supported.map(item => combinedEvidenceScore(item.evidence))) / 100 : 0;
      weightedCoverage += mapping.weight * groupScore;
    }
    if (!supported.length) {
      const gap = gapForMapping(mapping, skillNames, skillsKnown ? 'missing' : 'unassessed');
      if (mapping.importance === 'required') (skillsKnown ? missingRequiredSkills : unassessedRequiredSkills).push(gap);
      else importantSkills.push(gap);
    } else {
      for (const item of supported) {
        const existing = matchedSkills.get(item.id);
        const importance = existing?.importance === 'required' || mapping.importance === 'required' ? 'required' : 'important';
        const mergedEvidence = [...(existing?.evidence || []), ...item.evidence];
        const uniqueEvidence = [...new Map(mergedEvidence.map(record => [`${record.source}|${record.label}|${record.confidence ?? ''}|${record.needsReview ?? ''}`, record])).values()];
        matchedSkills.set(item.id, { skillId: item.id, name: skillNames.get(item.id) || item.id, importance, evidence: uniqueEvidence, evidenceScore: combinedEvidenceScore(uniqueEvidence) });
      }
      if (mapping.importance === 'important') importantSkills.push(gapForMapping(mapping, skillNames, 'matched'));
      // An alternative group can be partially supported. Preserve the actual skill identities in matchedSkills.
    }
  }

  const academic = academicSignals(profile, career);
  catalogueWeight += career.academicMappings.reduce((sum, mapping) => sum + mapping.weight, 0);
  assessedWeight += academic.assessedWeight;
  weightedCoverage += academic.matchedWeight;
  const matchScore = assessedWeight > 0 ? Math.round(weightedCoverage / assessedWeight * 100) : null;

  const roleSkillIds = new Set(career.skillMappings.flatMap(mapping => mapping.skillIds));
  const projects = supportingRecords(profile.projectsDetailed || [], 'project', catalogue, roleSkillIds);
  const internships = supportingRecords(profile.internshipsDetailed || [], 'internship', catalogue, roleSkillIds);
  const certifications = supportingRecords(profile.certificationsDetailed || [], 'certification', catalogue, roleSkillIds);
  const names = [...matchedSkills.values()].map(skill => skill.name).sort();
  const supportLabels = [
    ...projects.map(record => `Project: ${record.title} (skills: ${record.matchedSkillIds.map(id => skillNames.get(id) || id).join(', ')})`),
    ...internships.map(record => `Internship: ${record.title} (skills: ${record.matchedSkillIds.map(id => skillNames.get(id) || id).join(', ')})`),
    ...certifications.map(record => `Certification: ${record.title} (skills: ${record.matchedSkillIds.map(id => skillNames.get(id) || id).join(', ')})`),
  ].sort();
  let explanation: string;
  if (matchScore === null) {
    explanation = 'There is not enough recorded skill or mapped academic evidence to assess this career yet. Add or review profile information; this result is not a negative assessment.';
  } else {
    const parts: string[] = [];
    if (names.length) parts.push(`Recorded matching skills include ${names.slice(0, 5).join(', ')}${names.length > 5 ? ', and others' : ''}.`);
    if (supportLabels.length) parts.push(`Specific records associated with mapped skills include ${supportLabels.slice(0, 3).join('; ')}${supportLabels.length > 3 ? '; and other skill-linked records' : ''}.`);
    if (missingRequiredSkills.length) parts.push(`The recorded skill inventory does not list ${missingRequiredSkills.slice(0, 3).map(gap => gap.label).join(', ')}${missingRequiredSkills.length > 3 ? ', and other required skills' : ''}.`);
    if (unassessedRequiredSkills.length) parts.push(`${unassessedRequiredSkills.length} required skill area(s) could not be assessed because the profile does not establish a complete skill inventory.`);
    if (!parts.length) parts.push('The recorded and assessable profile evidence was compared with the weighted career catalogue.');
    explanation = parts.join(' ');
  }

  const prerequisites = new Map(catalogue.skills.map(skill => [skill.id, skill.prerequisites || []]));
  const prerequisiteGaps = skillsKnown ? [...matchedSkills.values()].flatMap(skill => {
    const missingPrerequisiteIds = (prerequisites.get(skill.skillId) || []).filter(id => !skillEvidence.has(id));
    return missingPrerequisiteIds.length ? [{ skillId: skill.skillId, skillName: skill.name, missingPrerequisiteIds }] : [];
  }).sort((a, b) => a.skillId.localeCompare(b.skillId)) : [];

  return {
    careerId: career.id,
    title: career.title,
    category: career.category,
    overview: career.overview,
    catalogueVersion: career.catalogueVersion,
    matchScore,
    scoreMeaning: SCORE_MEANING,
    matchedSkills: [...matchedSkills.values()].sort((a, b) => a.skillId.localeCompare(b.skillId)),
    missingRequiredSkills,
    unassessedRequiredSkills,
    importantSkills,
    supportingProjects: projects,
    supportingInternships: internships,
    supportingCertifications: certifications,
    academicSignals: academic.signals,
    prerequisiteGaps,
    evidenceCompleteness: completeness,
    assessedWeight,
    catalogueWeight,
    explanation,
  };
}

export function recommendCareers(profile: CareerGuidanceProfile, catalogue: CareerCatalogue = CAREER_CATALOGUE): CareerRecommendation[] {
  const evidence = careerProfileSkills(profile, catalogue);
  const completeness = domainCompleteness(profile);
  return catalogue.careers.map(career => scoreCareer(profile, career, catalogue, evidence, completeness))
    .sort((left, right) => {
      if (left.matchScore === null && right.matchScore !== null) return 1;
      if (left.matchScore !== null && right.matchScore === null) return -1;
      if (left.matchScore !== null && right.matchScore !== null && left.matchScore !== right.matchScore) return right.matchScore - left.matchScore;
      return left.careerId.localeCompare(right.careerId);
    });
}


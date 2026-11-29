import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CAREER_CATALOGUE } from './careerCatalogue';
import { recommendCareers, resolveCareerSkillId, validateCareerCatalogue } from './careerMatching';
import { CareerCatalogue, CareerGuidanceProfile } from './careerMatching.types';

const completeProfile = (patch: Partial<CareerGuidanceProfile> = {}): CareerGuidanceProfile => ({
  isProfileCompleted: true,
  technicalSkills: [],
  projects: [],
  projectsDetailed: [],
  internships: [],
  internshipsDetailed: [],
  certifications: [],
  certificationsDetailed: [],
  profileCompleteness: { technicalSkills: true, projects: true, internships: true, certifications: true, academicBackground: true },
  ...patch,
});

function resultFor(profile: CareerGuidanceProfile, careerId: string) {
  const result = recommendCareers(profile).find(item => item.careerId === careerId);
  assert.ok(result, `missing recommendation ${careerId}`);
  return result;
}

test('catalogue has unique stable IDs, valid skill references, aliases and versions', () => {
  assert.deepEqual(validateCareerCatalogue(CAREER_CATALOGUE), []);
  assert.equal(CAREER_CATALOGUE.careers.length, 11);
  assert.ok(CAREER_CATALOGUE.careers.every(career => career.catalogueVersion === CAREER_CATALOGUE.version));
});

test('explicit aliases resolve while Java and JavaScript stay distinct', () => {
  assert.equal(resolveCareerSkillId('JS'), 'javascript');
  assert.equal(resolveCareerSkillId('JavaScript'), 'javascript');
  assert.equal(resolveCareerSkillId('React.js'), 'react');
  assert.equal(resolveCareerSkillId('Postgres'), 'postgresql');
  assert.equal(resolveCareerSkillId('ML'), 'machine-learning');
  assert.equal(resolveCareerSkillId('Machine Learning'), 'machine-learning');
  assert.equal(resolveCareerSkillId('Java'), 'java');
  assert.notEqual(resolveCareerSkillId('Java'), resolveCareerSkillId('JavaScript'));
});

test('data-oriented synthetic profile ranks Data Analyst and explains matching plus practical evidence', () => {
  const profile = completeProfile({
    technicalSkills: ['SQL', 'Data Wrangling', 'Data Viz', 'Statistics', 'Excel', 'Power BI', 'Tableau', 'Python', 'Pandas', 'Data Modeling'],
    projectsDetailed: [{ id: 'p1', title: 'Retail sales analysis', technologies: ['SQL', 'Power BI', 'Pandas'] }],
  });
  const ranked = recommendCareers(profile);
  assert.equal(ranked[0].careerId, 'data-analyst');
  const result = resultFor(profile, 'data-analyst');
  assert.equal(result.matchScore, 59);
  assert.deepEqual(result.missingRequiredSkills, []);
  assert.ok(result.matchedSkills.some(skill => skill.skillId === 'sql' && skill.evidence.some(item => item.source === 'project')));
  assert.equal(result.supportingProjects[0].title, 'Retail sales analysis');
  assert.match(result.explanation, /Data Visualization/);
  assert.match(result.scoreMeaning, /not a placement or hiring probability/);
});

test('backend developer profile ranks Java Developer and retains internship and certification evidence separately', () => {
  const profile = completeProfile({
    technicalSkills: ['Java', 'SpringBoot', 'SQL', 'REST API', 'Software Architecture', 'Git', 'Unit Testing', 'My SQL'],
    projectsDetailed: [{ id: 'p-java', title: 'Inventory service', technologies: ['Java', 'Spring Boot', 'MySQL', 'REST API'] }],
    internshipsDetailed: [{ id: 'i-java', company: 'Synthetic Labs', role: 'Backend Intern', technologies: ['Java', 'SpringBoot'] }],
    certificationsDetailed: [{ id: 'c-java', name: 'Synthetic Java Certificate', skillsCovered: ['Java', 'Spring Boot'] }],
  });
  assert.equal(recommendCareers(profile)[0].careerId, 'java-developer');
  const result = resultFor(profile, 'java-developer');
  assert.ok(result.supportingProjects.some(item => item.id === 'p-java'));
  assert.ok(result.supportingInternships.some(item => item.id === 'i-java'));
  assert.ok(result.supportingCertifications.some(item => item.id === 'c-java'));
  assert.ok(result.matchedSkills.find(skill => skill.skillId === 'java')?.evidence.some(item => item.source === 'profile_skill'));
  assert.ok(result.matchedSkills.find(skill => skill.skillId === 'java')?.evidence.some(item => item.source === 'project'));
});

test('certification skills remain attached only to the named certificate that lists them', () => {
  const profile = completeProfile({ certificationsDetailed: [
    { id: 'cert-python', name: 'Python Fundamentals', skillsCovered: ['Python'] },
    { id: 'cert-sql', name: 'SQL Fundamentals', skillsCovered: ['SQL'] },
    { id: 'cert-ml', name: 'Machine Learning Foundations', skillsCovered: ['Machine Learning'] },
    { id: 'cert-title-only', name: 'Java and Machine Learning Expert', skillsCovered: [] },
  ] });
  const dataScientist = resultFor(profile, 'data-scientist');
  const python = dataScientist.matchedSkills.find(skill => skill.skillId === 'python')!;
  assert.deepEqual(python.evidence.filter(item => item.source === 'certification').map(item => item.label), ['Certification: Python Fundamentals']);
  assert.ok(!dataScientist.matchedSkills.find(skill => skill.skillId === 'python')!.evidence.some(item => item.label.includes('SQL Fundamentals') || item.label.includes('Machine Learning Foundations')));
  const dataAnalyst = resultFor(profile, 'data-analyst');
  assert.deepEqual(dataAnalyst.matchedSkills.find(skill => skill.skillId === 'sql')!.evidence.filter(item => item.source === 'certification').map(item => item.label), ['Certification: SQL Fundamentals']);
  assert.deepEqual(dataScientist.supportingCertifications.map(row => [row.id, row.title, row.matchedSkillIds]), [
    ['cert-ml', 'Machine Learning Foundations', ['machine-learning']],
    ['cert-python', 'Python Fundamentals', ['python']],
    ['cert-sql', 'SQL Fundamentals', ['sql']],
  ]);
  assert.match(dataScientist.explanation, /Certification: Python Fundamentals \(skills: Python\)/);
  assert.match(dataScientist.explanation, /Certification: SQL Fundamentals \(skills: SQL\)/);
  assert.ok(dataScientist.matchedSkills.every(skill => !skill.evidence.some(item => item.label === 'Certification: Java and Machine Learning Expert')));
});

test('duplicate skills on one certification do not duplicate evidence or increase the score', () => {
  const once = resultFor(completeProfile({ certificationsDetailed: [{ id: 'cert-1', name: 'Python Certificate', skillsCovered: ['Python'] }] }), 'data-scientist');
  const repeated = resultFor(completeProfile({ certificationsDetailed: [{ id: 'cert-1', name: 'Python Certificate', skillsCovered: ['Python', 'Python 3', 'python'] }] }), 'data-scientist');
  assert.equal(repeated.matchScore, once.matchScore);
  assert.equal(repeated.matchedSkills.find(skill => skill.skillId === 'python')!.evidence.filter(item => item.source === 'certification').length, 1);
  assert.deepEqual(repeated.supportingCertifications.find(record => record.id === 'cert-1')!.matchedSkillIds, ['python']);
});

test('project and internship technologies stay tied to their own records and retain review metadata', () => {
  const result = resultFor(completeProfile({
    projectsDetailed: [
      { id: 'project-python', title: 'Forecast Notebook', technologies: ['Python'], evidence: [{ value: ['Python'], confidence: 0.72, needsReview: true }] },
      { id: 'project-sql', title: 'Query Report', technologies: ['SQL'], evidence: [{ value: ['SQL'], confidence: 0.97, needsReview: false }] },
    ],
    internshipsDetailed: [{ id: 'intern-data', company: 'Synthetic Data Co', role: 'Analyst Intern', technologies: ['Pandas'], evidence: [{ value: ['Pandas'], confidence: 0.95, needsReview: false }] }],
  }), 'data-analyst');
  assert.ok(result.matchedSkills.find(skill => skill.skillId === 'python')!.evidence.some(item => item.label === 'Project: Forecast Notebook' && item.confidence === 0.72 && item.needsReview === true));
  assert.ok(result.matchedSkills.find(skill => skill.skillId === 'sql')!.evidence.some(item => item.label === 'Project: Query Report' && item.confidence === 0.97 && item.needsReview === false));
  assert.deepEqual(result.supportingProjects.map(row => [row.id, row.title, row.matchedSkillIds]), [
    ['project-python', 'Forecast Notebook', ['python']], ['project-sql', 'Query Report', ['sql']],
  ]);
  assert.deepEqual(result.supportingInternships.map(row => [row.id, row.title, row.matchedSkillIds]), [['intern-data', 'Analyst Intern at Synthetic Data Co', ['pandas']]]);
});

test('all catalogue roles produce deterministic, weight-based scores for synthetic role-aligned profiles', () => {
  const runs = CAREER_CATALOGUE.careers.map(career => {
    const roleSkills = [...new Set(career.skillMappings.flatMap(mapping => mapping.skillIds))];
    const labels = roleSkills.map(id => CAREER_CATALOGUE.skills.find(skill => skill.id === id)!.name);
    const profile = completeProfile({ technicalSkills: labels, projectsDetailed: [{ id: `project-${career.id}`, title: `${career.title} synthetic project`, technologies: labels }] });
    const first = recommendCareers(profile);
    const second = recommendCareers(profile);
    assert.deepEqual(first.map(item => [item.careerId, item.matchScore]), second.map(item => [item.careerId, item.matchScore]));
    for (let index = 1; index < first.length; index++) {
      assert.ok(first[index - 1].matchScore! >= first[index].matchScore!);
      if (first[index - 1].matchScore === first[index].matchScore) assert.ok(first[index - 1].careerId.localeCompare(first[index].careerId) < 0);
    }
    const target = first.find(item => item.careerId === career.id)!;
    assert.equal(target.matchScore, 88, `${career.title} should receive the existing combined profile/project evidence score for every mapped skill`);
    assert.equal(target.missingRequiredSkills.length, 0, `${career.title} synthetic profile should explicitly cover all its mapped skills`);
    return career.id;
  });
  assert.equal(new Set(runs).size, 11);
});

test('ML-oriented profile ranks AI/ML Engineer with model project support', () => {
  const profile = completeProfile({
    technicalSkills: ['Python', 'Statistics', 'Pandas', 'NumPy', 'Machine Learning', 'scikit-learn', 'PyTorch', 'Model Evaluation', 'Software Design', 'Docker'],
    projectsDetailed: [{ id: 'p-ml', title: 'Model evaluation study', technologies: ['Python', 'PyTorch', 'Machine Learning', 'Model Validation'] }],
  });
  assert.equal(recommendCareers(profile)[0].careerId, 'ai-ml-engineer');
  assert.ok(resultFor(profile, 'ai-ml-engineer').matchedSkills.some(skill => skill.skillId === 'pytorch'));
});

test('frontend and Node profile ranks Full Stack Developer', () => {
  const profile = completeProfile({
    technicalSkills: ['React.js', 'JS', 'Node.js', 'HTML', 'CSS', 'REST APIs', 'Databases', 'Git', 'Testing', 'TypeScript'],
    projectsDetailed: [{ id: 'p-web', title: 'Student portal', technologies: ['React', 'JavaScript', 'Node', 'REST API'] }],
  });
  assert.equal(recommendCareers(profile)[0].careerId, 'full-stack-developer');
});

test('unknown requirements remain unassessed for empty and incomplete profiles', () => {
  const empty = { isProfileCompleted: false, technicalSkills: [], projects: [], internships: [], certifications: [] };
  const recommendations = recommendCareers(empty);
  assert.ok(recommendations.every(item => item.matchScore === null));
  assert.ok(recommendations.every(item => item.missingRequiredSkills.length === 0));
  assert.ok(recommendations.every(item => item.unassessedRequiredSkills.length > 0));
  assert.match(recommendations[0].explanation, /not a negative assessment/);
  assert.equal(recommendations[0].evidenceCompleteness.scorePercent, 0);
});

test('known empty skill inventory yields a score and missing skills; partial information does not', () => {
  const knownEmpty = completeProfile({ technicalSkills: [] });
  const partial = { isProfileCompleted: false, technicalSkills: ['SQL'] };
  const knownResult = resultFor(knownEmpty, 'data-analyst');
  const partialResult = resultFor(partial, 'data-analyst');
  assert.equal(knownResult.matchScore, 0);
  assert.equal(knownResult.evidenceCompleteness.scorePercent, 100); // Domain assessment/coverage, not career-skill coverage.
  assert.ok(knownResult.missingRequiredSkills.length > 0);
  assert.equal(partialResult.missingRequiredSkills.length, 0);
  assert.ok(partialResult.unassessedRequiredSkills.length > 0);
  assert.ok(partialResult.matchedSkills.some(skill => skill.skillId === 'sql'));
  assert.equal(partialResult.assessedWeight, 5);
  assert.equal(partialResult.matchScore, 45); // SQL mapping weight 5 × listed-skill evidence strength 0.45.
});

test('duplicate canonical skills do not increase their evidence score', () => {
  const once = resultFor(completeProfile({ technicalSkills: ['Java'] }), 'java-developer');
  const repeated = resultFor(completeProfile({ technicalSkills: ['Java', 'java', 'Core Java'] }), 'java-developer');
  assert.equal(once.matchScore, repeated.matchScore);
  assert.equal(repeated.matchedSkills.find(skill => skill.skillId === 'java')?.evidence.filter(item => item.source === 'profile_skill').length, 1);
});

test('uncertain resume evidence contributes less than reviewed evidence and is flagged', () => {
  const uncertain = resultFor({
    isProfileCompleted: false,
    technicalSkills: [],
    ResumeFieldEvidence: { Technical_Skills: { value: ['Python'], confidence: 0.95, needsReview: true } },
  }, 'python-developer');
  const reviewed = resultFor({
    isProfileCompleted: false,
    technicalSkills: [],
    ResumeFieldEvidence: { Technical_Skills: { value: ['Python'], confidence: 0.95, needsReview: false } },
  }, 'python-developer');
  const uncertainPython = uncertain.matchedSkills.find(skill => skill.skillId === 'python');
  assert.ok(uncertainPython?.evidence[0].needsReview);
  assert.ok(uncertainPython!.evidenceScore < reviewed.matchedSkills.find(skill => skill.skillId === 'python')!.evidenceScore);
  assert.equal(uncertainPython!.evidence[0].needsReview, true);
  assert.equal(reviewed.matchedSkills.find(skill => skill.skillId === 'python')!.evidence[0].needsReview, false);
  assert.equal(uncertain.missingRequiredSkills.length, 0);
  assert.ok(uncertain.unassessedRequiredSkills.length > 0);
});

test('academic-only profile adds completeness but no unsupported degree-to-career inference', () => {
  const recommendations = recommendCareers({ isProfileCompleted: false, degree: 'BSc', branch: 'Physics' });
  assert.ok(recommendations.every(item => item.matchScore === null));
  assert.ok(recommendations.every(item => item.academicSignals.length === 0));
  assert.equal(recommendations[0].evidenceCompleteness.scorePercent, 20);
});

test('academic data affects a score only when an explicit catalogue mapping exists', () => {
  const academicCatalogue: CareerCatalogue = {
    ...CAREER_CATALOGUE,
    careers: [{
      id: 'documented-academic-role', title: 'Documented Academic Role', category: 'Test', overview: 'Synthetic mapping test.',
      catalogueVersion: CAREER_CATALOGUE.version, skillMappings: [],
      academicMappings: [{ field: 'branch', values: ['Computer Science and Engineering'], label: 'Mapped branch', importance: 'required', weight: 2 }],
    }],
  };
  const matched = recommendCareers({ isProfileCompleted: false, branch: 'Computer Science and Engineering' }, academicCatalogue)[0];
  const unmatched = recommendCareers({ isProfileCompleted: false, branch: 'Physics' }, academicCatalogue)[0];
  assert.equal(matched.matchScore, 100);
  assert.equal(matched.academicSignals[0].status, 'matched');
  assert.equal(unmatched.matchScore, 0);
  assert.equal(unmatched.academicSignals[0].status, 'missing');
});

test('alternative requirement groups accept one explicitly mapped provider and expose prerequisite gaps', () => {
  const profile = completeProfile({ technicalSkills: ['AWS', 'Kubernetes'] });
  const cloud = resultFor(profile, 'cloud-engineer');
  assert.ok(cloud.matchedSkills.some(skill => skill.skillId === 'aws'));
  assert.ok(!cloud.missingRequiredSkills.some(gap => gap.label.includes('One cloud provider')));
  const devops = resultFor(profile, 'devops-engineer');
  assert.ok(devops.prerequisiteGaps.some(gap => gap.skillId === 'kubernetes' && gap.missingPrerequisiteIds.includes('docker')));
});

test('broad skill profiles and tied scores remain deterministically ordered', () => {
  const broad = completeProfile({ technicalSkills: CAREER_CATALOGUE.skills.map(skill => skill.name) });
  const first = recommendCareers(broad);
  const second = recommendCareers(broad);
  assert.deepEqual(first.map(item => item.careerId), second.map(item => item.careerId));
  assert.ok(first.every(item => item.matchScore !== null));
  const tied = recommendCareers(completeProfile({ technicalSkills: ['SQL'] }));
  const groups = new Map<string, string[]>();
  for (const recommendation of tied) {
    const key = String(recommendation.matchScore);
    groups.set(key, [...(groups.get(key) || []), recommendation.careerId]);
  }
  for (const ids of groups.values()) assert.deepEqual(ids, [...ids].sort());
});


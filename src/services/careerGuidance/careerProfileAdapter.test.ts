import assert from 'node:assert/strict';
import test from 'node:test';
import { recommendCareers } from './careerMatching';
import { CareerStudentSource, toCareerGuidanceProfile } from './careerProfileAdapter';

const byId = (profile: CareerStudentSource, id: string) => recommendCareers(toCareerGuidanceProfile(profile)).find(item => item.careerId === id)!;

test('adapts explicit analyst skills and structured project, internship, and certification technologies', () => {
  const analyst = byId({ Technical_Skills: ['SQL', 'Statistics'], ProjectsDetailed: [{ title: 'Dashboard', technologies: ['Power BI'] }], InternshipsDetailed: [{ company: 'Data Co', role: 'Analyst Intern', technologies: ['Python'] }], CertificationsDetailed: [{ name: 'Analytics', skillsCovered: ['Excel'] }] }, 'data-analyst');
  assert.ok(analyst.matchedSkills.some(skill => skill.skillId === 'sql'));
  assert.ok(analyst.matchedSkills.some(skill => skill.skillId === 'power-bi' && skill.evidence.some(evidence => evidence.source === 'project')));
  assert.ok(analyst.matchedSkills.some(skill => skill.skillId === 'excel' && skill.evidence.some(evidence => evidence.source === 'certification')));
  assert.ok(analyst.matchedSkills.some(skill => skill.skillId === 'python' && skill.evidence.some(evidence => evidence.source === 'internship')));
});

test('software developer recommendation uses exact Java evidence and never treats it as JavaScript', () => {
  const developer = byId({ Technical_Skills: ['Java'] }, 'software-developer');
  assert.ok(developer.matchedSkills.some(skill => skill.skillId === 'java'));
  assert.ok(!developer.matchedSkills.some(skill => skill.skillId === 'javascript'));
});

test('limited and empty profiles preserve unknown information and nullable scores', () => {
  const limited = recommendCareers(toCareerGuidanceProfile({ Technical_Skills: ['Python'] }));
  assert.ok(limited.some(item => item.unassessedRequiredSkills.length > 0));
  const empty = recommendCareers(toCareerGuidanceProfile({}));
  assert.ok(empty.length > 0);
  assert.ok(empty.every(item => item.matchScore === null));
  assert.ok(empty.every(item => item.evidenceCompleteness.unknownDomains.length === 5));
});

test('unrelated listed skills do not support catalogue careers', () => {
  const results = recommendCareers(toCareerGuidanceProfile({ Technical_Skills: ['Public Speaking', 'Teamwork'], isProfileCompleted: true }));
  assert.ok(results.every(item => item.matchScore === 0));
  assert.ok(results.every(item => item.matchedSkills.length === 0));
  assert.ok(results.every(item => item.missingRequiredSkills.length > 0));
});

test('uses project technologies without inventing skills from project narrative or unrelated profile fields', () => {
  const profile = toCareerGuidanceProfile({
    Projects: ['Java React SQL application'],
    ProjectsDetailed: [{ title: 'Portfolio', technologies: ['React'] }],
  });
  const recommendation = recommendCareers(profile).find(item => item.careerId === 'full-stack-developer')!;
  assert.ok(recommendation.matchedSkills.some(skill => skill.skillId === 'react'));
  assert.ok(!recommendation.matchedSkills.some(skill => skill.skillId === 'java' || skill.skillId === 'sql'));
  assert.ok(!recommendation.matchedSkills.some(skill => skill.evidence.some(evidence => evidence.source === 'internship' || evidence.source === 'certification')));
});

test('low-confidence resume skills remain flagged and carry less evidence weight', () => {
  const reviewed = byId({ ResumeFieldEvidence: { Technical_Skills: { value: ['Python'], confidence: 0.35, needsReview: true } } }, 'data-scientist');
  const confirmed = byId({ ResumeFieldEvidence: { Technical_Skills: { value: ['Python'], confidence: 0.99, needsReview: false } } }, 'data-scientist');
  const evidence = reviewed.matchedSkills.find(skill => skill.skillId === 'python')!.evidence[0];
  assert.equal(evidence.source, 'resume');
  assert.equal(evidence.needsReview, true);
  assert.ok(reviewed.matchedSkills.find(skill => skill.skillId === 'python')!.evidenceScore < confirmed.matchedSkills.find(skill => skill.skillId === 'python')!.evidenceScore);
});

test('same canonical skill in profile and resume is counted once, preferring review metadata', () => {
  const recommendation = byId({
    Technical_Skills: ['Python', 'Python 3'],
    SkillGroups: { Programming: ['Python'] },
    ResumeFieldEvidence: { Technical_Skills: { value: ['Python'], confidence: 0.62, needsReview: true } },
  }, 'data-scientist');
  const python = recommendation.matchedSkills.find(skill => skill.skillId === 'python')!;
  assert.equal(python.evidence.length, 1);
  assert.equal(python.evidence[0].source, 'resume');
  assert.equal(python.evidence[0].needsReview, true);
});

test('does not trust certification skills inferred only from the certificate title', () => {
  const profile = toCareerGuidanceProfile({ CertificationsDetailed: [
    { id: 'title-only', name: 'Python for Data Science', skillsCovered: ['Python'], evidence: [{ value: ['Python'], sourceText: 'Python for Data Science', confidence: 0.75, needsReview: true }] },
    { id: 'described', name: 'Analytics Foundations', skillsCovered: ['SQL'], evidence: [{ value: ['SQL'], sourceText: 'Analytics Foundations. Course covers SQL queries and joins.', confidence: 0.96, needsReview: false }] },
  ] });
  assert.deepEqual(profile.certificationsDetailed?.map(record => record.skillsCovered), [[], ['SQL']]);
  const analyst = recommendCareers(profile).find(item => item.careerId === 'data-analyst')!;
  assert.ok(!analyst.matchedSkills.find(skill => skill.skillId === 'python')?.evidence.some(item => item.source === 'certification'));
  assert.ok(analyst.matchedSkills.find(skill => skill.skillId === 'sql')?.evidence.some(item => item.label === 'Certification: Analytics Foundations'));
});

test('recommendation inputs do not leak skills across students', () => {
  const first = recommendCareers(toCareerGuidanceProfile({ Technical_Skills: ['SQL'] }));
  const second = recommendCareers(toCareerGuidanceProfile({ Technical_Skills: ['Java'] }));
  assert.ok(first.every(item => !item.matchedSkills.some(skill => skill.skillId === 'java')));
  assert.ok(second.every(item => !item.matchedSkills.some(skill => skill.skillId === 'sql')));
});

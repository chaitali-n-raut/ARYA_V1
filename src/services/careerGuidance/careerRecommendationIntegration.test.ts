import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import React from 'react';
import test from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import type { StudentRecord } from '../../types';
import { CareerRecommendationsPreview, StudentCareerPaths } from '../../components/student/StudentCareerPaths';
import { StudentSkillGap } from '../../components/student/StudentSkillGap';
import { CAREER_CATALOGUE } from './careerCatalogue';
import { formatCareerMatchScore, getTopCareerRecommendationsForStudent, recommendCareersForStudent, selectCareerRecommendation } from './careerRecommendationsForStudent';

function studentRecord(patch: Partial<StudentRecord> = {}): StudentRecord {
  return {
    Student_ID: 'SYN-1', Full_Name: 'Synthetic Student', Email: 'student@example.test', Phone: '',
    College: 'Synthetic Institute', Department: 'Computing', Branch: 'Computer Science', Year: 3,
    Section: 'A', Graduation_Year: 2027, CGPA: 0, Attendance_Percentage: 0, Backlogs: 0,
    Technical_Skills: [], Certifications: [], Internships: [], Projects: [],
    Coding_Activity: { platform: '', problemsSolved: 0, contestRating: 0 },
    Aptitude_Score: 0, Communication_Score: 0, Class_Teacher: '', Mentor: '', Location: '',
    ...patch,
  };
}

function careerPathsMarkup(student: StudentRecord): string {
  return renderToStaticMarkup(React.createElement(StudentCareerPaths, { student, onNavigateTab: () => undefined }));
}

test('Student Analytics and Career Paths share the same career panel and student-to-matcher pipeline', () => {
  const analyticsSource = readFileSync('src/components/student/StudentAnalytics.tsx', 'utf8');
  const careerPathsSource = readFileSync('src/components/student/StudentCareerPaths.tsx', 'utf8');
  assert.match(analyticsSource, /import \{ CareerRecommendationsPanel \} from '\.\/StudentCareerPaths'/);
  assert.equal((analyticsSource.match(/<CareerRecommendationsPanel student=\{student\} \/>/g) || []).length, 2);
  assert.match(careerPathsSource, /recommendCareersForStudent\(student\)/);
  assert.match(careerPathsSource, /export const CareerRecommendationsPanel/);
});

test('Career Paths renders all 11 matcher results in deterministic ranked order without legacy market claims', () => {
  const student = studentRecord({ Technical_Skills: ['Java', 'Spring Boot', 'SQL', 'REST APIs', 'Git', 'Software Design', 'Testing'], isProfileCompleted: true });
  const expected = recommendCareersForStudent(student);
  const html = careerPathsMarkup(student);
  assert.equal(expected.length, 11);
  for (const career of CAREER_CATALOGUE.careers) assert.ok(html.includes(career.title), `missing catalogue career ${career.title}`);
  for (let index = 1; index < expected.length; index++) assert.ok(html.indexOf(expected[index - 1].title) < html.indexOf(expected[index].title), 'render order differs from matcher order');
  for (const career of expected) assert.ok(html.includes(formatCareerMatchScore(career)));
  assert.doesNotMatch(html, /salary|hiring velocity|YoY|campus recruiters|active placement partners|Generate Roadmap/i);
  assert.match(html, /not hiring probability/i);
});

test('Dashboard preview selects the same matcher-ranked top three and renders the shared score label', () => {
  const dashboardSource = readFileSync('src/components/student/StudentDashboard.tsx', 'utf8');
  const student = studentRecord({ Technical_Skills: ['Python'], isProfileCompleted: false });
  const expected = recommendCareersForStudent(student).slice(0, 3);
  const preview = getTopCareerRecommendationsForStudent(student);
  assert.deepEqual(preview, expected);
  const html = renderToStaticMarkup(React.createElement(CareerRecommendationsPreview, { student, onNavigateTab: () => undefined }));
  assert.match(dashboardSource, /import \{ CareerRecommendationsPreview \} from '\.\/StudentCareerPaths'/);
  assert.match(dashboardSource, /CareerRecommendationsPreview student=\{student\} onNavigateTab=\{onNavigateTab\}/);
  assert.equal((html.match(/data-career-id=/g) || []).length, 3);
  for (const career of expected) {
    assert.ok(html.includes(career.title));
    assert.ok(html.includes(formatCareerMatchScore(career)));
  }
  assert.equal((html.match(/Recommended Careers/g) || []).length, 1);
  assert.match(html, /profile is incomplete/i);
  assert.doesNotMatch(dashboardSource, /getCareerPathRecommendations|salaryRange|growthOutlook|typicalEmployers/);
  assert.doesNotMatch(html, /salary|YoY|hiring velocity|Frequent Campus Recruiters/i);
});

test('Empty profiles preserve null scores and incomplete status without fabricated percentages', () => {
  const student = studentRecord();
  const results = recommendCareersForStudent(student);
  const preview = getTopCareerRecommendationsForStudent(student);
  const html = careerPathsMarkup(student);
  assert.equal(results.length, 11);
  assert.ok(results.every(career => career.matchScore === null));
  assert.ok(preview.every(career => career.matchScore === null));
  assert.ok(preview.every(career => formatCareerMatchScore(career) === 'Not enough information yet'));
  assert.match(html, /profile is incomplete/i);
  assert.equal((html.match(/Not enough information yet/g) || []).length, 11);
  assert.doesNotMatch(html, /null%/);
});

test('Skill-Gap Diagnostic offers all 11 catalogue careers with the shared matcher scores', () => {
  const student = studentRecord({ Technical_Skills: ['Java', 'SQL'], isProfileCompleted: false });
  const recommendations = recommendCareersForStudent(student);
  const html = renderToStaticMarkup(React.createElement(StudentSkillGap, { student, onNavigateTab: () => undefined }));
  assert.equal(recommendations.length, 11);
  assert.equal((html.match(/<option /g) || []).length, 11);
  for (const career of recommendations) {
    assert.ok(html.includes(`value="${career.careerId}"`));
    assert.ok(html.includes(`${career.title} — ${formatCareerMatchScore(career)}`));
  }
  assert.match(html, /not hiring probabilities or guarantees/i);
});

test('Changing the selected career changes the diagnostic data to that career matcher result', () => {
  const source = readFileSync('src/components/student/StudentSkillGap.tsx', 'utf8');
  const recommendations = recommendCareersForStudent(studentRecord({ Technical_Skills: ['Java', 'SQL'], isProfileCompleted: true }));
  const analyst = selectCareerRecommendation(recommendations, 'data-analyst');
  const javaDeveloper = selectCareerRecommendation(recommendations, 'java-developer');
  assert.ok(analyst);
  assert.ok(javaDeveloper);
  assert.notEqual(analyst.title, javaDeveloper.title);
  assert.equal(analyst, recommendations.find(career => career.careerId === 'data-analyst'));
  assert.equal(javaDeveloper, recommendations.find(career => career.careerId === 'java-developer'));
  assert.match(source, /onChange=\{event => setSelectedCareerId\(event\.target\.value\)\}/);
  assert.match(source, /selectCareerRecommendation\(recommendations, selectedCareerId/);
});

test('Skill-Gap Diagnostic preserves provisional, reviewed, and unrecorded evidence distinctions', () => {
  const student = studentRecord({
    isProfileCompleted: true,
    Technical_Skills: ['SQL', 'Python', 'Statistics', 'Pandas', 'NumPy', 'Machine Learning'],
    ProjectsDetailed: [{ title: 'Notebook', category: null, problem: null, objective: null, technologies: ['Python'], tools: [], features: [], implementation: [], contribution: null, outcomes: [], description: { text: '', method: 'rule_based_fallback', sourceFacts: [] }, evidence: [{ value: ['Python'], sourceText: 'Notebook uses Python', section: 'Projects', method: 'section_parser', confidence: 0.7, needsReview: true }] }],
    CertificationsDetailed: [{ name: 'ML Foundations', issuer: null, issueDate: null, expirationDate: null, credentialId: null, credentialUrl: null, skillsCovered: ['Machine Learning'], evidence: [{ value: ['Machine Learning'], sourceText: 'Course details: covers Machine Learning concepts.', section: 'Certifications', method: 'section_parser', confidence: 0.96, needsReview: false }] }],
  });
  assert.equal(recommendCareersForStudent(student)[0].careerId, 'data-scientist');
  const html = renderToStaticMarkup(React.createElement(StudentSkillGap, { student, onNavigateTab: () => undefined }));
  assert.match(html, /provisional; review needed/);
  assert.match(html, /reviewed/);
  assert.match(html, /review status not recorded/);
  assert.doesNotMatch(html, /Verified in Profile|Skills to Acquire/);
});

test('Incomplete Skill-Gap profiles keep required skills unassessed and distinguish null from zero', () => {
  const student = studentRecord({ Technical_Skills: ['Public Speaking'], isProfileCompleted: false });
  const recommendation = recommendCareersForStudent(student)[0];
  const html = renderToStaticMarkup(React.createElement(StudentSkillGap, { student, onNavigateTab: () => undefined }));
  assert.equal(recommendation.matchScore, null);
  assert.ok(recommendation.unassessedRequiredSkills.length > 0);
  assert.equal(recommendation.missingRequiredSkills.length, 0);
  assert.match(html, /profile is incomplete/i);
  assert.match(html, /Not enough information yet/);
  assert.match(html, /Required skills not assessed/);
  assert.match(html, /Required skills not yet evidenced/);
  assert.doesNotMatch(html, /null%|0% evidence match/);
});

test('Skill-Gap Diagnostic contains no legacy matcher or nonfunctional roadmap action', () => {
  const source = readFileSync('src/components/student/StudentSkillGap.tsx', 'utf8');
  assert.doesNotMatch(source, /readinessService|getCareerPathRecommendations|getSkillGaps|salaryRange|growthOutlook|typicalEmployers/);
  assert.doesNotMatch(source, /Add to Roadmap|Generate Roadmap/);
  assert.match(source, /Learning interventions and roadmap progress are not tracked here/);
});

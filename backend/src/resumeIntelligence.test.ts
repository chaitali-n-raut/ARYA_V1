import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseResumeText } from './resumeParser';
import { applyResumeReview, buildResumeReview } from '../../src/services/resumeProfileMapping';
import { ExtractedResumeData, StudentRecord } from '../../src/types';

const emptyStudent=():StudentRecord=>({Student_ID:'fixture-only',Full_Name:'Synthetic Student',Email:'synthetic@example.test',Phone:'',College:'Fixture Institute',Department:'Computing',Branch:'Computing',Year:3,Section:'A',Graduation_Year:2027,CGPA:0,Attendance_Percentage:0,Backlogs:0,Technical_Skills:['Manually added'],Certifications:[],Internships:[],Projects:['Existing manual project'],Coding_Activity:{platform:'',problemsSolved:12,contestRating:0,leetcodeSolved:0,leetcodeRating:0,codechefSolved:0,codechefRating:0},Aptitude_Score:0,Communication_Score:0,Class_Teacher:'',Mentor:'',Location:''});
const regressionFixture=fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)),'fixtures/aarav-resume-regression.txt'),'utf8');

test('Aarav synthetic regression fixture extracts, serializes, reviews and additively maps all expected records',()=>{
  const parsed=parseResumeText(regressionFixture);
  assert.equal(parsed.internshipsDetailed.length,2);
  assert.deepEqual(parsed.internshipsDetailed.map(item=>item.role),['Data Analytics Intern','Python Development Intern']);
  assert.deepEqual(parsed.internshipsDetailed.map(item=>item.context),['Academic Demo Experience','Academic Demo Experience']);
  assert.deepEqual(parsed.internshipsDetailed.map(item=>item.duration),['2 months','1 month']);
  assert.deepEqual(parsed.internshipsDetailed.map(item=>item.year),[2026,2025]);
  assert.ok(parsed.internshipsDetailed.every(item=>item.company===null&&item.experienceType==='Academic Demo Internship'&&item.evidence[0].sourceText.includes('Academic Demo Experience')));
  assert.ok(parsed.internshipsDetailed[0].technologies.includes('Exploratory Data Analysis'));
  assert.ok(parsed.internshipsDetailed[1].technologies.includes('Git'));
  assert.deepEqual(parsed.certificationsDetailed.map(item=>item.name),['Python for Data Science','SQL Fundamentals','Machine Learning Foundations','Power BI Data Visualization']);
  assert.ok(parsed.certificationsDetailed.every(item=>item.issuer===null&&item.issueDate===null&&item.credentialId===null&&item.evidence.length>0));
  assert.deepEqual(parsed.achievementsDetailed,[]);
  assert.equal(parsed.codingProblemsSolved,250);assert.equal(parsed.leetcodeRating,null);assert.equal(parsed.attendance,92);assert.equal(parsed.backlogs,0);
  assert.equal(parsed.sectionDiagnostics.internships.status,'records_found');assert.equal(parsed.sectionDiagnostics.certifications.recordCount,4);
  assert.equal(parsed.sectionDiagnostics.achievements.status,'not_detected');
  assert.deepEqual(parsed.projectsDetailed.map(item=>item.title),['Student Placement Readiness Analytics Dashboard','Machine Learning-Based Student Performance Analysis','Retail Sales Exploratory Data Analysis']);

  // Mirrors JSON serialization in the resume upload API, then the exact frontend review mapper.
  const apiExtracted=JSON.parse(JSON.stringify(parsed));
  assert.equal(apiExtracted.internshipsDetailed.length,2);assert.equal(apiExtracted.certificationsDetailed.length,4);
  assert.equal(apiExtracted.resumeActivities.length,0);assert.equal(apiExtracted.achievementsDetailed.length,0);
  const student=emptyStudent();student.Certifications=['Manual certification'];student.Internships=['Manual internship'];
  const review=buildResumeReview(apiExtracted as ExtractedResumeData,student);
  const internships=review.filter(item=>item.section==='Internship Experience');const certifications=review.filter(item=>item.section==='Industry Certifications');
  assert.equal(internships.length,2);assert.equal(certifications.length,4);
  assert.ok(internships[0].label.includes('Academic Demo Experience'));assert.ok(internships[1].label.includes('Python Development Intern'));
  for(const item of [...internships,...certifications])item.selected=true;
  const applied=applyResumeReview(student,review);
  assert.equal(applied.InternshipsDetailed?.length,2);assert.equal(applied.CertificationsDetailed?.length,4);
  assert.ok(applied.Internships.includes('Manual internship'));assert.ok(applied.Certifications.includes('Manual certification'));
  assert.ok(applied.Projects.includes('Existing manual project'));assert.ok(applied.Achievements?.every(value=>value==='Manual award')||!applied.Achievements?.length);
  const reapplied=applyResumeReview(applied,review);
  assert.equal(reapplied.InternshipsDetailed?.length,2);assert.equal(reapplied.CertificationsDetailed?.length,4);
  assert.equal(reapplied.Internships.filter(value=>value==='Manual internship').length,1);
});

test('section parser separates projects and industry internships and retains evidence',()=>{
  const parsed=parseResumeText([
    'Skills','Python, React, Node.js, MySQL','Projects',
    'Student Placement Analytics','Built a web application using React, Node.js and MySQL for managing student records.',
    'Heart Disease Prediction','Trained a classification model using Python and scikit-learn to help identify risk.',
    'Industry Internships','Acme Labs - Data Analyst Intern | Jan 2025 - Mar 2025','Created weekly reports using Python and Power BI.',
    'Research Org - Machine Learning Intern | Jun 2025 - Aug 2025','Developed a document classifier using Python.',
    'LeetCode: 120 problems solved, contest rating: 1640','CodeChef: 45 problems solved, rating: 1510',
    'Certifications','Power BI Data Analyst - Microsoft - 2025','Achievements','Finalist, Campus Analytics Hackathon'
  ].join('\n'));
  assert.equal(parsed.projectsDetailed?.length,2);
  assert.deepEqual(parsed.projectsDetailed?.map(item=>item.title),['Student Placement Analytics','Heart Disease Prediction']);
  assert.ok(parsed.projectsDetailed?.every(item=>item.description.method==='rule_based_fallback'&&item.evidence.length>0));
  assert.equal(parsed.internshipsDetailed?.length,2);
  assert.ok(parsed.internshipsDetailed?.every(item=>item.company&&item.role));
  assert.equal(parsed.internshipsDetailed?.[0].startDate,'Jan 2025');
  assert.equal(parsed.internshipsDetailed?.[0].endDate,'Mar 2025');
  assert.equal(parsed.leetcodeSolved,120);assert.equal(parsed.leetcodeRating,1640);
  assert.equal(parsed.codechefSolved,45);assert.equal(parsed.codechefRating,1510);
  assert.equal(parsed.aptitudeScore,null);assert.equal(parsed.communicationScore,null);
  assert.equal(parsed.certificationsDetailed?.[0].issuer,'Microsoft');
  assert.ok(parsed.achievements?.includes('Finalist, Campus Analytics Hackathon'));
  assert.ok(parsed.evidence?.technicalSkills);
});

test('missing competitive platform counts remain null while generic count is separate',()=>{
  const parsed=parseResumeText('Coding problems solved: 250\nLeetCode profile: https://leetcode.com/u/sample/');
  assert.equal(parsed.codingProblemsSolved,250);
  assert.equal(parsed.leetcodeSolved,null);
  assert.equal(parsed.codechefSolved,null);
});

test('alternate section headings and multiline records extract internships, certifications, awards and activities',()=>{
  const parsed=parseResumeText([
    'INTERNSHIP EXPERIENCE:',
    'Software Development Intern – ABC Technologies',
    'June 2025 – August 2025',
    'Worked on developing a student management web application using React, Node.js and MySQL.',
    'Implemented authentication and database integration.',
    'INDUSTRY CERTIFICATIONS',
    'Python for Data Science – NPTEL – 2025',
    'Microsoft Azure Fundamentals (AZ-900)','Issued by Microsoft','Credential ID: ABC123',
    'AWARDS AND ACHIEVEMENTS',
    'Winner of the Campus Innovation Hackathon, organized by Example University, 2024',
    'POSITIONS OF RESPONSIBILITY',
    'Technical Club President','Led weekly coding workshops for club members.'
  ].join('\n'));
  assert.equal(parsed.internshipsDetailed.length,1);
  const internship=parsed.internshipsDetailed[0];
  assert.equal(internship.company,'ABC Technologies');assert.equal(internship.role,'Software Development Intern');
  assert.equal(internship.startDate,'June 2025');assert.equal(internship.endDate,'August 2025');
  assert.ok(internship.technologies.includes('React'));assert.ok(internship.responsibilities.length>=1);
  assert.ok(internship.evidence[0].sourceText.includes('Implemented authentication'));
  assert.equal(parsed.certificationsDetailed.length,2);
  assert.equal(parsed.certificationsDetailed[0].issuer,'NPTEL');
  assert.equal(parsed.certificationsDetailed[0].issueDate,'2025');
  assert.equal(parsed.certificationsDetailed[1].issuer,'Microsoft');
  assert.equal(parsed.certificationsDetailed[1].credentialId,'ABC123');
  assert.equal(parsed.achievementsDetailed.length,1);
  assert.match(parsed.achievementsDetailed[0].recognition||'',/Winner/i);
  assert.ok(parsed.resumeActivities.some(activity=>activity.category==='positions_of_responsibility'));
});

test('case, numbering, separators and alternate workshop/research headings are recognized without inventing records',()=>{
  const parsed=parseResumeText([
    '1.  courses AND certifications :','',
    'TECHNICAL TRAINING','Cloud Security Workshop','Organized by Example Institute | March 2024',
    'Research Experience','Campus Accessibility Study','Presented findings at Example Symposium, 2025',
    'Extracurricular Activities','Volunteer tutor at Community Center.'
  ].join('\n'));
  assert.equal(parsed.certificationsDetailed.length,0);
  assert.ok(parsed.resumeActivities.some(activity=>activity.category==='workshops_training'));
  assert.ok(parsed.resumeActivities.some(activity=>activity.category==='publications_research'));
  assert.ok(parsed.resumeActivities.some(activity=>activity.category==='extracurricular'));
  const empty=parseResumeText('Summary\nSeeking opportunities in software engineering.');
  assert.equal(empty.internshipsDetailed.length,0);assert.equal(empty.certificationsDetailed.length,0);assert.equal(empty.achievementsDetailed.length,0);
});

test('student review applies only selected fields, preserves manual entries and avoids re-upload duplicates',()=>{
  const parsed=parseResumeText('Skills\nPython, React\nProjects\nStudent Placement Analytics\nBuilt a web app using React and Python to manage records.');
  const student=emptyStudent();
  const review=buildResumeReview(parsed as unknown as ExtractedResumeData,student);
  for(const item of review)if(item.key==='Technical_Skills'||item.recordType==='project')item.selected=true;
  const next=applyResumeReview(student,review);
  assert.ok(next.Technical_Skills.includes('Manually added'));
  assert.ok(next.Projects.includes('Existing manual project'));
  assert.equal(next.Projects.length,2);
  assert.equal(next.Aptitude_Score,0);assert.equal(next.Communication_Score,0);
  const repeated=applyResumeReview(next,review);
  assert.equal(repeated.Projects.length,2);
  assert.equal(repeated.ProjectsDetailed?.length,1);
});

test('review maps certifications, achievements, and additional activities into additive profile fields',()=>{
  const parsed=parseResumeText([
    'Professional Certifications','Cloud Security Essentials - Example Institute - 2024',
    'Awards and Achievements','Winner of the Example Cloud Challenge, 2025',
    'Workshops and Training','Cloud Security Workshop','Organized by Example Institute, March 2024',
    'Publications and Research','Campus Accessibility Study','Presented at Example Symposium, 2025'
  ].join('\n'));
  const student=emptyStudent();student.Certifications=['Manual certification'];student.Achievements=['Manual award'];
  const review=buildResumeReview(parsed as unknown as ExtractedResumeData,student);
  for(const item of review)if(['certification','achievement','activity'].includes(item.recordType||''))item.selected=true;
  const next=applyResumeReview(student,review);
  assert.ok(next.Certifications.includes('Manual certification'));assert.ok(next.Certifications.includes('Cloud Security Essentials - Example Institute'));
  assert.ok(next.Achievements?.includes('Manual award'));assert.ok(next.Achievements?.some(value=>value.includes('Winner of the Example Cloud Challenge')));
  assert.ok(next.AchievementsDetailed?.length===1);
  assert.ok(next.ResumeActivities?.workshops_training?.length===1);
  assert.ok(next.ResumeActivities?.publications_research?.length===1);
  const removed=review.filter(item=>item.recordType!=='activity'||item.record.category!=='workshops_training');
  const withoutWorkshop=applyResumeReview(student,removed);
  assert.equal(withoutWorkshop.ResumeActivities?.workshops_training,undefined);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ExtractedResumeData, StudentRecord } from '../types';
import { applyResumeReview, buildResumeReview } from './resumeProfileMapping';

const student:StudentRecord={
  Student_ID:'TEST-1',Full_Name:'Example Student',Email:'example@student.test',Phone:'',College:'Demo',Department:'CSE',Branch:'CSE',Year:3,Section:'A',Graduation_Year:2027,
  CGPA:8.5,Attendance_Percentage:90,Backlogs:0,Technical_Skills:['Python','SQL'],Certifications:[],Internships:[],Projects:[],
  Coding_Activity:{platform:'LeetCode',problemsSolved:0,contestRating:0},Aptitude_Score:0,Communication_Score:0,Class_Teacher:'',Mentor:'',Location:'',isProfileCompleted:true
};
const extracted:ExtractedResumeData={
  fullName:null,email:null,phone:null,degree:null,institution:null,department:null,graduationYear:null,cgpa:8.4,attendance:null,backlogs:null,semesterGrades:[],
  technicalSkills:['Python','Power BI','Excel'],projects:['Analytics Project'],certifications:[],internships:[],codingProblemsSolved:null,leetcodeSolved:null,codechefSolved:null,aptitudeScore:null,communicationScore:null
};

test('review defaults to unselected and protects existing scalar values',()=>{
  const review=buildResumeReview(extracted,student);
  const cgpa=review.find(item=>item.key==='CGPA');
  assert.equal(cgpa?.existing,'8.5');assert.equal(cgpa?.value,'8.4');assert.equal(cgpa?.selected,false);
  assert.equal(applyResumeReview(student,review).CGPA,8.5);
});

test('explicit scalar selection applies resume value and records provenance',()=>{
  const review=buildResumeReview(extracted,student).map(item=>item.key==='CGPA'?{...item,selected:true}:item);
  const updated=applyResumeReview(student,review);
  assert.equal(updated.CGPA,8.4);assert.equal(updated.ResumeFieldSources?.CGPA,'resume');
});

test('selected list entries merge case-insensitively and missing fields stay absent',()=>{
  const review=buildResumeReview(extracted,student).map(item=>item.key==='Technical_Skills'||item.key==='Projects'?{...item,selected:true}:item);
  const updated=applyResumeReview(student,review);
  assert.deepEqual(updated.Technical_Skills,['Python','SQL','Power BI','Excel']);
  assert.deepEqual(updated.Projects,['Analytics Project']);
  assert.equal(updated.Attendance_Percentage,90);assert.deepEqual(updated.Semester_Grades,undefined);
});

test('selected academic, coding, assessment, and list values map without changing identity or creating semesters',()=>{
  const complete:ExtractedResumeData={
    ...extracted,cgpa:8.6,attendance:91,backlogs:0,graduationYear:2027,semesterGrades:[],
    technicalSkills:['Python','SQL'],projects:['Student Placement Analytics'],certifications:['Power BI Data Analyst'],
    internships:['DataWorks Solutions — Data Analytics Intern — 2 months'],codingProblemsSolved:150,leetcodeSolved:90,
    leetcodeRating:1650,codechefSolved:null,codechefRating:null,aptitudeScore:78,communicationScore:8
  };
  const review=buildResumeReview(complete,student).map(item=>({...item,selected:item.supported}));
  const updated=applyResumeReview(student,review);
  assert.equal(updated.Student_ID,student.Student_ID);assert.equal(updated.Email,student.Email);
  assert.equal(updated.CGPA,8.6);assert.equal(updated.Attendance_Percentage,91);assert.equal(updated.Backlogs,0);assert.equal(updated.Graduation_Year,2027);
  assert.deepEqual(updated.Coding_Activity,{...student.Coding_Activity,problemsSolved:150,leetcodeSolved:90,leetcodeRating:1650});
  assert.deepEqual(updated.Technical_Skills,['Python','SQL']);assert.deepEqual(updated.Projects,['Student Placement Analytics']);
  assert.deepEqual(updated.Certifications,['Power BI Data Analyst']);assert.deepEqual(updated.Internships,['DataWorks Solutions — Data Analytics Intern — 2 months']);
  assert.equal(updated.Aptitude_Score,78);assert.equal(updated.Communication_Score,8);assert.equal(updated.Semester_Grades,undefined);
});

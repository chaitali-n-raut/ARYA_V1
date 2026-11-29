import test from 'node:test';
import assert from 'node:assert/strict';
import { StudentRecord } from '../types';
import { getProfileCompletion } from './readinessService';

const base:StudentRecord={Student_ID:'QA',Full_Name:'QA',Email:'qa@example.invalid',Phone:'',College:'',Department:'CSE',Branch:'CSE',Year:2,Section:'A',Graduation_Year:2028,CGPA:8.2,Attendance_Percentage:90,Backlogs:0,Technical_Skills:[],Certifications:[],Internships:[],Projects:[],Coding_Activity:{platform:'',problemsSolved:0,contestRating:0},Aptitude_Score:0,Communication_Score:0,Class_Teacher:'',Mentor:'',Location:''};

test('profile completion counts only populated sections and requires a stored resume',()=>{
  const initial=getProfileCompletion(base);
  assert.equal(initial.percentage,13);
  assert.ok(initial.sections.every(section=>section.id!=='resume'||!section.complete));
  const completed=getProfileCompletion({...base,Technical_Skills:['TypeScript'],Projects:['Project'],Certifications:['Cert'],Internships:['Internship'],Coding_Activity:{platform:'',problemsSolved:3,contestRating:0},Aptitude_Score:70,Communication_Score:7,ResumeUploaded:true,ResumeFileName:'resume.pdf',ResumeStorageKey:'stored.pdf'});
  assert.equal(completed.percentage,100);
  assert.ok(completed.sections.every(section=>section.complete));
});

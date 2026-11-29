import { test } from 'node:test';
import assert from 'node:assert/strict';
import { StudentRecord, StudentResume } from '../types';
import { getDefaultResumeForRole, getStudentResumes, withResumeLibrary } from './resumeLibrary';

const base:StudentRecord={Student_ID:'STU-1',Full_Name:'Student',Email:'student@test.invalid',Phone:'',College:'College',Department:'CSE',Branch:'CSE',Year:3,Section:'A',Graduation_Year:2027,CGPA:8,Attendance_Percentage:90,Backlogs:0,Technical_Skills:[],Certifications:[],Internships:[],Projects:[],Coding_Activity:{platform:'',problemsSolved:0,contestRating:0},Aptitude_Score:0,Communication_Score:0,Class_Teacher:'',Mentor:'',Location:''};
const resume=(resumeId:string,label:string,targetRole:string,isDefault=false):StudentResume=>({resumeId,label,targetRole,fileName:`${label}.pdf`,storageKey:`${resumeId}.pdf`,uploadedAt:'2026-10-08T00:00:00Z',parsingStatus:'PARSED',isDefault});

test('legacy single-resume records normalize to one compatible library item',()=>{
  const items=getStudentResumes({...base,ResumeUploaded:true,ResumeFileName:'Old.pdf',ResumeStorageKey:'old.pdf',ResumeParsingStatus:'PARSED'});
  assert.equal(items.length,1);assert.equal(items[0].resumeId,'legacy-old.pdf');assert.equal(items[0].isDefault,true);
});

test('role match wins as suggested selection and otherwise default is used',()=>{
  const items=[resume('data','Data Analyst Resume','Data Analyst'),resume('dev','Developer Resume','Software Developer',true)];
  assert.equal(getDefaultResumeForRole(items,'Data Analyst')?.resumeId,'data');
  assert.equal(getDefaultResumeForRole(items,'ML Engineer')?.resumeId,'dev');
  assert.equal(getDefaultResumeForRole([items[0]],'ML Engineer'),undefined);
});

test('library metadata synchronizes the legacy default fields without changing profile identity',()=>{
  const updated=withResumeLibrary(base,[resume('data','Data Analyst Resume','Data Analyst',true)]);
  assert.equal(updated.Student_ID,base.Student_ID);assert.equal(updated.Email,base.Email);
  assert.equal(updated.ResumeFileName,'Data Analyst Resume.pdf');assert.equal(updated.ResumeStorageKey,'data.pdf');
});

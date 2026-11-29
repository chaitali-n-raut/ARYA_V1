import test from 'node:test';
import assert from 'node:assert/strict';
import { generateLocalGuidance } from './guidanceEngine';

const model={placement_probability:0.32,prediction:0,threshold:0.4,dataset_type:'synthetic_demo'};
const complete={isProfileCompleted:true,CGPA:7.1,Attendance_Percentage:70,Backlogs:1,Aptitude_Score:45,
  Communication_Score:5,Technical_Skills:[],Projects:[],Internships:[],Certifications:[],Coding_Activity:{problemsSolved:12},Target_Role:'Software Engineer'};

test('guidance prioritizes an active backlog and never invents completion',()=>{
  const result=generateLocalGuidance(complete,model);
  assert.equal(result.guidance[0].id,'backlogs');
  assert.equal(result.guidance[0].priority,'Critical');
  assert.ok(result.guidance.every(item=>item.status!=='completed'));
  assert.match(result.summary,/synthetic demonstration data/);
});

test('missing profile values are labeled not recorded',()=>{
  const result=generateLocalGuidance({},model);
  assert.ok(result.guidance.some(item=>item.id==='cgpa-unrecorded'&&item.status==='not_recorded'));
  assert.ok(result.guidance.every(item=>item.status!=='completed'));
});

test('registration defaults in an incomplete profile are treated as unknown',()=>{
  const result=generateLocalGuidance({isProfileCompleted:false,CGPA:0,Attendance_Percentage:0,Backlogs:0,
    Aptitude_Score:0,Communication_Score:0,Technical_Skills:[],Projects:[],Internships:[],Certifications:[],
    Coding_Activity:{problemsSolved:0}},{});
  assert.ok(result.guidance.some(item=>item.id==='cgpa-unrecorded'&&item.status==='not_recorded'));
  assert.ok(result.guidance.some(item=>item.id==='backlogs-unrecorded'&&item.status==='not_recorded'));
  assert.ok(result.guidance.every(item=>item.status==='not_recorded'));
  assert.match(result.summary,/estimate is unavailable/);
});

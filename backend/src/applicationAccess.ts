import { checkDriveEligibility } from './branch';

export function visibleApplications(input:{applications:any[];tenantId:string;role:string;studentId?:string;assignedStudentIds?:Set<string>;assignedDriveIds?:Set<string>;students:any[];drives:any[]}):any[]{
  const tenant=input.applications.filter(application=>application.tenantId===input.tenantId);let visible:any[];
  if(input.role==='student')visible=tenant.filter(application=>String(application.studentId).toUpperCase()===String(input.studentId||'').toUpperCase());
  else if(input.role==='faculty'){const ids=input.assignedStudentIds||new Set<string>();visible=tenant.filter(application=>ids.has(String(application.studentId).toUpperCase())).map(({registrationAnswers:_answers,registrationQuestionsSnapshot:_questions,...rest})=>rest);}
  else if(input.role==='recruiter'){
    const driveIds=input.assignedDriveIds||new Set<string>();visible=tenant.filter(application=>{
      if(!driveIds.has(application.driveId))return false;const drive=input.drives.find(item=>item.tenantId===input.tenantId&&item.id===application.driveId);const student=input.students.find(item=>item.tenantId===input.tenantId&&String(item.Student_ID).toUpperCase()===String(application.studentId).toUpperCase());return !!drive&&!!student&&checkDriveEligibility(student,drive).eligible;
    }).map(({stageNotes:_notes,registrationAnswers:_answers,registrationQuestionsSnapshot:_questions,...rest})=>rest);
  }else visible=tenant;
  return visible;
}

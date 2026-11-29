import { validateRegistrationAnswers, validateRegistrationQuestions } from '../../src/services/driveRegistration';

export function validateDrive(drive:any):string|null{
  for(const [field,label] of [['companyName','Company name'],['role','Job title'],['description','Job description'],['location','Job location'],['packageLPA','CTC / package']] as const)if(!String(drive?.[field]||'').trim())return `${label} is required.`;
  const eligibility=drive.eligibility||{};
  const hasNumber=(value:unknown)=>value!==null&&value!==undefined&&!(typeof value==='string'&&!value.trim())&&Number.isFinite(Number(value));
  if(!hasNumber(eligibility.minCGPA)||Number(eligibility.minCGPA)<0||Number(eligibility.minCGPA)>10)return 'Minimum CGPA must be between 0 and 10.';
  if(!hasNumber(eligibility.maxBacklogs)||!Number.isInteger(Number(eligibility.maxBacklogs))||Number(eligibility.maxBacklogs)<0||Number(eligibility.maxBacklogs)>100)return 'Maximum backlogs must be a non-negative integer.';
  if(eligibility.minAttendance!==null&&eligibility.minAttendance!==undefined&&(!hasNumber(eligibility.minAttendance)||Number(eligibility.minAttendance)<0||Number(eligibility.minAttendance)>100))return 'Minimum attendance must be between 0 and 100.';
  if(!Number.isInteger(Number(eligibility.graduationYear))||Number(eligibility.graduationYear)<1900||Number(eligibility.graduationYear)>2200)return 'Graduation year is required and must be valid.';
  const questionsError=validateRegistrationQuestions(drive.registrationQuestions);if(questionsError)return questionsError;
  if(drive.registrationStart&&drive.applicationDeadline&&drive.registrationStart>drive.applicationDeadline)return 'Registration opening date must be on or before its deadline.';
  if(drive.applicationDeadline&&Number.isNaN(Date.parse(`${drive.applicationDeadline}T00:00:00Z`)))return 'Registration deadline must be a valid date.';
  return null;
}

export function validateApplicationSubmission(drive:any,body:any):{answers:Record<string,unknown>;error:string|null}{
  const questions=Array.isArray(drive.registrationQuestions)?drive.registrationQuestions:[];const result=validateRegistrationAnswers(questions,body?.registrationAnswers);
  const message=Object.values(result.errors)[0]||null;
  return{answers:result.answers,error:message};
}

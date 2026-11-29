import { JobApplication, PlacementDrive, StudentRecord } from '../../src/types';
import { formatRegistrationAnswer, registrationSpreadsheetColumns } from '../../src/services/registrationSpreadsheet';

export function safeCompanyCsvName(value:string):string{return value.normalize('NFKC').replace(/[^A-Za-z0-9_-]+/g,'_').replace(/^_+|_+$/g,'').slice(0,120)||'Company';}
function csvCell(value:unknown):string{let text=value===null||value===undefined?'':Array.isArray(value)?value.join('; '):typeof value==='object'?JSON.stringify(value):String(value);if(/^[\s\u0000-\u0020]*[=+\-@]/.test(text))text=`'${text}`;return `"${text.replace(/"/g,'""')}"`;}
export function buildSubmittedApplicationsCsv(drive:PlacementDrive,applications:JobApplication[],students:StudentRecord[]):{csv:string;filename:string;rowCount:number}{
  const submitted=applications.filter(application=>application.driveId===drive.id);const questionSnapshots=submitted.flatMap(application=>application.registrationQuestionsSnapshot||[]);const columns=registrationSpreadsheetColumns({...drive,registrationQuestions:[...(drive.registrationQuestions||[]),...questionSnapshots]});const studentById=new Map(students.map(student=>[String(student.Student_ID).toUpperCase(),student]));
  const rows=submitted.map(application=>{const student=studentById.get(String(application.studentId).toUpperCase());const answers=application.registrationAnswers||{};return columns.map(column=>{
    if(column.questionId)return formatRegistrationAnswer(answers[column.questionId]);
    switch(column.standard){case'studentId':return application.studentId;case'studentName':return student?.Full_Name||application.studentName;case'email':return student?.Email;case'phone':return student?.Phone;case'department':return student?.Department||student?.Branch;case'graduationYear':return student?.Graduation_Year;case'cgpa':return student?.CGPA;case'backlogs':return student?.Backlogs;case'attendance':return student?.Attendance_Percentage;case'company':return drive.companyName;case'role':return drive.role;case'registrationStatus':return'Registered';case'applicationStatus':return application.status;case'submittedAt':return application.appliedAt||application.appliedDate;case'resume':return application.resumeFileNameSnapshot||application.resumeFileName;default:return'';}
  });});
  const headers=columns.map(column=>column.label);
  return{csv:`\uFEFF${[headers,...rows].map(row=>row.map(csvCell).join(',')).join('\r\n')}`,filename:`${safeCompanyCsvName(drive.companyName)}_Registration_Responses.csv`,rowCount:rows.length};
}

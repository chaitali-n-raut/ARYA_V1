export interface SemesterGrade { semester:number; sgpa:number }

/** Normalize supported legacy `sem: "Sem N"` rows without generating absent semesters. */
export function normalizeSemesterGrades(value:unknown):SemesterGrade[]{
  if(!Array.isArray(value))throw new Error('Semester grades must be a list.');
  const seen=new Set<number>();
  return value.map((entry:any,index:number)=>{
    const raw=entry?.semester??entry?.sem;
    const match=typeof raw==='number'?String(raw):String(raw??'').match(/(?:semester|sem)?\s*(\d+)/i)?.[1];
    const semester=Number(match),sgpa=entry?.sgpa;
    if(!Number.isInteger(semester)||semester<1||semester>12)throw new Error(`Semester record ${index+1}: semester must be an integer from 1 to 12.`);
    if(seen.has(semester))throw new Error(`Semester ${semester} is recorded more than once.`);
    if(typeof sgpa!=='number'||!Number.isFinite(sgpa)||sgpa<0||sgpa>10)throw new Error(`Semester ${semester}: SGPA must be between 0 and 10.`);
    seen.add(semester);return {semester,sgpa};
  }).sort((a,b)=>a.semester-b.semester);
}

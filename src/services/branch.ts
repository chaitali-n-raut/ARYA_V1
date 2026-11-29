import { CAREER_SKILLS } from './careerGuidance/careerSkills';

/**
 * Branch names are compared by a normalised key so "Computer Science and Engineering",
 * "Computer Science & Engineering" and "CSE" all mean the same branch.
 * Keep in sync with backend/src/branch.ts.
 */
const ALIASES: Record<string, string> = {
  cse: 'computer science',
  cs: 'computer science',
  'computer engineering': 'computer science',
  it: 'information technology',
  ece: 'electronics and communication',
  aids: 'data science and ai',
  'ai and ds': 'data science and ai',
  'ai ds': 'data science and ai'
};

function normalizedBranchKey(value: unknown): string {
  let s = String(value ?? '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (ALIASES[s]) return ALIASES[s];
  s = s.replace(/^(b tech|btech|be|b e) /, '').replace(/ and engineering$/, '').replace(/ engineering$/, '').trim();
  return ALIASES[s] || s;
}

/** A bare legacy "Computer" label is resolved only with a specific persisted department. */
export function branchKey(value: unknown, corroboratingDepartment?: unknown): string {
  const key = normalizedBranchKey(value);
  if (key !== 'computer' || corroboratingDepartment === null || corroboratingDepartment === undefined) return key;
  const corroborated = normalizedBranchKey(corroboratingDepartment);
  return corroborated === 'computer science' ? corroborated : key;
}

export function sameBranch(a: unknown, b: unknown, studentDepartment?: unknown): boolean {
  const ka = branchKey(a);
  const kb = branchKey(b, studentDepartment);
  return !!ka && ka === kb;
}

function normalizeSkillLabel(value: unknown): string {
  return String(value ?? '')
    .normalize('NFKC')
    .toLocaleLowerCase()
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/\s*([.+#])\s*/g, '$1');
}

const skillAliases = new Map<string, Set<string>>();
for (const skill of CAREER_SKILLS) {
  for (const label of [skill.id, skill.name, ...skill.aliases]) {
    const normalized = normalizeSkillLabel(label);
    const ids = skillAliases.get(normalized) || new Set<string>();
    ids.add(skill.id);
    skillAliases.set(normalized, ids);
  }
}

function canonicalSkillKey(value: unknown): string {
  const normalized = normalizeSkillLabel(value);
  const ids = skillAliases.get(normalized);
  return ids?.size === 1 ? [...ids][0] : normalized;
}

function hasRequiredSkill(required: unknown, actualSkills: unknown[]): boolean {
  const requiredKey = canonicalSkillKey(required);
  return !!requiredKey && actualSkills.some(skill => canonicalSkillKey(skill) === requiredKey);
}

export function checkDriveEligibility(student:any,drive:any):{eligible:boolean;reasons:string[]}{
  const criteria=drive?.eligibility||{};const reasons:string[]=[];
  if(student?.tenantId&&drive?.tenantId&&student.tenantId!==drive.tenantId)reasons.push('Student belongs to a different institution');
  const checkNumber=(value:unknown,min:number,max:number)=>value!==null&&value!==undefined&&value!==''&&Number.isFinite(Number(value))&&Number(value)>=min&&Number(value)<=max;
  if(criteria.minCGPA!==null&&criteria.minCGPA!==undefined){if(!checkNumber(student?.CGPA,0,10))reasons.push('CGPA is missing or invalid');else if(Number(student.CGPA)<Number(criteria.minCGPA))reasons.push(`CGPA ${Number(student.CGPA).toFixed(2)} is below required minimum ${criteria.minCGPA}`);}
  if(criteria.maxBacklogs!==null&&criteria.maxBacklogs!==undefined){if(!checkNumber(student?.Backlogs,0,100))reasons.push('Active backlog count is missing or invalid');else if(Number(student.Backlogs)>Number(criteria.maxBacklogs))reasons.push(`Active backlogs ${student.Backlogs} exceed maximum ${criteria.maxBacklogs}`);}
  const branches=Array.isArray(criteria.allowedBranches)?criteria.allowedBranches.filter(Boolean):[];
  if(branches.length){if(!String(student?.Branch||'').trim())reasons.push('Department / branch is not recorded');else if(!branches.some((branch:unknown)=>sameBranch(branch,student.Branch,student?.accountDepartment||student?.Department)))reasons.push(`Branch '${student.Branch}' is not eligible for this drive`);}
  const graduationYears=Array.isArray(criteria.graduationYears)?criteria.graduationYears.map(Number).filter(Number.isInteger):[];const hasBatchCriteria=graduationYears.length>0||(criteria.graduationYear!==null&&criteria.graduationYear!==undefined&&Number(criteria.graduationYear)>0);
  if(hasBatchCriteria){if(!Number.isInteger(Number(student?.Graduation_Year))||Number(student.Graduation_Year)<1900)reasons.push('Graduation year is not recorded or invalid');else if(graduationYears.length&&!graduationYears.includes(Number(student.Graduation_Year)))reasons.push(`Graduation year ${student.Graduation_Year} is not in the eligible batches: ${graduationYears.join(', ')}`);else if(!graduationYears.length&&Number(student.Graduation_Year)!==Number(criteria.graduationYear))reasons.push(`Graduation year ${student.Graduation_Year} does not match required batch ${criteria.graduationYear}`);}
  if(criteria.minAttendance!==null&&criteria.minAttendance!==undefined){if(!checkNumber(student?.Attendance_Percentage,0,100))reasons.push('Attendance is missing or invalid');else if(Number(student.Attendance_Percentage)<Number(criteria.minAttendance))reasons.push(`Attendance ${student.Attendance_Percentage}% is below required minimum ${criteria.minAttendance}%`);}
  const required=Array.isArray(drive?.requiredSkills)?drive.requiredSkills.map((value:unknown)=>String(value).trim()).filter(Boolean):[];
  if(required.length){const actual=Array.isArray(student?.Technical_Skills)?student.Technical_Skills:[];if(!actual.some((value:unknown)=>canonicalSkillKey(value)))reasons.push(`Required skills are not recorded: ${required.join(', ')}`);else{const missing=required.filter((skill:string)=>!hasRequiredSkill(skill,actual));if(missing.length)reasons.push(`Required skills not recorded: ${missing.join(', ')}`);}}
  return{eligible:reasons.length===0,reasons};
}


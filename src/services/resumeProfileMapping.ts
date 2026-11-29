import { ExtractedResumeData, ResumeActivityCategory, ResumeActivityRecord, ResumeAchievementRecord, ResumeCertificationRecord, ResumeEvidence, ResumeInternshipRecord, ResumeProjectRecord, StudentRecord } from '../types';

export interface ResumeReviewItem {
  key:string; label:string; section:string; value:string; existing:string;
  selected:boolean; supported:boolean; list:boolean; evidence?:ResumeEvidence;
  recordType?:'project'|'internship'|'certification'|'achievement'|'activity'; record?:any; primaryField?:string;
  summaryValue?:string; summaryAccepted?:boolean; summaryMethod?:string;
}

const listValue=(value:unknown)=>Array.isArray(value)?value.map(String).join('\n'):'';
const shown=(value:unknown)=>value===null||value===undefined||value===''?'Not recorded':String(value);
const normalized=(value:string)=>value.trim().toLocaleLowerCase().replace(/\s+/g,' ');
export const mergeUniqueResumeEntries=(oldValues:string[],newValues:string[])=>[...oldValues,...newValues].reduce<string[]>((result,item)=>{
  const clean=item.trim();if(clean&&!result.some(existing=>normalized(existing)===normalized(clean)))result.push(clean);return result;
},[]);

function addValue(items:ResumeReviewItem[],key:string,label:string,section:string,value:unknown,existing:unknown,supported=true,list=false,evidence?:ResumeEvidence){
  const present=list?Array.isArray(value)&&value.length>0:value!==null&&value!==undefined&&value!=='';
  if(present)items.push({key,label,section,value:list?listValue(value):String(value),existing:list?listValue(existing):shown(existing),selected:false,supported,list,evidence});
}
function recordItem(items:ResumeReviewItem[],key:string,label:string,section:string,value:string,existing:string,recordType:ResumeReviewItem['recordType'],record:any,recordEvidence?:ResumeEvidence,primaryField?:string){
  items.push({key,label,section,value,existing,selected:false,supported:true,list:false,evidence:recordEvidence,recordType,record,primaryField,summaryValue:record?.description?.text||'',summaryAccepted:false,summaryMethod:record?.description?.method||'not-generated'});
}

export function buildResumeReview(data:ExtractedResumeData,student:StudentRecord):ResumeReviewItem[]{
  const items:ResumeReviewItem[]=[];const ev=data.evidence||{};
  addValue(items,'Full_Name','Full name','Personal and Contact Information',data.fullName,student.Full_Name,false,false,ev.fullName as ResumeEvidence|undefined);
  addValue(items,'Email','Email address','Personal and Contact Information',data.email,student.Email,false,false,ev.email as ResumeEvidence|undefined);
  addValue(items,'Phone','Phone','Personal and Contact Information',data.phone,student.Phone,true,false,ev.phone as ResumeEvidence|undefined);
  addValue(items,'Location','Location','Personal and Contact Information',data.location,student.Location,true,false,ev.location as ResumeEvidence|undefined);
  addValue(items,'Degree','Degree','Education',data.degree,student.Degree||null,true,false,ev.degree as ResumeEvidence|undefined);
  addValue(items,'Institution','College / university','Education',data.institution,student.College,false,false,ev.institution as ResumeEvidence|undefined);
  addValue(items,'Branch','Department / branch','Education',data.department,student.Branch||student.Department,true,false,ev.department as ResumeEvidence|undefined);
  addValue(items,'Graduation_Year','Graduation year','Education',data.graduationYear,student.Graduation_Year,true,false,ev.graduationYear as ResumeEvidence|undefined);
  addValue(items,'CGPA','CGPA / percentage','Education',data.cgpa,student.CGPA>0?student.CGPA:null,true,false,ev.cgpa as ResumeEvidence|undefined);
  addValue(items,'Attendance_Percentage','Attendance','Education',data.attendance,student.Attendance_Percentage>0?student.Attendance_Percentage:null,true,false,ev.attendance as ResumeEvidence|undefined);
  addValue(items,'Backlogs','Active backlogs','Education',data.backlogs,student.isProfileCompleted?student.Backlogs:null,true,false,ev.backlogs as ResumeEvidence|undefined);
  addValue(items,'Semester_Grades','Semester SGPA records','Education',data.semesterGrades,student.Semester_Grades||[],true,true,ev.semesterGrades as ResumeEvidence|undefined);
  const grouped=data.skillGroups||{};const skillDisplay=Object.entries(grouped).map(([group,values])=>`${group}: ${values.join(', ')}`).join('\n')||listValue(data.technicalSkills);
  addValue(items,'Technical_Skills','Categorized technical skills','Technical Skills',skillDisplay?skillDisplay.split('\n') :[],student.Technical_Skills,true,true,ev.technicalSkills as ResumeEvidence|undefined);
  const skillsItem=items.find(item=>item.key==='Technical_Skills');if(skillsItem)skillsItem.record=grouped;
  const projectRecords=(data.projectsDetailed||[]) as ResumeProjectRecord[];
  if(projectRecords.length)projectRecords.forEach((record,index)=>recordItem(items,index===0?'Projects':`Projects.${index}`,`Project ${index+1}: ${record.title||'Untitled project'}`,'Demonstrated Projects',record.title||'Untitled project',student.Projects?.join('\n')||'No existing project entries','project',record,record.evidence?.[0],'title'));
  else addValue(items,'Projects','Projects','Demonstrated Projects',data.projects,student.Projects,true,true,ev.projects as ResumeEvidence|undefined);
  const internshipRecords=(data.internshipsDetailed||[]) as ResumeInternshipRecord[];
  if(internshipRecords.length)internshipRecords.forEach((record,index)=>recordItem(items,index===0?'Internships':`Internships.${index}`,`Internship ${index+1}: ${record.experienceType?`${record.experienceType} · `:''}${record.role||record.company||'Industry experience'}${record.context?` (${record.context})`:''}`,'Internship Experience',[record.company,record.role].filter(Boolean).join(' - ')||'Internship experience',student.Internships?.join('\n')||'No existing internship entries','internship',record,record.evidence?.[0],record.role?'role':'company'));
  else addValue(items,'Internships','Internships','Internship Experience',data.internships,student.Internships,true,true,ev.internships as ResumeEvidence|undefined);
  const certifications=data.certificationsDetailed||[];
  if(certifications.length)certifications.forEach((record:any,index:number)=>recordItem(items,index===0?'Certifications':`Certifications.${index}`,`Certification ${index+1}: ${record.name}`,'Industry Certifications',record.name,student.Certifications?.join('\n')||'No existing certification entries','certification',record,record.evidence?.[0],'name'));
  else addValue(items,'Certifications','Certifications','Industry Certifications',data.certifications,student.Certifications,true,true,ev.certifications as ResumeEvidence|undefined);
  addValue(items,'Coding_Activity.problemsSolved','Total problems solved','Coding Profiles',data.codingProblemsSolved,student.Coding_Activity?.problemsSolved||null,true,false,ev.codingProblemsSolved as ResumeEvidence|undefined);
  addValue(items,'Coding_Activity.leetcodeSolved','LeetCode problems solved','Coding Profiles',data.leetcodeSolved,student.Coding_Activity?.leetcodeSolved||null,true,false,ev.leetcodeSolved as ResumeEvidence|undefined);
  addValue(items,'Coding_Activity.leetcodeRating','LeetCode contest rating','Coding Profiles',data.leetcodeRating,student.Coding_Activity?.leetcodeRating||null,true,false,ev.leetcodeRating as ResumeEvidence|undefined);
  addValue(items,'Coding_Activity.codechefSolved','CodeChef problems solved','Coding Profiles',data.codechefSolved,student.Coding_Activity?.codechefSolved||null,true,false,ev.codechefSolved as ResumeEvidence|undefined);
  addValue(items,'Coding_Activity.codechefRating','CodeChef contest rating','Coding Profiles',data.codechefRating,student.Coding_Activity?.codechefRating||null,true,false,ev.codechefRating as ResumeEvidence|undefined);
  for(const profile of data.competitiveProfiles||[])if(profile.profileUrl)addValue(items,`CompetitiveProfiles.${profile.platform}`,`${profile.platform} profile URL`,'Coding Profiles',profile.profileUrl,null,true,false,profile.evidence?.[0]);
  const detailedAchievements=(data.achievementsDetailed||[]) as ResumeAchievementRecord[];
  if(detailedAchievements.length)detailedAchievements.forEach((record,index)=>recordItem(items,`AchievementsDetailed.${index}`,`Achievement ${index+1}: ${record.title}`,'Achievements and Awards',record.title,(student.Achievements||[]).join('\n')||'No existing achievement entries','achievement',record,record.evidence?.[0],'title'));
  else addValue(items,'Achievements','Achievements and activities','Achievements and Awards',data.achievements,student.Achievements||[],true,true,ev.achievements as ResumeEvidence|undefined);
  const activitySection:Record<ResumeActivityCategory,string>={professional_experience:'Professional Experience',workshops_training:'Workshops and Training',positions_of_responsibility:'Positions of Responsibility',publications_research:'Publications and Research',extracurricular:'Extracurricular Activities',competitions:'Hackathons and Competitions'};
  for(const [index,record] of ((data.resumeActivities||[]) as ResumeActivityRecord[]).entries())recordItem(items,`ResumeActivities.${record.category}.${index}`,`${activitySection[record.category]} ${index+1}: ${record.title}`,activitySection[record.category],record.title,'No existing structured entry','activity',record,record.evidence?.[0],'title');
  return items;
}

function appendByIdentity(existing:string[],value:string,identity:string):string[]{
  const key=normalized(identity);if(!value.trim()||!key)return existing;
  if(existing.some(item=>normalized(item)===normalized(value)||normalized(item).startsWith(key)))return existing;
  return [...existing,value.trim()];
}
function saveEvidence(next:StudentRecord,item:ResumeReviewItem,value:unknown){
  if(!item.evidence)return;next.ResumeFieldEvidence={...(next.ResumeFieldEvidence||{}),[item.key]:{...item.evidence,value}};
}
function acceptedRecord<T extends {description?:any;evidence?:any[]}>(item:ResumeReviewItem,title:string):T{
  const summary=item.summaryAccepted?(item.summaryValue||'').trim():'';
  return {...item.record,[item.primaryField||'title']:title,description:{...(item.record?.description||{}),text:summary},evidence:item.evidence?[item.evidence]:item.record?.evidence||[]} as T;
}
function upsertRecord<T>(records:T[],record:T,identity:(item:T)=>string):T[]{
  const key=normalized(identity(record));const index=records.findIndex(item=>normalized(identity(item))===key);if(index<0)return [...records,record];
  const previous:any=records[index];const incoming:any=record;const merged={...incoming,...previous};
  for(const [field,value] of Object.entries(incoming))if((previous[field]===null||previous[field]===undefined||previous[field]===''||(Array.isArray(previous[field])&&!previous[field].length))&&value!==null&&value!==undefined&&value!==''&&(!Array.isArray(value)||value.length))merged[field]=value;
  if(incoming.description?.text&&(!previous.description?.text||previous.description?.method==='rule_based_fallback'))merged.description=incoming.description;
  if(incoming.evidence?.length)merged.evidence=[...(previous.evidence||[]),...incoming.evidence];
  const result=[...records];result[index]=merged;return result;
}

export function applyResumeReview(student:StudentRecord,items:ResumeReviewItem[]):StudentRecord{
  const selected=items.filter(item=>item.supported&&item.selected);
  const next:StudentRecord={...student,ResumeFieldSources:{...(student.ResumeFieldSources||{})},SkillGroups:{...(student.SkillGroups||{})}};
  for(const item of selected){const value=item.value.trim();
    if(item.recordType==='project'&&item.record){
      const sourceRecord:ResumeProjectRecord=item.record;const title=value||sourceRecord.title||'Project';const record=acceptedRecord<ResumeProjectRecord>(item,title);const summary=item.summaryAccepted?(item.summaryValue||'').trim():'';
      const profileValue=summary?`${title} - ${summary}`:title;next.Projects=appendByIdentity(next.Projects||[],profileValue,title);
      next.ProjectsDetailed=upsertRecord(next.ProjectsDetailed||[],record,x=>x.title||title);
      next.ResumeFieldSources!.Projects='resume';saveEvidence(next,item,title);continue;
    }
    if(item.recordType==='internship'&&item.record){
      const sourceRecord:ResumeInternshipRecord=item.record;const record=acceptedRecord<ResumeInternshipRecord>(item,value||sourceRecord.role||sourceRecord.company||'Industry internship');const summary=item.summaryAccepted?(item.summaryValue||'').trim():'';
      const roleValue=[record.company,record.role].filter(Boolean).join(' - ')||value;const identity=[record.company,record.role].filter(Boolean).join(' ');next.Internships=appendByIdentity(next.Internships||[],summary?`${roleValue}: ${summary}`:roleValue,identity||roleValue);
      next.InternshipsDetailed=upsertRecord(next.InternshipsDetailed||[],record,x=>[x.company,x.role].filter(Boolean).join(' '));
      next.ResumeFieldSources!.Internships='resume';saveEvidence(next,item,roleValue);continue;
    }
    if(item.recordType==='certification'&&item.record){
      const record=acceptedRecord<ResumeCertificationRecord>(item,value||item.record.name);next.Certifications=mergeUniqueResumeEntries(next.Certifications||[],[record.issuer?`${record.name} - ${record.issuer}`:record.name]);next.CertificationsDetailed=upsertRecord(next.CertificationsDetailed||[],record,x=>x.name);next.ResumeFieldSources!.Certifications='resume';saveEvidence(next,item,value);continue;
    }
    if(item.recordType==='achievement'&&item.record){
      const record=acceptedRecord<ResumeAchievementRecord>(item,value||item.record.title);next.Achievements=mergeUniqueResumeEntries(next.Achievements||[],[record.title]);next.AchievementsDetailed=upsertRecord(next.AchievementsDetailed||[],record,x=>x.title);next.ResumeFieldSources!.Achievements='resume';saveEvidence(next,item,value);continue;
    }
    if(item.recordType==='activity'&&item.record){
      const record=acceptedRecord<ResumeActivityRecord>(item,value||item.record.title);const current=next.ResumeActivities||{};const category=record.category;next.ResumeActivities={...current,[category]:upsertRecord(current[category]||[],record,x=>`${x.title}|${x.organization||''}|${x.role||''}`)};next.ResumeFieldSources![`ResumeActivities.${category}`]='resume';saveEvidence(next,item,record.title);continue;
    }
    if(item.list){
      if(item.key==='Semester_Grades'){
        const parsed=[...value.matchAll(/(?:Sem(?:ester)?\s*)?(\d{1,2})\s*[:=\-]\s*(\d(?:\.\d{1,2})?)/gi)].map(match=>({semester:Number(match[1]),sgpa:Number(match[2])}));
        for(const grade of parsed)if(grade.semester<1||grade.semester>12||grade.sgpa<0||grade.sgpa>10)throw new Error('Semester numbers must be 1-12 and SGPA must be 0-10.');
        const merged=[...(next.Semester_Grades||[])];for(const grade of parsed){const index=merged.findIndex(row=>row.semester===grade.semester);if(index>=0)merged[index]=grade;else merged.push(grade);}next.Semester_Grades=merged.sort((a,b)=>a.semester-b.semester);
      }else{
        const values=value.split(/\r?\n/).map(row=>row.trim()).filter(Boolean);
        if(item.key==='Technical_Skills'){next.Technical_Skills=mergeUniqueResumeEntries(next.Technical_Skills||[],values);next.SkillGroups={...(next.SkillGroups||{}),...(item.record||{})};}
        else if(item.key==='Projects')next.Projects=mergeUniqueResumeEntries(next.Projects||[],values);
        else if(item.key==='Certifications')next.Certifications=mergeUniqueResumeEntries(next.Certifications||[],values);
        else if(item.key==='Internships')next.Internships=mergeUniqueResumeEntries(next.Internships||[],values);
        else if(item.key==='Achievements')next.Achievements=mergeUniqueResumeEntries(next.Achievements||[],values);
      }
    }else if(['CGPA','Attendance_Percentage','Backlogs','Graduation_Year','Coding_Activity.problemsSolved','Coding_Activity.leetcodeSolved','Coding_Activity.leetcodeRating','Coding_Activity.codechefSolved','Coding_Activity.codechefRating'].includes(item.key)){
      const n=Number(value);if(!Number.isFinite(n))throw new Error(`${item.label} must be a valid number.`);
      if(item.key==='CGPA'&&(n<0||n>10))throw new Error('CGPA must be between 0 and 10.');if(item.key==='Attendance_Percentage'&&(n<0||n>100))throw new Error('Attendance must be between 0 and 100.');if(item.key==='Backlogs'&&n<0)throw new Error('Backlogs cannot be negative.');if(item.key==='Graduation_Year'&&(!Number.isInteger(n)||n<1900||n>2200))throw new Error('Graduation year is invalid.');
      if(item.key==='CGPA')next.CGPA=n;if(item.key==='Attendance_Percentage')next.Attendance_Percentage=n;if(item.key==='Backlogs')next.Backlogs=n;if(item.key==='Graduation_Year')next.Graduation_Year=n;
      if(item.key.startsWith('Coding_Activity.')){const coding={...next.Coding_Activity};if(item.key.endsWith('problemsSolved'))coding.problemsSolved=n;if(item.key.endsWith('leetcodeSolved'))coding.leetcodeSolved=n;if(item.key.endsWith('leetcodeRating')){coding.leetcodeRating=n;if(coding.platform==='LeetCode')coding.contestRating=n;}if(item.key.endsWith('codechefSolved'))coding.codechefSolved=n;if(item.key.endsWith('codechefRating'))coding.codechefRating=n;next.Coding_Activity=coding;}
    }else if(item.key==='Phone')next.Phone=value;
    else if(item.key==='Location')next.Location=value;
    else if(item.key==='Full_Name')next.Full_Name=value;
    else if(item.key==='Degree')next.Degree=value;
    else if(item.key==='Branch'){next.Branch=value;next.Department=value;}
    else if(item.key.startsWith('CompetitiveProfiles.')){const platform=item.key.slice('CompetitiveProfiles.'.length);const profiles=[...(next.CompetitiveProfiles||[])];const existing=profiles.findIndex(x=>x.platform===platform);const profile={platform,problemsSolved:null,contestRating:null,stars:null,profileUrl:value,evidence:item.evidence?[item.evidence]:[]};if(existing>=0)profiles[existing]={...profiles[existing],profileUrl:value};else profiles.push(profile);next.CompetitiveProfiles=profiles;}
    saveEvidence(next,item,item.list?value:value);next.ResumeFieldSources![item.key]='resume';
  }
  return next;
}

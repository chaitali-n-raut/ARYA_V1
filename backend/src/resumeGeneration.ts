import { GoogleGenAI } from '@google/genai';
import {
  AchievementRecord, CertificationRecord, EnrichedResume, EvidenceRecord, GeneratedDescription,
  InternshipRecord, ProjectRecord, ResumeActivityCategory, ResumeActivityRecord
} from './resumeIntelligence';

const FALLBACK_NOTICE='Summaries use evidence-based local templates when Gemini is disabled, unavailable, or returns no source-validated additions. They are not AI-generated and must be reviewed by the student.';
type GeminiResponse={text?:string};
export interface GeminiTextClient { models:{generateContent:(params:any)=>Promise<GeminiResponse>} }
export interface ResumeGenerationOptions { enabled?:boolean; apiKey?:string; model?:string; client?:GeminiTextClient }

function safeModelDescription(value:unknown,sourceFacts:string[]):string|null{
  if(typeof value!=='string')return null;const text=value.replace(/\s+/g,' ').trim();if(text.length<35||text.length>900)return null;
  const source=sourceFacts.join(' ').toLocaleLowerCase();for(const number of text.match(/\b\d+(?:\.\d+)?%?\b/g)||[])if(!source.includes(number.toLocaleLowerCase()))return null;
  return text;
}
const normalized=(value:unknown)=>String(value??'').normalize('NFKC').toLocaleLowerCase().replace(/[^\p{L}\p{N}%+#.]+/gu,' ').replace(/\s+/g,' ').trim();
const string=(value:unknown,max=240)=>typeof value==='string'&&value.trim().length>0?value.trim().slice(0,max):null;
const strings=(value:unknown,maxItems=20)=>Array.isArray(value)?value.filter((x):x is string=>typeof x==='string').map(x=>x.trim()).filter(Boolean).slice(0,maxItems):[];
const nullableString={anyOf:[{type:'string'},{type:'null'}]};
const arrayOfStrings={type:'array',items:{type:'string'}};
const structuredResponseSchema={type:'object',properties:{
  internships:{type:'array',items:{type:'object',properties:{company:nullableString,role:nullableString,domain:nullableString,startDate:nullableString,endDate:nullableString,duration:nullableString,technologies:arrayOfStrings,responsibilities:arrayOfStrings,projects:arrayOfStrings,contributions:arrayOfStrings,achievements:arrayOfStrings,evidenceText:{type:'string'},description:{type:'string'}},required:['evidenceText']}},
  certifications:{type:'array',items:{type:'object',properties:{name:{type:'string'},issuer:nullableString,issueDate:nullableString,expirationDate:nullableString,credentialId:nullableString,credentialUrl:nullableString,domain:nullableString,skillsCovered:arrayOfStrings,evidenceText:{type:'string'},description:{type:'string'}},required:['name','evidenceText']}},
  achievements:{type:'array',items:{type:'object',properties:{title:{type:'string'},organization:nullableString,event:nullableString,date:nullableString,recognition:nullableString,category:nullableString,details:arrayOfStrings,evidenceText:{type:'string'},description:{type:'string'}},required:['title','evidenceText']}},
  activities:{type:'array',items:{type:'object',properties:{category:{type:'string',enum:['professional_experience','workshops_training','positions_of_responsibility','publications_research','extracurricular','competitions']},title:{type:'string'},organization:nullableString,role:nullableString,startDate:nullableString,endDate:nullableString,duration:nullableString,details:arrayOfStrings,technologies:arrayOfStrings,outcomes:arrayOfStrings,evidenceText:{type:'string'},description:{type:'string'}},required:['category','title','evidenceText']}},
  projectDescriptions:{type:'array',items:{type:'object',properties:{index:{type:'integer'},description:{type:'string'}},required:['index','description']}},
  internshipDescriptions:{type:'array',items:{type:'object',properties:{index:{type:'integer'},description:{type:'string'}},required:['index','description']}}
},required:['internships','certifications','achievements','activities','projectDescriptions','internshipDescriptions']};
function evidenceQuote(value:unknown,sections:Record<string,string>):{text:string;section:string}|null{
  if(typeof value!=='string'||value.trim().length<12||value.length>1800)return null;const quote=normalized(value);if(!quote)return null;
  for(const [section,source] of Object.entries(sections)){if(source&&normalized(source).includes(quote))return {text:value.trim(),section};}
  return null;
}
function supported(value:string|null,quote:string):string|null{return value&&normalized(quote).includes(normalized(value))?value:null;}
function newEvidence(value:unknown,quote:{text:string;section:string}):EvidenceRecord{return {value,sourceText:quote.text,section:quote.section,confidence:0.7,method:'model_assisted',needsReview:true};}
function generated(value:unknown,sourceFacts:string[],model:string):GeneratedDescription|null{const text=safeModelDescription(value,sourceFacts);return text?{text,method:'gemini',model,sourceFacts}:null;}
function modelRecords(raw:any,sections:Record<string,string>,model:string){
  const internships:InternshipRecord[]=[];const certifications:CertificationRecord[]=[];const achievements:AchievementRecord[]=[];const activities:ResumeActivityRecord[]=[];
  for(const item of Array.isArray(raw?.internships)?raw.internships:[]){
    const quote=evidenceQuote(item?.evidenceText,{internships:sections.internships||'',professionalExperience:sections.professionalExperience||''});if(!quote)continue;
    const role=supported(string(item.role),quote.text);const company=supported(string(item.company),quote.text);if(!role&&!company)continue;
    const startDate=supported(string(item.startDate,80),quote.text);const endDate=supported(string(item.endDate,80),quote.text);const duration=supported(string(item.duration,80),quote.text);const domain=supported(string(item.domain,100),quote.text);
    const technologies=strings(item.technologies).filter(value=>normalized(quote.text).includes(normalized(value)));
    const responsibilities=strings(item.responsibilities).filter(value=>normalized(quote.text).includes(normalized(value)));
    const projects=strings(item.projects).filter(value=>normalized(quote.text).includes(normalized(value)));
    const contributions=strings(item.contributions).filter(value=>normalized(quote.text).includes(normalized(value)));
    const achievementsText=strings(item.achievements).filter(value=>normalized(quote.text).includes(normalized(value)));
    const facts=[...responsibilities,...contributions,...achievementsText,...[company,role,duration,startDate,endDate].filter((value):value is string=>!!value),...technologies];const description=generated(item.description,facts,model)||{text:'',method:'rule_based_fallback' as const,sourceFacts:facts};
    internships.push({company,role,duration,startDate,endDate,domain,technologies,responsibilities,workPerformed:facts,projects,contributions,achievements:achievementsText,description,evidence:[newEvidence({company,role,duration,startDate,endDate,domain,technologies,responsibilities,projects,contributions,achievements:achievementsText},quote)]});
  }
  for(const item of Array.isArray(raw?.certifications)?raw.certifications:[]){
    const quote=evidenceQuote(item?.evidenceText,{certifications:sections.certifications||''});if(!quote)continue;
    const name=supported(string(item.name),quote.text);if(!name)continue;const issuer=supported(string(item.issuer),quote.text);const issueDate=supported(string(item.issueDate,80),quote.text);const expirationDate=supported(string(item.expirationDate,80),quote.text);const credentialId=supported(string(item.credentialId,100),quote.text);const credentialUrl=supported(string(item.credentialUrl,400),quote.text);
    const domain=supported(string(item.domain,100),quote.text);const skillsCovered=strings(item.skillsCovered).filter(value=>normalized(quote.text).includes(normalized(value)));const facts=[name,...(issuer?[issuer]:[]),...(issueDate?[issueDate]:[]),...skillsCovered];
    const description=generated(item.description,facts,model)||{text:'',method:'rule_based_fallback' as const,sourceFacts:facts};
    certifications.push({name,issuer,issueDate,expirationDate,credentialId,credentialUrl,domain,skillsCovered,description,evidence:[newEvidence({name,issuer,issueDate,expirationDate,credentialId,credentialUrl,domain,skillsCovered},quote)]});
  }
  for(const item of Array.isArray(raw?.achievements)?raw.achievements:[]){
    const quote=evidenceQuote(item?.evidenceText,{achievements:sections.achievements||'',competitions:sections.competitions||''});if(!quote)continue;
    const title=supported(string(item.title),quote.text);if(!title)continue;const organization=supported(string(item.organization),quote.text);const event=supported(string(item.event),quote.text);const date=supported(string(item.date,80),quote.text);const recognition=supported(string(item.recognition,160),quote.text);const category=supported(string(item.category,80),quote.text);
    const details=strings(item.details).filter(value=>normalized(quote.text).includes(normalized(value)));const facts=[title,...details,...[date,recognition,event,organization].filter((value):value is string=>!!value)];const description=generated(item.description,facts,model)||{text:'',method:'rule_based_fallback' as const,sourceFacts:facts};
    achievements.push({title,organization,event,date,recognition,category,details,description,evidence:[newEvidence({title,organization,event,date,recognition,category},quote)]});
  }
  const activityCategories:ResumeActivityCategory[]=['professional_experience','workshops_training','positions_of_responsibility','publications_research','extracurricular','competitions'];
  const activitySections:Record<ResumeActivityCategory,string>={professional_experience:sections.professionalExperience||'',workshops_training:sections.workshops||'',positions_of_responsibility:sections.leadership||'',publications_research:sections.publications||'',extracurricular:sections.extracurricular||'',competitions:sections.competitions||''};
  for(const item of Array.isArray(raw?.activities)?raw.activities:[]){
    if(!activityCategories.includes(item?.category))continue;const category=item.category as ResumeActivityCategory;const quote=evidenceQuote(item?.evidenceText,{[category]:activitySections[category]});if(!quote)continue;
    const title=supported(string(item.title),quote.text);if(!title)continue;const organization=supported(string(item.organization),quote.text);const role=supported(string(item.role),quote.text);const startDate=supported(string(item.startDate,80),quote.text);const endDate=supported(string(item.endDate,80),quote.text);const duration=supported(string(item.duration,80),quote.text);
    const details=strings(item.details).filter(value=>normalized(quote.text).includes(normalized(value)));const technologies=strings(item.technologies).filter(value=>normalized(quote.text).includes(normalized(value)));const outcomes=strings(item.outcomes).filter(value=>normalized(quote.text).includes(normalized(value)));
    const facts=[...details,...technologies,...outcomes];const description=generated(item.description,facts,model)||{text:'',method:'rule_based_fallback' as const,sourceFacts:facts};
    activities.push({category,title,organization,role,startDate,endDate,duration,details,technologies,outcomes,description,evidence:[newEvidence({title,organization,role,startDate,endDate,duration},quote)]});
  }
  const projectDescriptions:Array<{index:number;description:GeneratedDescription}>=[];const internshipDescriptions:Array<{index:number;description:GeneratedDescription}>=[];
  for(const item of Array.isArray(raw?.projectDescriptions)?raw.projectDescriptions:[]){const index=Number(item.index);if(Number.isInteger(index))projectDescriptions.push({index,description:{text:String(item.description||''),method:'gemini',model,sourceFacts:[]}});}
  for(const item of Array.isArray(raw?.internshipDescriptions)?raw.internshipDescriptions:[]){const index=Number(item.index);if(Number.isInteger(index))internshipDescriptions.push({index,description:{text:String(item.description||''),method:'gemini',model,sourceFacts:[]}});}
  return {internships,certifications,achievements,activities,projectDescriptions,internshipDescriptions};
}

function dedupe<T>(current:T[], additions:T[], identity:(item:T)=>string):T[]{const result=[...current];for(const item of additions){const key=normalized(identity(item));const index=result.findIndex(existing=>normalized(identity(existing))===key);if(index<0){result.push(item);continue;}const existing:any=result[index];const candidate:any=item;const merged:any={...existing};for(const [field,value] of Object.entries(candidate)){const present=merged[field] as any;if(field==='description'&&present?.method==='rule_based_fallback'&&(value as any)?.method==='gemini'){merged[field]=value;continue;}if((present===null||present===undefined||present===''||(Array.isArray(present)&&present.length===0))&&value!==null&&value!==undefined&&value!==''&&(!Array.isArray(value)||value.length))merged[field]=value;}if(Array.isArray(existing.evidence)&&Array.isArray(candidate.evidence))merged.evidence=[...existing.evidence,...candidate.evidence];result[index]=merged;}return result;}

export async function generateResumeDescriptions(data:EnrichedResume,options:ResumeGenerationOptions={}):Promise<EnrichedResume>{
  const enabled=options.enabled??String(process.env.RESUME_GENERATION_ENABLED||'').toLowerCase()==='true';const apiKey=options.apiKey??process.env.GEMINI_API_KEY??'';const model=options.model||process.env.RESUME_GEMINI_MODEL||'gemini-3.8-flash';
  const hasRelevantSections=Object.values(data.sectionTexts).some(value=>!!value?.trim());const hasRecords=data.projectsDetailed.length+data.internshipsDetailed.length+data.certificationsDetailed.length+data.achievementsDetailed.length+data.resumeActivities.length>0;
  if(!enabled||!apiKey||(!hasRelevantSections&&!hasRecords))return {...data,generation:{provider:'rule_based_fallback',enabled:false,notice:FALLBACK_NOTICE}};
  const client=options.client||new GoogleGenAI({apiKey});const sections=Object.fromEntries(Object.entries(data.sectionTexts).filter(([,value])=>!!value?.trim())) as Record<string,string>;
  try{
    const response=await client.models.generateContent({model,contents:JSON.stringify({
      task:'Extract resume records from the supplied non-personal resume sections and create concise professional descriptions. Return JSON with arrays internships, certifications, achievements, activities, projectDescriptions and internshipDescriptions. Every extracted record must contain evidenceText copied verbatim as one contiguous quote from its supplied section. Never infer missing values; use null. Each description must be a grounded paraphrase of its own evidence/source facts, with no invented facts or numbers. Use only these activity category values: professional_experience, workshops_training, positions_of_responsibility, publications_research, extracurricular, competitions. Keep projects separate and do not classify them as internships.',
      outputSchema:{internships:[{company:'string|null',role:'string|null',domain:'string|null',startDate:'string|null',endDate:'string|null',duration:'string|null',technologies:['string'],responsibilities:['verbatim source statement'],projects:['string'],contributions:['verbatim source statement'],achievements:['verbatim source statement'],evidenceText:'verbatim quote',description:'string'}],certifications:[{name:'string',issuer:'string|null',issueDate:'string|null',expirationDate:'string|null',credentialId:'string|null',credentialUrl:'string|null',domain:'string|null',skillsCovered:['verbatim terms'],evidenceText:'verbatim quote',description:'string'}],achievements:[{title:'string',organization:'string|null',event:'string|null',date:'string|null',recognition:'string|null',category:'string|null',details:['verbatim source statement'],evidenceText:'verbatim quote',description:'string'}],activities:[{category:'allowed category',title:'string',organization:'string|null',role:'string|null',startDate:'string|null',endDate:'string|null',duration:'string|null',details:['verbatim source statement'],technologies:['verbatim terms'],outcomes:['verbatim source statement'],evidenceText:'verbatim quote',description:'string'}],projectDescriptions:[{index:'number',description:'string'}],internshipDescriptions:[{index:'number',description:'string'}]},
      resumeSections:sections,
      projects:data.projectsDetailed.map((item,index)=>({index,title:item.title,category:item.category,technologies:item.technologies,sourceFacts:item.description.sourceFacts})),
      existingInternships:data.internshipsDetailed.map((item,index)=>({index,company:item.company,role:item.role,duration:item.duration,technologies:item.technologies,sourceFacts:item.description.sourceFacts}))
    }),config:{responseMimeType:'application/json',responseJsonSchema:structuredResponseSchema,temperature:0.15,httpOptions:{timeout:20000}}});
    const raw=response.text||'';const parsed=JSON.parse(raw.replace(/^```(?:json)?\s*|\s*```$/g,''));const extracted=modelRecords(parsed,sections,model);
    const projects=[...data.projectsDetailed];for(const item of extracted.projectDescriptions){const existing=projects[item.index];if(!existing)continue;const description=safeModelDescription(item.description.text,existing.description.sourceFacts);if(description)projects[item.index]={...existing,description:{...item.description,text:description,sourceFacts:existing.description.sourceFacts}};}
    const internships=[...data.internshipsDetailed];for(const item of extracted.internshipDescriptions){const existing=internships[item.index];if(!existing)continue;const description=safeModelDescription(item.description.text,existing.description.sourceFacts);if(description)internships[item.index]={...existing,description:{...item.description,text:description,sourceFacts:existing.description.sourceFacts}};}
    const mergedInternships=dedupe(internships,extracted.internships,item=>[item.company,item.role].filter(Boolean).join('|'));
    const mergedCertifications=dedupe(data.certificationsDetailed,extracted.certifications,item=>item.name);
    const mergedAchievements=dedupe(data.achievementsDetailed,extracted.achievements,item=>item.title);
    const mergedActivities=dedupe(data.resumeActivities,extracted.activities,item=>`${item.category}|${item.title}|${item.organization||''}`);
    const accepted=extracted.internships.length+extracted.certifications.length+extracted.achievements.length+extracted.activities.length+projects.filter((item,index)=>item.description.method==='gemini'&&data.projectsDetailed[index].description.method!=='gemini').length+mergedInternships.filter((item,index)=>item.description.method==='gemini'&&internships[index]?.description.method!=='gemini').length;
    if(!accepted)return {...data,generation:{provider:'rule_based_fallback',enabled:true,model,notice:FALLBACK_NOTICE}};
    const activityStatus:Record<string,number>={professionalExperience:mergedActivities.filter(item=>item.category==='professional_experience').length,workshops:mergedActivities.filter(item=>item.category==='workshops_training').length,leadership:mergedActivities.filter(item=>item.category==='positions_of_responsibility').length,publications:mergedActivities.filter(item=>item.category==='publications_research').length,extracurricular:mergedActivities.filter(item=>item.category==='extracurricular').length,competitions:mergedActivities.filter(item=>item.category==='competitions').length};
    const sectionDiagnostics={...data.sectionDiagnostics};for(const key of Object.keys(sectionDiagnostics)){const count=key==='internships'?mergedInternships.length:key==='certifications'?mergedCertifications.length:key==='achievements'?mergedAchievements.length:activityStatus[key]||0;sectionDiagnostics[key]={recordCount:count,status:count?'records_found':data.sectionTexts[key as keyof typeof data.sectionTexts]?.trim()?'present_no_records':'not_detected'};}
    return {...data,projectsDetailed:projects,internshipsDetailed:mergedInternships,certificationsDetailed:mergedCertifications,achievementsDetailed:mergedAchievements,achievements:dedupe(data.achievements,mergedAchievements.map(item=>item.title),item=>item),resumeActivities:mergedActivities,sectionDiagnostics,projects:projects.map(x=>`${x.title||'Project'} - ${x.description.text}`),internships:mergedInternships.map(x=>`${[x.company,x.role].filter(Boolean).join(' - ')||'Internship'}: ${x.description.text}`),certifications:mergedCertifications.map(x=>x.issuer?`${x.name} - ${x.issuer}`:x.name),generation:{provider:'gemini',enabled:true,model,notice:'Gemini-assisted structured extraction and draft descriptions were validated against quoted resume evidence. Student confirmation is required; generated text is not verified profile evidence.'}};
  }catch{
    return {...data,generation:{provider:'rule_based_fallback',enabled:true,model,notice:`Gemini was unavailable or returned an invalid response. ${FALLBACK_NOTICE}`}};
  }
}

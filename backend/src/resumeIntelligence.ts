import { ParsedResume } from './resumeParser';

export interface EvidenceRecord {
  value: unknown; sourceText: string; section: string; confidence: number;
  method: 'pattern' | 'section_parser' | 'model_assisted'; needsReview: boolean;
}
export interface GeneratedDescription { text: string; method: 'gemini' | 'rule_based_fallback'; model?: string; sourceFacts: string[]; }
export interface ProjectRecord {
  title: string | null; category: string | null; problem: string | null; objective: string | null;
  technologies: string[]; tools: string[]; features: string[]; implementation: string[];
  contribution: string | null; outcomes: string[]; description: GeneratedDescription; evidence: EvidenceRecord[];
}
export interface InternshipRecord {
  company: string | null; role: string | null; duration: string | null; startDate: string | null; endDate: string | null;
  context?: string | null; year?: number | null; experienceType?: string;
  domain: string | null; technologies: string[]; responsibilities: string[]; workPerformed: string[]; projects: string[]; contributions: string[]; achievements: string[];
  description: GeneratedDescription; evidence: EvidenceRecord[];
}
export interface CertificationRecord {
  name: string; issuer: string | null; issueDate: string | null; expirationDate: string | null;
  credentialId: string | null; credentialUrl: string | null; domain: string | null; skillsCovered: string[]; description: GeneratedDescription; evidence: EvidenceRecord[];
}
export type ResumeActivityCategory='professional_experience'|'workshops_training'|'positions_of_responsibility'|'publications_research'|'extracurricular'|'competitions';
export interface ResumeActivityRecord {
  category: ResumeActivityCategory; title: string; organization: string | null; role: string | null;
  startDate: string | null; endDate: string | null; duration: string | null;
  details: string[]; technologies: string[]; outcomes: string[];
  description: GeneratedDescription; evidence: EvidenceRecord[];
}
export interface AchievementRecord {
  title: string; organization: string | null; event: string | null; date: string | null;
  recognition: string | null; category: string | null; details: string[];
  description: GeneratedDescription; evidence: EvidenceRecord[];
}
export interface CompetitiveProfile {
  platform: string; problemsSolved: number | null; contestRating: number | null; stars: number | null;
  profileUrl: string | null; evidence: EvidenceRecord[];
}
export interface EnrichedResume extends ParsedResume {
  location: string | null;
  skillGroups: Record<string,string[]>;
  projectsDetailed: ProjectRecord[];
  internshipsDetailed: InternshipRecord[];
  certificationsDetailed: CertificationRecord[];
  achievementsDetailed: AchievementRecord[];
  resumeActivities: ResumeActivityRecord[];
  achievements: string[];
  competitiveProfiles: CompetitiveProfile[];
  evidence: Record<string,EvidenceRecord | EvidenceRecord[]>;
  sectionTexts: Partial<Record<string,string>>;
  sectionDiagnostics: Record<string,{status:'not_detected'|'records_found'|'present_no_records';recordCount:number}>;
}

const HEADINGS: Record<string,RegExp[]> = {
  skills:[/^(technical\s+)?skills?(?:\s+(?:&|and)\s+technologies)?$/i,/^technical\s+proficiencies$/i],
  projects:[/^(academic\s+|personal\s+|selected\s+)?projects?$/i,/^project\s+experience$/i],
  internships:[/^(internships?|internship\s+experience|industry\s+internships?|industry\s+experience|industrial\s+training|relevant\s+experience|training\s+experience)$/i],
  professionalExperience:[/^(work\s+experience|professional\s+experience|employment\s+history|experience)$/i],
  certifications:[/^(certifications?|certificates?|professional\s+certifications?|technical\s+certifications?|industry\s+certifications?|courses?\s+and\s+certifications?|licenses\s+and\s+certifications?|online\s+certifications?|certifications?\s+(?:&|and)\s+(?:professional\s+)?development)$/i],
  achievements:[/^(achievements?(?:\s+and\s+awards?)?|awards?(?:\s+and\s+achievements?)?|honou?rs?(?:\s+and\s+awards?)?|accomplishments?|academic\s+achievements?|professional\s+achievements?|recognitions?|scholarships?)$/i],
  workshops:[/^(workshops?(?:\s+and\s+training)?|training\s+and\s+workshops?|technical\s+training|courses\s+and\s+workshops?)$/i],
  leadership:[/^(positions?\s+of\s+responsibility|leadership\s+experience|leadership|responsibilities)$/i],
  publications:[/^(publications?(?:\s+and\s+research)?|research\s+experience|research\s+and\s+publications?)$/i],
  extracurricular:[/^(extracurricular(?:\s+activities)?|volunteering|community\s+service)$/i],
  competitions:[/^(competitions?|hackathons?|technical\s+competitions?)$/i],
  education:[/^(education|academic\s+background|academics?)$/i]
};
const STOP_WORDS=new Set(['built','created','developed','designed','implemented','engineered','worked','used','using','project','academic','personal','the','and','for','with','from','into','this','that','feature','application','system','platform','solution']);
const TECHNOLOGIES: Record<string,string[]> = {
  'Programming Languages':['JavaScript','TypeScript','Python','Java','C++','C#','C','Go','Golang','Rust','Kotlin','Swift','PHP','Ruby','R','SQL','HTML','CSS'],
  'Frontend Technologies':['React','Angular','Vue','Next.js','Svelte','Tailwind CSS','Bootstrap','HTML','CSS'],
  'Backend Technologies':['Node.js','Express','Django','Flask','FastAPI','Spring Boot','.NET','NestJS','REST API','GraphQL'],
  'Databases':['MySQL','PostgreSQL','MongoDB','SQLite','Redis','Firebase','Oracle'],
  'Frameworks and Libraries':['TensorFlow','PyTorch','scikit-learn','Pandas','NumPy','OpenCV','Mammoth','React'],
  'AI / ML':['Machine Learning','Deep Learning','NLP','Natural Language Processing','LLM','Generative AI','XGBoost','Keras'],
  'Cloud and DevOps':['AWS','Azure','Google Cloud','GCP','Docker','Kubernetes','Jenkins','GitHub Actions','CI/CD'],
  'Developer Tools':['Git','GitHub','VS Code','Postman','Jupyter','Linux','Figma'],
  'Other technical skills':['Power BI','Tableau','Excel','PowerPoint','Microsoft Office','MATLAB','Selenium','Playwright']
};
const clean=(value:string)=>value.replace(/\u0000/g,'').replace(/\s+/g,' ').trim();
const unique=(values:string[])=>[...new Map(values.map(value=>[clean(value).toLocaleLowerCase(),clean(value)])).values()].filter(Boolean);
const lines=(text:string)=>text.replace(/\r/g,'\n').split('\n').map(line=>line.replace(/\u00a0/g,' ').trim()).filter(Boolean);
const evidence=(value:unknown,sourceText:string,section:string,confidence:number,method:EvidenceRecord['method']='section_parser'):EvidenceRecord=>({value,sourceText:sourceText.slice(0,1600),section,confidence,method,needsReview:confidence<0.9});
const sentences=(value:string)=>value.split(/\n+|(?<=[.!?])\s+|\s*[•▪●‣]\s+/).map(clean).filter(x=>x.length>12);

function canonicalHeading(line:string):string|null{
  const heading=line.normalize('NFKC').replace(/^[\s•▪●‣◆◇★☆#*_~=-]+/,'').replace(/^\d{1,2}\s*[.)-]?\s*/,'').replace(/[\s:|#*_~=-]+$/,'').replace(/\s*[&|]\s*/g,' and ').replace(/\s+/g,' ').trim();
  for(const [key,patterns] of Object.entries(HEADINGS))if(patterns.some(pattern=>pattern.test(heading)))return key;
  return null;
}
function splitSections(text:string):Record<string,string[]>{
  const output:Record<string,string[]>={};let current='';
  for(const raw of text.replace(/\r/g,'\n').split('\n')){
    const line=raw.trim();const heading=canonicalHeading(line);
    if(heading){current=heading;output[current]||=[];const inline=line.match(/:\s*(.+)$/);if(inline?.[1])output[current].push(inline[1].trim());continue;}
    const genericHeading=line.normalize('NFKC').replace(/^[\s•▪●‣◆◇★☆#*_~=-]+/,'').replace(/^\d{1,2}\s*[.)-]?\s*/,'').replace(/\s*[:|#*_~=-]+$/,'').replace(/\s+/g,' ').trim();
    if(/^(?:profile|professional summary|summary|career objective|objective|contact|additional information|personal details|languages|references|declaration|interests|hobbies|soft skills|strengths)$/i.test(genericHeading)){current='';continue;}
    // Handle uppercase headings exported without a colon.
    if(!line.includes(':')&&/^[A-Z][A-Z &/()'-]{2,48}$/.test(line)){current='';continue;}
    if(current&&line)output[current].push(line.replace(/^[•▪●‣*\-]+\s*/,''));
  }
  return output;
}
function isTitleLine(value:string):boolean{
  const line=value.replace(/^[•▪●‣*\-]+\s*/,'').trim();if(line.length<4||line.length>110||/[.!?]$/.test(line))return false;
  const words=line.match(/[A-Za-z][A-Za-z0-9+#.-]*/g)||[];if(words.length<2||words.length>14)return false;
  const first=line.split(/\s+/)[0].toLowerCase();if(STOP_WORDS.has(first))return false;
  if(/^(responsibilit|technolog|tech stack|tools used|description|objective|features?)\b/i.test(line))return false;
  return words.filter(word=>/^[A-Z0-9]/.test(word)).length/words.length>=0.55;
}
function collectEntries(source:string[], kind:'project'|'internship'):string[][]{
  const entries:string[][]=[];let active:string[]=[];
  const start=(line:string)=>kind==='project'?isTitleLine(line):/\b(intern(ship)?|trainee|apprentice)\b/i.test(line)&&line.length<180;
  for(const raw of source){const line=raw.replace(/^[•▪●‣*\-]+\s*/,'').trim();if(!line)continue;
    if(start(line)&&active.length){if(kind==='internship'&&active.length===1&&isTitleLine(active[0])&&!/\b(intern(ship)?|trainee|apprentice)\b/i.test(active[0])){active.push(line);continue;}entries.push(active);active=[];}
    active.push(line);
  }
  if(active.length)entries.push(active);
  return entries;
}
function technologyGroups(source:string[]):Record<string,string[]>{
  const text=source.join(' ');const result:Record<string,string[]>={};
  for(const [group,terms] of Object.entries(TECHNOLOGIES)){
    const found=terms.filter(term=>new RegExp(`(^|[^a-z0-9+#])${term.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}([^a-z0-9+#]|$)`,'i').test(text));
    if(found.length)result[group]=unique(found);
  }
  return result;
}
function techTerms(source:string[]):string[]{return unique(Object.values(technologyGroups(source)).flat());}
function getProjectRecords(source:string[]):ProjectRecord[]{
  return collectEntries(source,'project').map(entry=>{
    const full=entry.join('\n');const first=entry[0]||'';
    const title=isTitleLine(first)?first.replace(/^(?:project(?:\s+title)?\s*:\s*)/i,'').split(/\s+[-|–—]\s+/)[0].trim():null;
    const content=[title?first.replace(title,'').replace(/^\s*[-|–—]\s*/, ''):first,...entry.slice(1)].filter(Boolean).join(' ');
    const facts=sentences(content);const tech=techTerms(entry);
    const action=facts.find(x=>/\b(develop|build|design|implement|create|engineer|train|analy[sz]e|automate|deploy|integrat|manage|optimi[sz]e|led|contribut)/i.test(x))||null;
    const purpose=facts.find(x=>/\b(aim|purpose|problem|address|help|enable|allow|support|solve|provide|platform|application|system|dashboard)/i.test(x))||facts[0]||null;
    const outcomes=facts.filter(x=>/\b(increased|reduced|improved|achieved|won|ranked|users|%|accuracy|precision|recall|saved|processed)\b/i.test(x));
    const features=facts.filter(x=>/\b(feature|allow|enable|support|include|provide|dashboard|authentication|recommendation|reporting|search|filter|upload|predict)/i.test(x)).slice(0,8);
    const category=/machine learning|deep learning|prediction|classification|neural|nlp/i.test(full)?'AI / Machine Learning':/mobile|android|ios|flutter|react native/i.test(full)?'Mobile Application':/website|web app|web application|frontend|backend|full.stack/i.test(full)?'Web Application':/iot|sensor|arduino|raspberry/i.test(full)?'IoT / Hardware':null;
    const problem=purpose&&/\b(problem|challenge|issue|need)\b/i.test(purpose)?purpose:null;
    const objective=purpose&&!problem?purpose:null;
    const sourceFacts=unique([...(purpose?[purpose]:[]),...(action?[action]:[]),...outcomes]).slice(0,6);
    const description=makeProjectFallback(title,category,sourceFacts,tech);
    const ev=[evidence(title,first,'Projects',title?0.82:0.42),...sourceFacts.map(f=>evidence(f,full,'Projects',0.72))];
    return {title,category,problem,objective,technologies:tech,tools:[],features,implementation:action?[action]:[],contribution:action,outcomes,description,evidence:ev};
  }).filter(record=>record.title||record.evidence.length>1);
}
function makeProjectFallback(title:string|null,category:string|null,facts:string[],technologies:string[]):GeneratedDescription{
  const name=title||'This project';const contribution=facts.find(x=>/\b(develop|build|design|implement|create|engineer|train|analy[sz]e|automate|deploy|integrat|manage|optimi[sz]e|led|contribut)/i.test(x));const purpose=facts.find(x=>/\b(aim|purpose|problem|address|help|enable|allow|support|solve|provide)\b/i.test(x))||facts.find(x=>x!==contribution);
  const first=`${name} is described in the resume as${category?` a ${category.toLowerCase()}`:' a project'}${purpose?`; its stated purpose is ${purpose.replace(/[.!?]+$/,'')}`:''}.`;
  const second=contribution?` The resume records that the candidate ${contribution.charAt(0).toLowerCase()+contribution.slice(1).replace(/[.!?]+$/,'')}.`:'';
  const third=technologies.length?` The documented implementation uses ${technologies.join(', ')}.`:'';
  return {text:`${first}${second}${third}`.replace(/\s+/g,' ').trim(),method:'rule_based_fallback',sourceFacts:facts};
}
function getInternships(source:string[]):InternshipRecord[]{
  const entries=collectEntries(source,'internship');
  return entries.map(entry=>{
    const full=entry.join('\n');const first=entry[0]||'';const headline=entry.find(line=>/\b(intern(ship)?|trainee|apprentice)\b/i.test(line))||first;
    const pipeParts=headline.split('|').map(clean);const titlePart=pipeParts[0]||headline;const context=titlePart.match(/\(([^)]+)\)/)?.[1]?.trim()||null;const roleFromTitle=titlePart.replace(/\s*\([^)]*\)/g,'').trim();
    const {organization:parsedOrg,role:parsedRole}=organizationAndRole(headline);let company=parsedOrg||(!/\b(intern(ship)?|trainee|apprentice)\b/i.test(first)?first:null),role=parsedRole;
    if(pipeParts.length>1&&context&&/\b(intern(ship)?|trainee|apprentice)\b/i.test(roleFromTitle)&&/\b\d+(?:\.\d+)?[- ]+(?:days?|months?|years?|weeks?)\b/i.test(pipeParts.slice(1).join(' '))){role=roleFromTitle;company=null;}
    if(context&&/academic\s+demo|demonstration/i.test(context))company=null;
    if(!company&&role&&pipeParts.length===1&&entry[1]&&!/^(?:duration|dates?|period|from|to|responsibilities|technologies|tools|domain)\s*:/i.test(entry[1])&&!recordDateRange(entry[1]).start&&!/^(worked|developed|built|created|implemented|responsible|contributed|supported|practiced|used|prepared|analyzed|created|\-)/i.test(entry[1]))company=entry[1];
    const rawDuration=full.match(/(?:duration\s*[:\-]?\s*)?(\d+(?:\.\d+)?)[\s-]+(days?|months?|years?|weeks?)\b/i);const duration=rawDuration?`${rawDuration[1]} ${rawDuration[2].toLocaleLowerCase()}${Number(rawDuration[1])===1?'':'s'}`:null;const dates=recordDateRange(full);const yearRaw=pipeParts.map(part=>part.match(/\b(?:19|20)\d{2}\b/)?.[0]).find(Boolean)||null;
    const facts=sentences(entry.slice(1).filter(line=>line!==company).join('\n'));const responsibilities=facts.filter(x=>/\b(responsib|built|develop|implement|design|analy[sz]e|support|maintain|collaborat|deliver|test|automate|research|contribut|work(?:ed)? on|task|manage|creat|practi[cs]|us(?:e|ed)|prepar|document|validat|debug|support|spreadsheet|visual summar|sql quer)/i.test(x));
    const achievements=facts.filter(x=>/\b(achiev|award|won|improv|increased|reduced|success|result|rank|\d+%)/i.test(x));const tech=unique([...techTerms(entry),...internshipSkillTerms(full)]);
    const projectLines=entry.filter(line=>/^project\s*:/i.test(line)).map(line=>line.replace(/^project\s*:\s*/i,''));const domain=full.match(/\bdomain\s*[:\-]\s*([^\r\n]+)/i)?.[1]?.trim()||null;
    const sourceFacts=unique([...responsibilities,...achievements]).slice(0,8);const description=makeInternshipFallback(company,role,duration,sourceFacts,tech);
    const demo=!!context&&/academic\s+demo|demonstration/i.test(context);const experienceType=demo?'Academic Demo Internship':'Internship';
    return {company,role,duration,startDate:dates.start,endDate:dates.end,year:yearRaw?Number(yearRaw):null,context,experienceType,domain,technologies:tech,responsibilities,workPerformed:facts,projects:projectLines,contributions:responsibilities,achievements,description,evidence:[evidence({company,role,duration,year:yearRaw?Number(yearRaw):null,context,experienceType},full,'Internships',company&&role?0.78:0.68)]};
  }).filter(x=>x.company||x.role);
}
function internshipSkillTerms(text:string):string[]{
  const terms:[RegExp,string][]=[[/\bdata preparation\b/i,'Data Preparation'],[/\bspreadsheet validation\b/i,'Spreadsheet Validation'],[/\bexploratory (?:data )?analysis\b/i,'Exploratory Data Analysis'],[/\bvisualizations?\b/i,'Visualizations'],[/\bvisual summaries\b/i,'Visual Summaries'],[/\bdata handling\b/i,'Data Handling'],[/\bdebugging\b/i,'Debugging'],[/\btechnical documentation\b/i,'Technical Documentation'],[/\bSQL\b/i,'SQL'],[/\bPython\b/i,'Python'],[/\bGit\b/i,'Git']];
  return terms.filter(([pattern])=>pattern.test(text)).map(([,label])=>label);
}
function makeInternshipFallback(company:string|null,role:string|null,duration:string|null,facts:string[],technologies:string[]):GeneratedDescription{
  const position=[role,company?`at ${company}`:null,duration?`for ${duration}`:null].filter(Boolean).join(' ');
  const responsibility=facts.slice(0,2).join(' ');return {text:`The resume records ${position||'an internship experience'}.${responsibility?` Recorded work included ${responsibility.replace(/[.!?]+$/,'')}.`:''}${technologies.length?` Skills mentioned include ${technologies.join(', ')}.`:''}`.replace(/\s+/g,' ').trim(),method:'rule_based_fallback',sourceFacts:facts};
}
function certifications(source:string[]):CertificationRecord[]{
  if(!source.length)return[];
  const groups:string[][]=[];let active:string[]=[];
  for(const row of source.map(line=>line.replace(/^[•▪●‣*\-]+\s*/,'').trim()).filter(Boolean)){
    if(/^(?:issued\s+by|issuer|organization|provider|platform|credential\s*(?:id|url)|certificate\s*(?:id|url)|expires?|expiration|valid\s+through|url\s*:)/i.test(row)&&active.length){active.push(row);continue;}
    if(active.length)groups.push(active);active=[row];
  }
  if(active.length)groups.push(active);
  return groups.map(group=>{
    const raw=group.join('\n');const first=group[0];const url=raw.match(/https?:\/\/\S+/i)?.[0]?.replace(/[),.;]+$/,'')||null;
    const id=raw.match(/(?:credential|certificate|license)\s*(?:id|no\.?|number)?\s*[:#-]\s*([A-Z0-9-]{4,})/i)?.[1]||null;
    const expiration=raw.match(/(?:expires?|expiration|valid\s+through)\s*[:,-]?\s*([A-Za-z]+\s+\d{4}|\d{4})/i)?.[1]||null;
    const issue=raw.match(/(?:issued|issue\s+date|completed|earned)\s*(?:on|:)?\s*([A-Za-z]+\s+\d{4}|\d{4})/i)?.[1]||null;
    const date=issue||first.match(/\b((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{4}|20\d{2})\b/i)?.[1]||null;
    const labeledIssuer=raw.match(/(?:issued\s+by|issuer|organization|provider|platform)\s*[:\-]?\s*([^\r\n]+)/i)?.[1]?.trim()||null;
    const split=first.split(/\s+[|–—-]\s+/).map(clean);const issuer=labeledIssuer|| (split.length>1?split[1]:null);
    const name=first.replace(/^(?:certification|certificate)\s*:\s*/i,'').split(/\s+[|–—-]\s+/)[0].replace(/\s+(?:issued\s+by|credential\s+id|expires?).*$/i,'').trim();
    const grouped=technologyGroups([first]);const skillsCovered=unique(Object.values(grouped).flat());const domain=skillsCovered.length?Object.keys(grouped)[0]:null;
    const sourceFacts=unique([name,issuer,date,...skillsCovered].filter((x):x is string=>!!x));const description:GeneratedDescription={text:`${name}${issuer?` issued by ${issuer}`:''}${date?` in ${date}`:''}${skillsCovered.length?`, covering ${skillsCovered.join(', ')}`:''}.`,method:'rule_based_fallback',sourceFacts};
    return {name,issuer,issueDate:date,expirationDate:expiration,credentialId:id,credentialUrl:url,domain,skillsCovered,description,evidence:[evidence({name,issuer,date,id,url},raw,'Certifications',0.75)]};
  }).filter(item=>item.name.length>2);
}

function recordDateRange(raw:string):{start:string|null;end:string|null}{
  const range=raw.match(/\b((?:(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+)?(?:19|20)\d{2}|\d{4}-\d{2})\s*(?:-|to|–|—)\s*((?:(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+)?(?:19|20)\d{2}|\d{4}-\d{2}|Present|Current)\b/i);
  if(range)return {start:range[1],end:range[2]};
  const start=raw.match(/(?:from|started|start(?:ed)?\s*date)\s*[:\-]?\s*((?:[A-Za-z]+\s+)?(?:19|20)\d{2})/i)?.[1]||null;
  const end=raw.match(/(?:to|ended|end(?:ed)?\s*date|until)\s*[:\-]?\s*((?:[A-Za-z]+\s+)?(?:19|20)\d{2}|Present|Current)/i)?.[1]||null;
  return {start,end};
}
function organizationAndRole(headline:string):{organization:string|null;role:string|null}{
  const line=headline.replace(/\s+[|–—-]\s+(?=(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec|19\d{2}|20\d{2}))/i,' | ');
  const at=line.match(/^(.+?)\s+(?:at|@|with)\s+(.+?)(?:\s*\|.*)?$/i);
  if(at)return {role:at[1].replace(/^(?:worked\s+as|position\s*:\s*)/i,'').trim(),organization:at[2].replace(/\s+for\s+\d+(?:\.\d+)?\s+(?:days?|weeks?|months?|years?).*$/i,'').trim()};
  const parts=line.split(/\s+[|–—-]\s+/).map(clean).filter(Boolean);
  if(parts.length>1){const roleIndex=parts.findIndex(part=>/\b(intern|engineer|developer|analyst|manager|researcher|assistant|trainee|apprentice|consultant|associate|specialist|lead|officer)\b/i.test(part));if(roleIndex>=0)return {role:parts[roleIndex],organization:parts.find((_,index)=>index!==roleIndex&&!/^(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec|19\d{2}|20\d{2})/i.test(parts[index]))||null};return {organization:parts[0],role:parts[1]};}
  return {organization:null,role:/\b(intern|engineer|developer|analyst|manager|researcher|assistant|trainee|apprentice|consultant|associate|specialist|lead|officer)\b/i.test(line)?line:null};
}
function getActivityRecords(category:ResumeActivityRecord['category'],source:string[]):ResumeActivityRecord[]{
  const rows=source.map(line=>line.replace(/^[•▪●‣*\-]+\s*/,'').trim()).filter(Boolean);if(!rows.length)return[];
  const groups:string[][]=[];let active:string[]=[];
  for(const row of rows){
    const continuation=/^(?:organized|conducted|presented|published|issued|duration|dates?|from|to|topics?\s+covered|responsibilities|details|role|position|at|by)\b/i.test(row);
    if(active.length&&isTitleLine(row)&&!continuation){groups.push(active);active=[];}active.push(row);
  }
  if(active.length)groups.push(active);
  return groups.map(group=>{
    const raw=group.join('\n');const first=group[0];const labeledOrg=raw.match(/(?:organized\s+by|conducted\s+by|published\s+(?:in|by)|at|organization)\s*[:\-]?\s*([^\r\n]+)/i)?.[1]?.trim()||null;
    const details=sentences(group.slice(1).join('\n'));const technologies=techTerms(group);const outcomes=details.filter(line=>/\b(won|winner|rank|placed|finalist|selected|award|published|presented|recognized|volunteer|led|organized)\b/i.test(line));
    const title=first.replace(/^(?:title|role|position|workshop|publication|event)\s*[:\-]\s*/i,'').split(/\s+[|–—-]\s+/)[0].trim();const {start,end}=recordDateRange(raw);const duration=raw.match(/\b\d+(?:\.\d+)?\s+(?:days?|weeks?|months?|years?)\b/i)?.[0]||null;
    const sourceFacts=unique([...details,...technologies,...outcomes]);const description:GeneratedDescription={text:`${title}${labeledOrg?` with ${labeledOrg}`:''}${details.length?`: ${details.slice(0,2).join(' ')}`:''}${technologies.length?` Technologies or topics recorded: ${technologies.join(', ')}.`:''}`,method:'rule_based_fallback',sourceFacts};
    return {category,title,organization:labeledOrg,role:/positions_of_responsibility/.test(category)?title:null,startDate:start,endDate:end,duration,details,technologies,outcomes,description,evidence:[evidence({title,organization:labeledOrg,startDate:start,endDate:end,duration},raw,category,0.7)]};
  });
}
function getAchievementRecords(source:string[]):AchievementRecord[]{
  return source.map(line=>line.replace(/^[•▪●‣*\-]+\s*/,'').trim()).filter(line=>line.length>4).map(raw=>{
    const title=raw.replace(/\s+[|–—-]\s+.*$/,'').trim();const recognition=raw.match(/\b(winner|won|first place|second place|third place|rank(?:ed)?\s*\d+|finalist|top\s+\d+|scholarship|award|recognized|selected)\b[^,.]*/i)?.[0]||null;
    const date=raw.match(/\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{4}|\b(?:19|20)\d{2}\b/i)?.[0]||null;
    const org=raw.match(/\b(?:by|from|at)\s+([A-Z][A-Za-z0-9& .'-]{2,60})/i)?.[1]?.trim()||null;const event=raw.match(/\b(?:in|at|during)\s+([A-Z][A-Za-z0-9& .'-]{2,70})/i)?.[1]?.trim()||null;
    const category=/hackathon|coding|competition|contest/i.test(raw)?'technical competition':/academic|scholarship|grade|university/i.test(raw)?'academic':/sport|athlet/i.test(raw)?'sports':'recognition';
    const description:GeneratedDescription={text:`${title}${recognition?` (${recognition})`:''}${event?` at ${event}`:''}${date?`, ${date}`:''}.`,method:'rule_based_fallback',sourceFacts:[raw]};
    return {title,organization:org,event,date,recognition,category,details:[raw],description,evidence:[evidence({title,organization:org,event,date,recognition,category},raw,'Achievements',0.72)]};
  });
}
function competitive(text:string):CompetitiveProfile[]{
  const definitions=[['LeetCode',/leetcode/i],['CodeChef',/codechef/i],['Codeforces',/codeforces/i],['HackerRank',/hackerrank/i],['GeeksforGeeks',/geeksforgeeks|geeks\s+for\s+geeks/i]] as const;
  return definitions.flatMap(([platform,pattern])=>{
    const match=text.match(new RegExp(`.{0,100}${platform==='GeeksforGeeks'?'(?:GeeksforGeeks|Geeks\\s+for\\s+Geeks)':platform}.{0,180}`,'i'));
    if(!match)return[];const source=match[0];const url=source.match(/https?:\/\/[^\s)>,]+/i)?.[0]?.replace(/[.,;]+$/,'')||text.match(new RegExp(`https?:\\/\\/(?:www\\.)?${platform==='LeetCode'?'leetcode\\.com':platform==='CodeChef'?'codechef\\.com':platform==='Codeforces'?'codeforces\\.com':platform==='HackerRank'?'hackerrank\\.com':'geeksforgeeks\\.org'}\\/[^\\s)>,]*`,'i'))?.[0]||null;
    const solved=source.match(/(\d{1,6})\s+(?:problems?|questions?)\s+(?:solved|completed)/i)||source.match(/(?:solved|completed)\s+(\d{1,6})\s+(?:problems?|questions?)/i);
    const rating=source.match(/(?:contest\s+)?rating\s*[:=#-]?\s*(\d{2,6})/i);const stars=source.match(/(\d)\s*[- ]?stars?/i);
    const value={platform,problemsSolved:solved?Number(solved[1]):null,contestRating:rating?Number(rating[1]):null,stars:stars?Number(stars[1]):null,profileUrl:url};
    return [{...value,evidence:[evidence(value,source,`Competitive Programming: ${platform}`,0.78)]}];
  });
}

export function enrichResumeText(text:string,base:ParsedResume):EnrichedResume{
  const sections=splitSections(text);const skillsLines=sections.skills||[];const skillGroups=technologyGroups(skillsLines.length?skillsLines:base.technicalSkills);const categorized=unique(Object.values(skillGroups).flat());
  const projectRecords=getProjectRecords(sections.projects||[]);const internshipRecords=[...getInternships(sections.internships||[]),...getInternships((sections.professionalExperience||[]).filter(line=>/\b(intern(ship)?|trainee|apprentice)\b/i.test(line)))];
  const certificationRecords=certifications(sections.certifications||[]);const achievementRecords=getAchievementRecords(sections.achievements||[]);
  const achievementLines=unique(achievementRecords.map(item=>item.title));
  const activities:ResumeActivityRecord[]=[...getActivityRecords('professional_experience',(sections.professionalExperience||[]).filter(line=>!/\b(intern(ship)?|trainee|apprentice)\b/i.test(line))),...getActivityRecords('workshops_training',sections.workshops||[]),...getActivityRecords('positions_of_responsibility',sections.leadership||[]),...getActivityRecords('publications_research',sections.publications||[]),...getActivityRecords('extracurricular',sections.extracurricular||[]),...getActivityRecords('competitions',sections.competitions||[])];
  const location=text.match(/^(?:location|based\s+in|address)\s*[:\-]\s*([^\r\n]{2,100})/im)?.[1]?.trim()||null;
  const cp=competitive(text);const profile=(platform:string)=>cp.find(x=>x.platform===platform);
  const evidenceMap:EnrichedResume['evidence']={};
  const values:Record<string,unknown>={fullName:base.fullName,email:base.email,phone:base.phone,degree:base.degree,institution:base.institution,department:base.department,graduationYear:base.graduationYear,cgpa:base.cgpa,attendance:base.attendance,backlogs:base.backlogs,semesterGrades:base.semesterGrades,location,technicalSkills:categorized.length?categorized:base.technicalSkills,projects:projectRecords,internships:internshipRecords,certifications:certificationRecords,achievements:achievementRecords,resumeActivities:activities,codingProblemsSolved:base.codingProblemsSolved,leetcodeSolved:profile('LeetCode')?.problemsSolved??base.leetcodeSolved,leetcodeRating:profile('LeetCode')?.contestRating??base.leetcodeRating,codechefSolved:profile('CodeChef')?.problemsSolved??base.codechefSolved,codechefRating:profile('CodeChef')?.contestRating??base.codechefRating,leetcode:profile('LeetCode'),codechef:profile('CodeChef')};
  const sectionTexts:EnrichedResume['sectionTexts']={projects:(sections.projects||[]).join('\n'),internships:(sections.internships||[]).join('\n'),professionalExperience:(sections.professionalExperience||[]).join('\n'),certifications:(sections.certifications||[]).join('\n'),achievements:(sections.achievements||[]).join('\n'),workshops:(sections.workshops||[]).join('\n'),leadership:(sections.leadership||[]).join('\n'),publications:(sections.publications||[]).join('\n'),extracurricular:(sections.extracurricular||[]).join('\n'),competitions:(sections.competitions||[]).join('\n')};
  const activityCounts:Record<string,number>={professionalExperience:activities.filter(item=>item.category==='professional_experience').length,workshops:activities.filter(item=>item.category==='workshops_training').length,leadership:activities.filter(item=>item.category==='positions_of_responsibility').length,publications:activities.filter(item=>item.category==='publications_research').length,extracurricular:activities.filter(item=>item.category==='extracurricular').length,competitions:activities.filter(item=>item.category==='competitions').length};
  const sectionDiagnostics:EnrichedResume['sectionDiagnostics']=Object.fromEntries(Object.entries(sectionTexts).map(([key,value])=>{const count=key==='internships'?internshipRecords.length:key==='certifications'?certificationRecords.length:key==='achievements'?achievementRecords.length:activityCounts[key]||0;return [key,{status:!value?.trim()?'not_detected':count?'records_found':'present_no_records',recordCount:count}];}));
  const sourceByKey:Record<string,string>={location:location||'',technicalSkills:skillsLines.join('\n'),...sectionTexts};
  const evidenceTerms:Record<string,RegExp>={fullName:/\bname\b/i,email:/@/,phone:/\b(phone|mobile|contact)\b/i,degree:/\b(degree|b\.?tech|b\.?e\.?|bachelor|master|diploma)\b/i,institution:/\b(college|university|institute)\b/i,department:/\b(department|branch|major|specialization|computer science|information technology)\b/i,graduationYear:/\b(graduation|graduating|class of|expected)\b/i,cgpa:/\b(cgpa|cumulative gpa)\b/i,attendance:/\battendance\b/i,backlogs:/\bbacklogs?\b/i,semesterGrades:/\bsemester\s*\d+\b/i,codingProblemsSolved:/\b(coding\s+)?problems?\s+(solved|completed)\b/i,leetcodeSolved:/\bleetcode\b/i,leetcodeRating:/\bleetcode\b/i,codechefSolved:/\bcodechef\b/i,codechefRating:/\bcodechef\b/i};
  for(const [key,value] of Object.entries(values))if(value!==null&&value!==undefined&&(typeof value!=='object'||(Array.isArray(value)&&value.length))){const section=key==='technicalSkills'?'Skills':key==='projects'?'Projects':key==='internships'?'Internships':key==='certifications'?'Certifications':key==='achievements'?'Achievements':key==='location'?'Contact':key.startsWith('leetcode')||key.startsWith('codechef')?'Competitive Programming':'Resume';const sourceText=sourceByKey[key]||lines(text).find(line=>evidenceTerms[key]?.test(line))||String(value);evidenceMap[key]=evidence(value,sourceText,section,key==='cgpa'||key==='email'?0.94:0.75,key==='projects'||key==='internships'?'section_parser':'pattern');}
  return {...base,location,skillGroups,technicalSkills:categorized.length?categorized:base.technicalSkills,projects:projectRecords.map(x=>`${x.title||'Project'} — ${x.description.text}`),internships:internshipRecords.map(x=>`${[x.company,x.role].filter(Boolean).join(' — ')||'Internship'}: ${x.description.text}`),certifications:certificationRecords.map(x=>x.issuer?`${x.name} — ${x.issuer}`:x.name),projectsDetailed:projectRecords,internshipsDetailed:internshipRecords,certificationsDetailed:certificationRecords,achievements:achievementLines,achievementsDetailed:achievementRecords,resumeActivities:activities,sectionTexts,sectionDiagnostics,competitiveProfiles:cp,leetcodeSolved:profile('LeetCode')?.problemsSolved??base.leetcodeSolved,leetcodeRating:profile('LeetCode')?.contestRating??base.leetcodeRating,codechefSolved:profile('CodeChef')?.problemsSolved??base.codechefSolved,codechefRating:profile('CodeChef')?.contestRating??base.codechefRating,aptitudeScore:null,communicationScore:null,evidence:evidenceMap};
}

export function finalizeResumeText(text:string):string{
  const lines=text.replace(/\r\n?/g,'\n').replace(/([a-zA-Z])[-\u00ad]\n(?=[a-z])/g,'$1').split('\n');const output:string[]=[];let last='';
  for(const raw of lines){const line=raw.replace(/[\t ]+/g,' ').trim();if(!line||/^--\s*\d+\s+of\s+\d+\s*--$/i.test(line))continue;const key=line.toLocaleLowerCase().replace(/\s+/g,' ');if(key===last)continue;output.push(line);last=key;}
  return output.join('\n').slice(0,100_000);
}

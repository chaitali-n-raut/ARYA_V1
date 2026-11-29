import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2, Eye, Send, Save, UploadCloud } from 'lucide-react';
import { apiClient } from '../../services/apiClient';
import { User } from '../../types';

const types = ['Full-time Job','Internship','Internship with PPO','Pre-Placement Offer (PPO)','Apprenticeship','Other'];
const classifications = ['T&P Only','T&P Review / Publishable Information'];
const documentTypes = ['Job Description','Compensation Details','Company Policy','Supporting Document'];
const input = 'w-full rounded-lg border border-[#E4ECEA] bg-[#F7FBFB] px-3 py-2 text-sm text-[#263238] outline-none focus:border-[#58BDB2] dark:border-[#1F333A] dark:bg-[#0E171A] dark:text-white';
const card = 'rounded-2xl border border-[#E4ECEA] bg-white p-5 dark:border-[#1F333A] dark:bg-[#142024]';

function normalizeUrl(value: unknown): string {
  const text=String(value??'').trim();
  if(!text||/^[a-z][a-z\d+.-]*:\/\//i.test(text))return text;
  return /^(?:www\.)?[a-z\d](?:[a-z\d-]*[a-z\d])?(?:\.[a-z\d](?:[a-z\d-]*[a-z\d])?)+(?:[/:?#].*)?$/i.test(text)?`https://${text}`:text;
}
function validUrl(value: unknown): boolean {
  const text=normalizeUrl(value);if(!text)return true;
  try{const url=new URL(text);return ['http:','https:'].includes(url.protocol)&&url.hostname.includes('.');}catch{return false;}
}
function looksLikeUrl(value: unknown): boolean { return /^(?:[a-z][a-z\d+.-]*:\/\/|www\.|[\w-]+\.[a-z]{2,})/i.test(String(value??'').trim()); }

export function initialOpportunity(profile: User) {
  return {
    title:'',companyName:profile.organization||'',opportunityType:'Full-time Job',jobRole:'',department:'',jobDescription:'',requiredSkills:[],openings:0,employmentType:'Full-time',workLocation:'',workMode:'On-site',companyWebsite:profile.companyWebsite||'',
    salaryMin:null,salaryMax:null,salaryUnit:'LPA',currency:'INR',ppoAvailable:false,ppoConditions:'',benefits:'',eligibleDepartments:[],graduationYears:[],minCGPA:0,maxActiveBacklogs:0,minAttendance:null,otherConditions:'',selectionRounds:[],
    registrationStart:'',registrationDeadline:'',prePlacementTalkDate:'',onlineTestDate:'',interviewDates:[],driveDate:'',reportingTime:'',venue:'',contactPerson:'',contactEmail:'',bondDetails:'',probationPeriod:'',joiningDate:'',additionalInstructions:'',officialTestLink:'',applicationLink:''
  } as any;
}

interface Props { profile: User; opportunity?: any; onSaved: (message: string) => void; onCancel: () => void; }
export const OpportunityEditor: React.FC<Props> = ({ profile, opportunity, onSaved, onCancel }) => {
  const [form,setForm]=useState<any>(()=>opportunity?{...initialOpportunity(profile),...opportunity}:initialOpportunity(profile));
  const [skillsText,setSkillsText]=useState((opportunity?.requiredSkills||[]).join(', '));
  const [departmentsText,setDepartmentsText]=useState((opportunity?.eligibleDepartments||[]).join(', '));
  const [yearsText,setYearsText]=useState((opportunity?.graduationYears||[]).join(', '));
  const [interviewDatesText,setInterviewDatesText]=useState((opportunity?.interviewDates||[]).join(', '));
  const [files,setFiles]=useState<File[]>([]);const [classification,setClassification]=useState('T&P Only');
  const [documentType,setDocumentType]=useState('Job Description');const [documents,setDocuments]=useState<any[]>(opportunity?.documents||[]);const [documentClasses,setDocumentClasses]=useState<Record<string,string>>(()=>Object.fromEntries((opportunity?.documents||[]).map((d:any)=>[d.id,d.classification])));const [savingDocument,setSavingDocument]=useState<string|null>(null);
  const [savedId,setSavedId]=useState<string|undefined>(opportunity?.id);const [busy,setBusy]=useState(false);const [error,setError]=useState('');const [fieldErrors,setFieldErrors]=useState<Record<string,string>>({});const [preview,setPreview]=useState(false);const [viewing,setViewing]=useState<{url:string;name:string}|null>(null);
  useEffect(()=>()=>{if(viewing?.url)URL.revokeObjectURL(viewing.url);},[viewing]);
  const canEdit=!opportunity||['Draft','Changes Requested'].includes(opportunity.status);
  const rounds=useMemo(()=>form.selectionRounds||[],[form.selectionRounds]);
  const set=(key:string,value:any)=>setForm((old:any)=>({...old,[key]:value}));
  const field=(label:string,key:string,type='text',opts:{required?:boolean;min?:number;max?:number;step?:number;placeholder?:string}={})=><label className="block text-xs font-semibold text-[#52615D] dark:text-[#A8B8B4]">{label}{opts.required?' *':''}<input className={`${input} mt-1.5 ${fieldErrors[key]?'border-red-500 bg-red-50 dark:border-red-400':''}`} type={type==='url'?'text':type} inputMode={type==='url'?'url':undefined} value={form[key]??''} required={opts.required} min={opts.min} max={opts.max} step={opts.step} placeholder={opts.placeholder} onBlur={type==='url'?()=>{const normalized=normalizeUrl(form[key]);if(normalized!==form[key])set(key,normalized);}:undefined} onChange={e=>{set(key,type==='number'?(e.target.value===''?null:Number(e.target.value)):e.target.value);setFieldErrors(old=>({...old,[key]:''}));}}/>{fieldErrors[key]&&<span className="mt-1 block text-[11px] font-medium text-red-600">{fieldErrors[key]}</span>}</label>;
  const save=async(submit:boolean)=>{
    setError('');setFieldErrors({});
    const payload={...form,companyWebsite:normalizeUrl(form.companyWebsite),officialTestLink:normalizeUrl(form.officialTestLink),applicationLink:normalizeUrl(form.applicationLink),selectionRounds:rounds.map((r:any)=>({...r,officialLink:normalizeUrl(r.officialLink)})),requiredSkills:skillsText.split(',').map((x:string)=>x.trim()).filter(Boolean),eligibleDepartments:departmentsText.split(',').map((x:string)=>x.trim()).filter(Boolean),graduationYears:yearsText.split(',').map((x:string)=>Number(x.trim())).filter((x:number)=>Number.isInteger(x)&&x>2000&&x<2200),interviewDates:interviewDatesText.split(',').map((x:string)=>x.trim()).filter(Boolean)};
    const invalid:Record<string,string>={};
    for(const [key,label] of [['companyWebsite','Company Website'],['officialTestLink','Official Coding Test Link'],['applicationLink','Official Application Link']] as const)if(!validUrl(payload[key]))invalid[key]=`${label} must be a valid HTTP or HTTPS URL.`;
    payload.selectionRounds.forEach((round:any,index:number)=>{if(!validUrl(round.officialLink))invalid[`selectionRounds.${index}.officialLink`]=`Round ${index+1} test / meeting link must be a valid HTTP or HTTPS URL.`;});
    if(payload.venue&&looksLikeUrl(payload.venue)){payload.venue=normalizeUrl(payload.venue);if(!validUrl(payload.venue))invalid.venue='Venue / Meeting Link must be a valid HTTP or HTTPS URL.';}
    if(Object.keys(invalid).length){setFieldErrors(invalid);setError('Fix the highlighted fields and try again.');return;}
    setBusy(true);
    try{
      const saved=await apiClient.saveRecruiterOpportunity(payload,opportunity?.id);
      setSavedId(saved.id);
      for(const file of files){const document=await apiClient.uploadOpportunityDocument(saved.id,file,classification,documentType);setDocuments(old=>old.some(x=>x.id===document.id)?old:[...old,document]);setFiles(old=>old.filter(x=>x!==file));}
      if(submit)await apiClient.submitRecruiterOpportunity(saved.id);
      onSaved(submit?(opportunity?.status==='Changes Requested'?'Opportunity resubmitted to T&P.':'Opportunity submitted to T&P for review.'):'Draft saved.');
    }catch(e:any){if(e.fieldErrors)setFieldErrors(e.fieldErrors);setError(e.message||'Could not save this opportunity. Your entered information is retained.');}
    finally{setBusy(false);}
  };
  const downloadDocument=async(doc:any,view=false)=>{try{if(!savedId)return;const blob=await apiClient.downloadOpportunityDocument(savedId,doc.id);const url=URL.createObjectURL(blob);if(view)setViewing({url,name:doc.fileName});else{const a=window.document.createElement('a');a.href=url;a.download=doc.fileName;a.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);}}catch(e:any){setError(e.message||'Could not retrieve the saved PDF.');}};
  const changeClassification=async(document:any)=>{if(!savedId)return;setSavingDocument(document.id);setError('');try{const updated=await apiClient.updateOpportunityDocumentClassification(savedId,document.id,documentClasses[document.id]);setDocuments(old=>old.map(item=>item.id===updated.id?updated:item));}catch(e:any){setError(e.message||'Could not update document confidentiality.');}finally{setSavingDocument(null);}};
  const addRound=()=>set('selectionRounds',[...rounds,{id:`round-${Date.now()}`,name:'',description:'',mode:'',expectedDate:'',duration:'',officialLink:''}]);
  const updateRound=(index:number,key:string,value:string)=>set('selectionRounds',rounds.map((round:any,i:number)=>i===index?{...round,[key]:value}:round));

  if(!canEdit)return <div className={card}><h2 className="font-bold text-[#263238] dark:text-white">This opportunity is {opportunity.status}</h2><p className="mt-2 text-sm text-[#687572] dark:text-[#94A3B8]">Recruiters can edit drafts and opportunities where T&amp;P requested changes.</p><button onClick={onCancel} className="mt-4 rounded-lg border px-4 py-2 text-sm">Back to my opportunities</button></div>;

  return <div className="space-y-4">
    <div className={`${card} flex flex-wrap items-center justify-between gap-3`}><div><h2 className="text-lg font-bold text-[#263238] dark:text-white">{opportunity?'Edit opportunity':'Post a new opportunity'}</h2><p className="mt-1 text-xs text-[#687572] dark:text-[#94A3B8]">Drafts stay private. Submit to send this version to your institution’s T&amp;P office.</p></div><button type="button" onClick={()=>setPreview(!preview)} className="inline-flex items-center gap-2 rounded-lg border border-[#DDE8E5] px-3 py-2 text-xs font-semibold"><Eye className="h-4 w-4"/>{preview?'Hide preview':'Preview'}</button></div>
    {error&&<div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
    {preview&&<div className={`${card} border-[#58BDB2]`}><div className="text-xs font-bold uppercase tracking-wide text-[#2EA396]">Preview</div><h3 className="mt-2 text-lg font-bold">{form.title||'Opportunity title'}</h3><p className="text-sm">{form.companyName} · {form.jobRole} · {form.opportunityType}</p><p className="mt-3 whitespace-pre-wrap text-sm text-[#687572]">{form.jobDescription||'Job description preview'}</p><p className="mt-2 text-xs">{departmentsText||'Eligible departments'} · Batch {yearsText||'Graduation year'}</p></div>}
    <section className={card}><h3 className="mb-4 font-bold">Basic information</h3><div className="grid gap-3 md:grid-cols-2">
      {field('Opportunity Title','title','text',{required:true})}{field('Company Name','companyName','text',{required:true})}
      <label className="block text-xs font-semibold">Opportunity Type<select className={`${input} mt-1.5`} value={form.opportunityType} onChange={e=>set('opportunityType',e.target.value)}>{types.map(x=><option key={x}>{x}</option>)}</select></label>
      {field('Job Role / Designation','jobRole','text',{required:true})}{field('Department / Domain','department')}
      <label className="block text-xs font-semibold md:col-span-2">Job Description *<textarea className={`${input} mt-1.5 min-h-28`} required maxLength={12000} value={form.jobDescription} onChange={e=>set('jobDescription',e.target.value)}/></label>
      <label className="block text-xs font-semibold">Required Skills (comma separated)<input className={`${input} mt-1.5`} value={skillsText} onChange={e=>setSkillsText(e.target.value)}/></label>
      {field('Number of Openings','openings','number',{min:0})}{field('Employment Type','employmentType')}{field('Work Location','workLocation')}
      <label className="block text-xs font-semibold">Work Mode<select className={`${input} mt-1.5`} value={form.workMode} onChange={e=>set('workMode',e.target.value)}>{['On-site','Hybrid','Remote'].map(x=><option key={x}>{x}</option>)}</select></label>
      {field('Company Website','companyWebsite','url')}
    </div></section>
    <section className={card}><h3 className="mb-4 font-bold">Compensation and benefits</h3><div className="grid gap-3 md:grid-cols-2">
      {field('Minimum Salary / Stipend','salaryMin','number',{min:0,step:.01})}{field('Maximum Salary / Stipend','salaryMax','number',{min:0,step:.01})}
      <label className="block text-xs font-semibold">Salary Unit<select className={`${input} mt-1.5`} value={form.salaryUnit} onChange={e=>set('salaryUnit',e.target.value)}>{['LPA','Monthly','Annual','Hourly'].map(x=><option key={x}>{x}</option>)}</select></label>{field('Currency','currency')}
      <label className="flex items-center gap-2 text-xs font-semibold"><input type="checkbox" checked={!!form.ppoAvailable} onChange={e=>set('ppoAvailable',e.target.checked)}/>PPO available</label>{field('PPO Conversion Conditions','ppoConditions')}
      <label className="block text-xs font-semibold md:col-span-2">Additional Benefits<textarea className={`${input} mt-1.5`} value={form.benefits} onChange={e=>set('benefits',e.target.value)}/></label>
    </div></section>
    <section className={card}><h3 className="mb-4 font-bold">Eligibility criteria</h3><div className="grid gap-3 md:grid-cols-2">
      <label className="block text-xs font-semibold">Eligible Departments / Branches *<input className={`${input} mt-1.5`} required value={departmentsText} onChange={e=>setDepartmentsText(e.target.value)} placeholder="CSE, IT"/></label>
      <label className="block text-xs font-semibold">Graduation Year / Batch *<input className={`${input} mt-1.5`} required value={yearsText} onChange={e=>setYearsText(e.target.value)} placeholder="2026, 2027"/></label>
      {field('Minimum CGPA','minCGPA','number',{min:0,max:10,step:.1})}{field('Maximum Active Backlogs','maxActiveBacklogs','number',{min:0})}{field('Minimum Attendance (optional)','minAttendance','number',{min:0,max:100})}
      <label className="block text-xs font-semibold md:col-span-2">Other Eligibility Conditions<textarea className={`${input} mt-1.5`} value={form.otherConditions} onChange={e=>set('otherConditions',e.target.value)}/></label>
    </div></section>
    <section className={card}><div className="mb-4 flex items-center justify-between"><h3 className="font-bold">Selection process</h3><button type="button" onClick={addRound} className="inline-flex items-center gap-1 rounded-lg border px-3 py-2 text-xs font-semibold"><Plus className="h-4 w-4"/>Add round</button></div><div className="space-y-3">{rounds.map((round:any,index:number)=><div key={round.id||index} className="rounded-xl border border-[#E4ECEA] p-4 dark:border-[#1F333A]"><div className="mb-3 flex items-center justify-between"><span className="text-xs font-bold">Round {index+1}</span><button type="button" onClick={()=>set('selectionRounds',rounds.filter((_:any,i:number)=>i!==index))} aria-label="Remove round"><Trash2 className="h-4 w-4 text-red-500"/></button></div><div className="grid gap-2 md:grid-cols-2">{(['name','description','mode','expectedDate','duration','officialLink'] as const).map(key=>{const errorKey=`selectionRounds.${index}.officialLink`;return <label key={key} className="text-xs font-semibold">{({name:'Round Name',description:'Description',mode:'Mode',expectedDate:'Expected Date',duration:'Duration',officialLink:'Test / Meeting Link'})[key]}<input className={`${input} mt-1 ${key==='officialLink'&&fieldErrors[errorKey]?'border-red-500 bg-red-50':''}`} type={key==='expectedDate'?'date':'text'} inputMode={key==='officialLink'?'url':undefined} value={round[key]||''} onBlur={key==='officialLink'?()=>updateRound(index,key,normalizeUrl(round[key])):undefined} onChange={e=>{updateRound(index,key,e.target.value);if(key==='officialLink')setFieldErrors(old=>({...old,[errorKey]:''}));}}/>{key==='officialLink'&&fieldErrors[errorKey]&&<span className="mt-1 block text-[11px] text-red-600">{fieldErrors[errorKey]}</span>}</label>;})}</div></div>)}{!rounds.length&&<p className="text-xs text-[#687572]">Add selection rounds in the order candidates will complete them.</p>}</div></section>
    <section className={card}><h3 className="mb-4 font-bold">Placement drive schedule</h3><div className="grid gap-3 md:grid-cols-2">
      {field('Registration Start Date','registrationStart','date')}{field('Registration Deadline','registrationDeadline','date')}{field('Pre-Placement Talk Date','prePlacementTalkDate','date')}{field('Online Test Date','onlineTestDate','date')}
      <label className="block text-xs font-semibold">Interview Dates (comma separated)<input className={`${input} mt-1.5`} value={interviewDatesText} onChange={e=>setInterviewDatesText(e.target.value)} placeholder="2026-08-10, 2026-08-11"/></label>
      {field('Drive Date','driveDate','date')}{field('Reporting Time','reportingTime')}{field('Venue / Meeting Link','venue')}{field('Contact Person','contactPerson')}{field('Contact Email','contactEmail','email')}
    </div></section>
    <section className={card}><h3 className="mb-4 font-bold">Additional information and supporting documents</h3><div className="grid gap-3 md:grid-cols-2">{field('Bond / Service Agreement Details','bondDetails')}{field('Probation Period','probationPeriod')}{field('Joining Date','joiningDate','date')}{field('Official Application Link','applicationLink','url')}{field('Official Coding Test Link','officialTestLink','url')}<label className="block text-xs font-semibold md:col-span-2">Additional Instructions<textarea className={`${input} mt-1.5`} value={form.additionalInstructions} onChange={e=>set('additionalInstructions',e.target.value)}/></label></div>
      <div className="mt-4 space-y-4">
        <div className="rounded-xl border border-[#E4ECEA] p-4 dark:border-[#1F333A]"><h4 className="font-semibold">Existing Documents</h4>{documents.length?<div className="mt-3 space-y-3">{documents.map((doc:any)=><div key={doc.id} className="flex flex-col gap-3 rounded-lg bg-[#F7FBFB] p-3 dark:bg-[#0E171A] md:flex-row md:items-center md:justify-between"><div className="min-w-0"><div className="break-all text-sm font-semibold">{doc.fileName}</div><div className="mt-1 text-xs text-[#687572]">{doc.documentType||'Supporting Document'} · Uploaded {doc.uploadedAt?new Date(doc.uploadedAt).toLocaleString():'date unavailable'} · {Math.ceil(Number(doc.fileSize||0)/1024)} KB</div></div><div className="flex flex-wrap items-center gap-2"><label className="text-xs">Confidentiality<select className="ml-2 rounded border bg-white px-2 py-1.5 dark:bg-[#142024]" value={documentClasses[doc.id]||doc.classification} onChange={e=>setDocumentClasses(old=>({...old,[doc.id]:e.target.value}))}>{classifications.map(value=><option key={value}>{value}</option>)}</select></label><button type="button" onClick={()=>void changeClassification(doc)} disabled={savingDocument===doc.id||documentClasses[doc.id]===doc.classification} className="rounded border px-2 py-1.5 text-xs disabled:opacity-50">{savingDocument===doc.id?'Saving…':'Save classification'}</button><button type="button" onClick={()=>void downloadDocument(doc,true)} className="rounded border px-2 py-1.5 text-xs">View PDF</button><button type="button" onClick={()=>void downloadDocument(doc)} className="rounded border px-2 py-1.5 text-xs">Download</button></div></div>)}</div>:<p className="mt-2 text-xs text-[#687572]">No documents are attached to this opportunity.</p>}<p className="mt-2 text-[11px] text-[#687572]">Documents remain attached when you save opportunity fields. They are not removed by canceling this edit.</p></div>
        <div className="rounded-xl border border-dashed border-[#BFD2CE] p-4 dark:border-[#1F333A]"><h4 className="font-semibold">Upload Additional Documents</h4><div className="mt-3 grid gap-3 md:grid-cols-3"><label className="block text-xs font-semibold md:col-span-1">Choose PDF files<input className={`${input} mt-1.5`} type="file" accept="application/pdf,.pdf" multiple onChange={e=>setFiles(old=>[...old,...Array.from(e.target.files||[])])}/></label><label className="block text-xs font-semibold">Document type<select className={`${input} mt-1.5`} value={documentType} onChange={e=>setDocumentType(e.target.value)}>{documentTypes.map(value=><option key={value}>{value}</option>)}</select></label><label className="block text-xs font-semibold">Confidentiality classification<select className={`${input} mt-1.5`} value={classification} onChange={e=>setClassification(e.target.value)}>{classifications.map(value=><option key={value}>{value}</option>)}</select></label></div>{files.length>0&&<p className="mt-2 text-xs text-[#687572]">{files.length} new PDF file(s) will be added after saving. Successfully uploaded files are removed from the retry queue.</p>}</div>
      </div></section>
    {viewing&&<div role="dialog" aria-modal="true" aria-label={`View ${viewing.name}`} className="fixed inset-0 z-50 flex flex-col bg-black/70 p-3 md:p-8"><div className="mx-auto flex h-full w-full max-w-5xl flex-col overflow-hidden rounded-xl bg-white"><div className="flex items-center justify-between gap-3 border-b p-3"><strong className="truncate text-sm">{viewing.name}</strong><button type="button" onClick={()=>setViewing(null)} className="rounded border px-3 py-1.5 text-sm">Close</button></div><iframe title={viewing.name} src={viewing.url} className="min-h-0 flex-1"/></div></div>}
    <div className={`${card} flex flex-wrap justify-end gap-2`}><button type="button" onClick={onCancel} className="rounded-xl border px-4 py-2.5 text-sm">Cancel</button><button type="button" disabled={busy} onClick={()=>void save(false)} className="inline-flex items-center gap-2 rounded-xl border border-[#58BDB2] px-4 py-2.5 text-sm font-semibold text-[#2EA396] disabled:opacity-50"><Save className="h-4 w-4"/>{busy?'Saving…':'Save Draft'}</button><button type="button" disabled={busy} onClick={()=>void save(true)} className="inline-flex items-center gap-2 rounded-xl bg-[#58BDB2] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50"><Send className="h-4 w-4"/>{busy?'Submitting…':opportunity?.status==='Changes Requested'?'Resubmit to T&P':'Submit to T&P'}</button></div>
  </div>;
};

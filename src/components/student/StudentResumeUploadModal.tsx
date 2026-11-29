import React, { useState } from 'react';
import { CheckCircle2, FileText, GraduationCap, Trash2, Upload, X } from 'lucide-react';
import { StudentRecord } from '../../types';
import { apiClient } from '../../services/apiClient';
import { applyResumeReview, buildResumeReview, ResumeReviewItem } from '../../services/resumeProfileMapping';
import { withResumeLibrary } from '../../services/resumeLibrary';

interface Props { isOpen:boolean; student:StudentRecord; onClose:()=>void; onComplete:(updated:StudentRecord)=>void }

export const StudentResumeUploadModal:React.FC<Props>=({isOpen,student,onClose,onComplete})=>{
  const [items,setItems]=useState<ResumeReviewItem[]>([]);
  const [resumeName,setResumeName]=useState(student.ResumeFileName||'');
  const [resumeLabel,setResumeLabel]=useState('');
  const [targetRole,setTargetRole]=useState('');
  const [parseStatus,setParseStatus]=useState<'PARSED'|'PARTIALLY_PARSED'|'FAILED'|null>(null);
  const [sectionDiagnostics,setSectionDiagnostics]=useState<Record<string,{status:string;recordCount:number}>>({});
  const [warnings,setWarnings]=useState<string[]>([]);
  const [generationNotice,setGenerationNotice]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [review,setReview]=useState(false);
  const [editing,setEditing]=useState(false);
  if(!isOpen)return null;

  const upload=async(event:React.ChangeEvent<HTMLInputElement>)=>{
    const file=event.target.files?.[0]; if(!file)return;
    setError('');setWarnings([]);setBusy(true);setReview(false);setParseStatus(null);setSectionDiagnostics({});
    try{
      const ext=file.name.toLowerCase().slice(file.name.lastIndexOf('.'));
      if(!['.pdf','.docx','.doc','.txt'].includes(ext))throw new Error('Choose a PDF, DOC, DOCX, or TXT resume.');
      if(file.size===0||file.size>5*1024*1024)throw new Error('Resume files must be greater than 0 bytes and no larger than 5 MB.');
      const result=await apiClient.uploadResume(student.Student_ID,file,{label:resumeLabel,targetRole});
      const updated=withResumeLibrary({...student,...result.resume},result.resumes);
      setResumeName(result.resume.ResumeFileName);
      onComplete(updated);
      setParseStatus(result.status);setWarnings(result.warnings||[]);setSectionDiagnostics(Object.fromEntries(Object.entries(result.extracted.sectionDiagnostics||{}).map(([key,value])=>[key,{...value,status:result.status==='FAILED'?'extraction_failed':value.status}])));
      setGenerationNotice(result.extracted.generation?.notice||'');
      const found=buildResumeReview(result.extracted,updated);
      setItems(found);setReview(found.some(item=>item.supported));
    }catch(cause){setError(cause instanceof Error?cause.message:'Resume upload or extraction failed.');}
    finally{setBusy(false);event.target.value='';}
  };

  const updateItem=(index:number,patch:Partial<ResumeReviewItem>)=>setItems(current=>current.map((item,i)=>i===index?{...item,...patch}:item));
  const removeItem=(index:number)=>setItems(current=>current.filter((_,i)=>i!==index));
  const updateRecord=(index:number,key:string,raw:string)=>setItems(current=>current.map((item,i)=>{
    if(i!==index||!item.record)return item;const prior=item.record[key];const value=Array.isArray(prior)?raw.split(/\r?\n/).map(x=>x.trim()).filter(Boolean):raw.trim()||null;
    return {...item,record:{...item.record,[key]:value}};
  }));
  const apply=async()=>{
    setBusy(true);setError('');
    try{
      const next=applyResumeReview(student,items);
      const saved=await apiClient.saveStudent(next);
      onComplete(saved);onClose();
    }catch(cause){setError(cause instanceof Error?cause.message:'Could not save the reviewed profile information.');}
    finally{setBusy(false);}
  };

  const sections=['Personal and Contact Information','Education','Technical Skills','Demonstrated Projects','Internship Experience','Professional Experience','Industry Certifications','Achievements and Awards','Workshops and Training','Positions of Responsibility','Publications and Research','Extracurricular Activities','Hackathons and Competitions','Coding Profiles'];
  const emptyText:Record<string,string>={'Internship Experience':'No internship experience was detected in this resume.','Industry Certifications':'No industry certifications were detected in this resume.','Achievements and Awards':'No achievements or awards were detected in this resume.','Professional Experience':'No professional experience was detected in this resume.','Workshops and Training':'No workshops or training were detected in this resume.','Positions of Responsibility':'No positions of responsibility were detected in this resume.','Publications and Research':'No publications or research experience were detected in this resume.','Extracurricular Activities':'No extracurricular activities were detected in this resume.','Hackathons and Competitions':'No hackathons or competitions were detected in this resume.'};
  const acceptAll=()=>setItems(current=>current.map(item=>({...item,selected:item.supported,summaryAccepted:!!item.summaryValue})));
  return <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
    <div className="bg-white dark:bg-[#142024] rounded-3xl max-w-3xl w-full shadow-2xl border border-[#E4ECEA] dark:border-[#1F333A] overflow-hidden flex flex-col max-h-[90vh]">
      <header className="p-5 border-b border-[#E4ECEA] dark:border-[#1F333A] flex items-center justify-between bg-[#F7FBFB] dark:bg-[#0E171A]">
        <div className="flex items-center gap-3"><div className="w-10 h-10 rounded-xl bg-[#EAF7F8] text-[#2EA396] flex items-center justify-center"><FileText className="w-5 h-5"/></div><div><h2 className="font-bold text-[#263238] dark:text-white">Resume text extraction and profile review</h2><p className="text-xs text-[#687572] dark:text-[#94A3B8]">Local parsing. Extracted information is not verified.</p></div></div>
        <button onClick={onClose} aria-label="Close" className="p-2 rounded-lg hover:bg-neutral-100 dark:hover:bg-[#1C2C32]"><X className="w-5 h-5"/></button>
      </header>
      <main className="p-5 overflow-y-auto space-y-5">
        <label className="block rounded-2xl border-2 border-dashed border-[#B9DAD6] bg-[#F7FBFB] dark:bg-[#0E171A] p-5 text-center cursor-pointer">
          <input type="file" accept=".pdf,.doc,.docx,.txt,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain" className="sr-only" onChange={upload} disabled={busy}/>
          <Upload className="w-6 h-6 mx-auto mb-2 text-[#2EA396]"/><span className="font-semibold text-sm text-[#263238] dark:text-white">{busy?'Processing resume...':'Choose PDF, DOC, DOCX, or TXT'}</span><span className="block text-xs text-[#687572] dark:text-[#94A3B8] mt-1">Maximum file size: 5 MB. Original file remains stored locally.</span>
        </label>
        <div className="grid sm:grid-cols-2 gap-3"><label className="text-xs text-[#687572] dark:text-[#94A3B8]">Resume name <input value={resumeLabel} onChange={event=>setResumeLabel(event.target.value)} maxLength={80} placeholder="General Resume" className="mt-1 w-full p-2 rounded-lg border border-[#D8E5E2] dark:border-[#1F333A] bg-white dark:bg-[#122024] text-sm text-[#263238] dark:text-white"/></label><label className="text-xs text-[#687572] dark:text-[#94A3B8]">Target role (optional) <input value={targetRole} onChange={event=>setTargetRole(event.target.value)} maxLength={80} placeholder="Data Analyst" className="mt-1 w-full p-2 rounded-lg border border-[#D8E5E2] dark:border-[#1F333A] bg-white dark:bg-[#122024] text-sm text-[#263238] dark:text-white"/></label></div>
        {error&&<p role="alert" className="text-sm text-red-600 bg-red-50 p-3 rounded-lg">{error}</p>}
        {resumeName&&<div className="rounded-xl bg-[#F7FBFB] dark:bg-[#0E171A] p-3 text-sm flex items-center gap-2"><CheckCircle2 className="w-4 h-4 text-[#2EA396]"/>Resume uploaded: <strong>{resumeName}</strong></div>}
        {parseStatus&&<div className="text-sm rounded-xl border border-[#E4ECEA] dark:border-[#1F333A] p-3"><strong>{parseStatus==='PARSED'?'Text extracted and information detected':parseStatus==='PARTIALLY_PARSED'?'Resume parsed partially':'Resume uploaded, but readable text could not be extracted.'}</strong>{parseStatus==='PARTIALLY_PARSED'&&<p className="text-xs mt-1">Some profile fields were not found and remain unchanged.</p>}{warnings.map(w=><p role="status" key={w} className="text-xs mt-1">{w}</p>)}</div>}
        {generationNotice&&<p role="status" className="text-xs rounded-lg bg-[#F7FBFB] dark:bg-[#0E171A] p-3">{generationNotice}</p>}
        {review&&<>
          <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold text-[#263238] dark:text-white flex items-center gap-2"><GraduationCap className="w-4 h-4 text-[#2EA396]"/>Resume information review</h3><div className="flex gap-2"><button type="button" onClick={()=>setEditing(value=>!value)} className="px-3 py-1.5 border rounded-lg text-xs">{editing?'Done editing':'Edit Information'}</button><button type="button" onClick={acceptAll} className="px-3 py-1.5 border rounded-lg text-xs">Accept All</button></div></div>
          <p className="text-xs text-[#687572] dark:text-[#94A3B8]">Choose which extracted fields to save. Evidence is shown for verification; generated descriptions are separate from resume facts.</p>
          {sections.map(section=>{const sectionItems=items.map((item,index)=>({item,index})).filter(({item})=>item.section===section);const diagnosticKey:Record<string,string>={'Internship Experience':'internships','Professional Experience':'professionalExperience','Industry Certifications':'certifications','Achievements and Awards':'achievements','Workshops and Training':'workshops','Positions of Responsibility':'leadership','Publications and Research':'publications','Extracurricular Activities':'extracurricular','Hackathons and Competitions':'competitions'};const diagnostic=sectionDiagnostics[diagnosticKey[section]];const emptyMessage=diagnostic?.status==='present_no_records'?'This section is present in the resume, but no structured records could be extracted. Check its formatting or enter the details manually.':diagnostic?.status==='extraction_failed'?'Extraction failed for this section. The parser returned a safe diagnostic without profile data.':emptyText[section]||`No ${section.toLocaleLowerCase()} information was detected in this resume.`;return <section key={section} className="space-y-2"><h4 className="text-sm font-semibold text-[#2EA396]">{section}</h4>{sectionItems.length===0?<p className="text-xs text-[#687572]">{emptyMessage}</p>:<div className="space-y-2">{sectionItems.map(({item,index})=><div key={item.key} className="rounded-xl border border-[#E4ECEA] dark:border-[#1F333A] p-3">
            <div className="flex gap-3 items-start"><input type="checkbox" aria-label={`Use ${item.label}`} checked={item.selected} disabled={!item.supported} onChange={event=>updateItem(index,{selected:event.target.checked})} className="mt-1 accent-[#2EA396]"/><div className="flex-1 min-w-0"><div className="flex items-start justify-between gap-2"><label className="text-xs font-bold text-[#263238] dark:text-white">{item.label}{!item.supported&&<span className="font-normal text-[#687572]"> · preview only</span>}</label>{item.recordType&&<button type="button" onClick={()=>removeItem(index)} aria-label={`Remove ${item.label}`} className="text-red-600 hover:text-red-700"><Trash2 className="w-4 h-4"/></button>}</div><p className="text-xs text-[#687572] dark:text-[#94A3B8] mt-0.5">Existing value: {item.existing}</p>{item.supported?(item.list?<textarea readOnly={!editing} value={item.value} onChange={event=>updateItem(index,{value:event.target.value})} rows={Math.min(5,Math.max(2,item.value.split('\n').length))} className="mt-2 w-full p-2 rounded-lg border border-[#D8E5E2] dark:border-[#1F333A] bg-white dark:bg-[#122024] text-sm"/>:<input readOnly={!editing} value={item.value} onChange={event=>updateItem(index,{value:event.target.value})} className="mt-2 w-full p-2 rounded-lg border border-[#D8E5E2] dark:border-[#1F333A] bg-white dark:bg-[#122024] text-sm"/>):<p className="text-sm mt-1 text-[#263238] dark:text-white">{item.value}</p>}
            {item.record&&editing&&<details className="mt-2"><summary className="cursor-pointer text-xs text-[#2EA396]">Edit structured details</summary><div className="grid sm:grid-cols-2 gap-2 mt-2">{Object.entries(item.record).filter(([key,value])=>!['description','evidence','category'].includes(key)&&value!==null&&value!==undefined).map(([key,value])=><label key={key} className="text-[11px] text-[#687572]">{key.replace(/[A-Z]/g,char=>` ${char.toLowerCase()}`)}{Array.isArray(value)?<textarea value={value.join('\n')} onChange={event=>updateRecord(index,key,event.target.value)} rows={2} className="mt-1 w-full p-2 rounded border bg-white dark:bg-[#122024] text-xs"/>:<input value={String(value)} onChange={event=>updateRecord(index,key,event.target.value)} className="mt-1 w-full p-2 rounded border bg-white dark:bg-[#122024] text-xs"/>}</label>)}</div></details>}
            {item.recordType&&<div className="mt-2 rounded-lg bg-[#F7FBFB] dark:bg-[#0E171A] p-2"><div className="text-xs font-semibold text-[#263238] dark:text-white">Generated description · {item.summaryMethod==='gemini'?'Gemini generated':'rule-based fallback'}</div><textarea readOnly={!editing} aria-label={`Generated description for ${item.label}`} value={item.summaryValue||'No description available'} onChange={event=>updateItem(index,{summaryValue:event.target.value})} rows={3} className="mt-1 w-full p-2 rounded-lg border border-[#D8E5E2] dark:border-[#1F333A] bg-white dark:bg-[#122024] text-xs"/><label className="mt-1 flex items-center gap-2 text-xs"><input type="checkbox" checked={item.summaryAccepted||false} onChange={event=>updateItem(index,{summaryAccepted:event.target.checked})}/>Include this description in the profile</label></div>}
            {item.evidence&&<details className="mt-2"><summary className="cursor-pointer text-xs text-[#2EA396]">Source evidence · {Math.round(item.evidence.confidence*100)}% confidence{item.evidence.needsReview?' · verify':''}</summary><p className="mt-1 text-xs text-[#687572]">Section: {item.evidence.section} · method: {item.evidence.method}</p><blockquote className="mt-1 border-l-2 pl-2 text-xs text-[#687572]">{item.evidence.sourceText||'No source text retained'}</blockquote></details>}</div></div>
          </div>)}</div>}</section>})}
          <p className="text-xs text-[#687572] dark:text-[#94A3B8]">Existing list entries are preserved and selected entries are merged without case-insensitive duplicates. For a selected scalar with an existing value, the reviewed resume value replaces it only after you explicitly select it.</p>
        </>}
        <div className="text-xs text-[#687572] dark:text-[#94A3B8]">Extraction is not verification. Missing values stay unchanged. Aptitude and communication scores are never extracted from resumes. No semester values are derived from CGPA. Institution, full name, and email are shown for review but not applied through this profile flow.</div>
      </main>
      <footer className="p-4 border-t border-[#E4ECEA] dark:border-[#1F333A] flex justify-between"><button onClick={onClose} className="px-4 py-2 text-sm">Cancel</button>{review&&<button disabled={busy||!items.some(item=>item.selected&&item.supported)} onClick={apply} className="px-5 py-2.5 bg-[#2EA396] disabled:opacity-50 text-white rounded-xl text-sm font-semibold">{busy?'Saving...':'Accept Selected Sections'}</button>}</footer>
    </div>
  </div>;
};

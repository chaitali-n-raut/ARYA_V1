import mammoth from 'mammoth';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { execFile as execFileCallback } from 'node:child_process';
import { promisify } from 'node:util';
import { enrichResumeText, EnrichedResume, finalizeResumeText } from './resumeIntelligence';

const execFile=promisify(execFileCallback);

export const MAX_RESUME_BYTES = 5 * 1024 * 1024;
export const MAX_RESUME_TEXT = 100_000;

export interface ParsedResume {
  fullName: string | null;
  email: string | null;
  phone: string | null;
  degree: string | null;
  institution: string | null;
  department: string | null;
  graduationYear: number | null;
  cgpa: number | null;
  attendance: number | null;
  backlogs: number | null;
  semesterGrades: { semester: number; sgpa: number }[];
  technicalSkills: string[];
  projects: string[];
  certifications: string[];
  internships: string[];
  codingProblemsSolved: number | null;
  leetcodeSolved: number | null;
  leetcodeRating: number | null;
  codechefSolved: number | null;
  codechefRating: number | null;
  aptitudeScore: number | null;
  communicationScore: number | null;
  location?: string | null;
  skillGroups?: Record<string,string[]>;
  projectsDetailed?: any[];
  internshipsDetailed?: any[];
  certificationsDetailed?: any[];
  achievements?: string[];
  achievementsDetailed?: any[];
  resumeActivities?: any[];
  competitiveProfiles?: any[];
  evidence?: Record<string,any>;
  generation?: any;
  extraction?: any;
}

const cleanText = (input: string) => input.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').slice(0, MAX_RESUME_TEXT);
const unique = (values: string[]) => [...new Map(values.map(value => [value.trim().toLocaleLowerCase(), value.trim()])).values()].filter(Boolean);
const linesOf = (text: string) => cleanText(text).split(/\r?\n/).map(line => line.trim()).filter(Boolean);
const scalar = (text: string, expression: RegExp) => text.match(expression)?.[1]?.trim() || null;

function validateDocxArchive(buffer: Buffer): void {
  const minimum = Math.max(0, buffer.length - 65_557);
  let end = -1;
  for (let i = buffer.length - 22; i >= minimum; i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) { end = i; break; }
  }
  if (end < 0) throw new Error('The DOCX document is malformed or unsupported.');
  const entries = buffer.readUInt16LE(end + 10);
  const centralSize = buffer.readUInt32LE(end + 12);
  const centralOffset = buffer.readUInt32LE(end + 16);
  if (entries > 2000 || centralOffset + centralSize > end) throw new Error('The DOCX document exceeds safe archive limits.');
  let cursor = centralOffset;
  let uncompressedTotal = 0;
  for (let i = 0; i < entries; i++) {
    if (cursor + 46 > buffer.length || buffer.readUInt32LE(cursor) !== 0x02014b50) throw new Error('The DOCX document is malformed or unsupported.');
    const uncompressed = buffer.readUInt32LE(cursor + 24);
    const nameLength = buffer.readUInt16LE(cursor + 28);
    const extraLength = buffer.readUInt16LE(cursor + 30);
    const commentLength = buffer.readUInt16LE(cursor + 32);
    uncompressedTotal += uncompressed;
    if (uncompressedTotal > 15 * 1024 * 1024) throw new Error('The DOCX document expands beyond safe processing limits.');
    cursor += 46 + nameLength + extraLength + commentLength;
  }
}

function sectionLines(lines: string[], headings: RegExp, stop: RegExp): string[] {
  const start = lines.findIndex(line => headings.test(line.replace(/^[\s•▪●‣*\-]+/, '').replace(/[:\s]+$/, '')));
  if (start < 0) return [];
  const values: string[] = [];
  for (const raw of lines.slice(start + 1)) {
    const line = raw.replace(/^[•▪●‣\-*\d.)\s]+/, '').trim();
    if (!line) continue;
    if (stop.test(line.replace(/[:\s]+$/, ''))) break;
    if (/^[A-Z][A-Z &/()'-]{2,48}:?$/.test(line)) break;
    values.push(line);
  }
  return values;
}

export function parseResumeText(input: string): EnrichedResume {
  const text = cleanText(input);
  const lines = linesOf(text);
  const skillsLines = sectionLines(lines, /^(technical\s+)?skills?(?:\s+(?:&|and)\s+technologies)?$|^technical\s+proficiencies$/i, /^(projects?|education|certifications?|internships?|experience|work experience|achievements?|awards?|publications?)$/i);
  const projectLines = sectionLines(lines, /^(academic\s+|personal\s+|selected\s+)?projects?$|^project experience$/i, /^(education|skills?|certifications?|internships?|experience|work experience|achievements?|awards?|publications?)$/i);
  const certificationLines = sectionLines(lines, /^(certifications?|certificates?|licenses and certifications)$/i, /^(education|skills?|projects?|internships?|experience|work experience|achievements?|awards?|publications?)$/i);
  const internshipLines = sectionLines(lines, /^(internships?|experience|work experience|professional experience|industry experience|employment history)$/i, /^(education|skills?|projects?|certifications?|achievements?|awards?|publications?)$/i);

  const name = scalar(text, /^(?:full\s+)?name\s*:\s*([^\r\n]{2,80})/im) || (() => {
    const candidate = lines.slice(0,4).find(line =>
      (/^(?:[A-Z][a-z]+(?:['-][A-Za-z]+)?\s+){1,3}[A-Z][a-z]+(?:['-][A-Za-z]+)?$/.test(line) || /^[A-Z]{2,}(?:\s+[A-Z]{2,}){1,3}$/.test(line)) &&
      !/^(resume|curriculum vitae|profile|contact|summary|final year student)$/i.test(line)
    );
    return candidate || null;
  })();
  const email = scalar(text, /\b([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})\b/i);
  const phone = scalar(text, /(?:phone|mobile|contact(?:\s+number)?)\s*[:\-]\s*(\+?[\d][\d\s().-]{7,19}\d)/i);
  const degree = scalar(text, /\b(B\s*\.?(?:Tech|E|Sc|Com|A|Eng)\.?|M\s*\.?(?:Tech|E|Sc|Com|A|Eng)\.?|Ph\s*\.?D\.?|Bachelor(?:'s)?(?:\s+of\s+[A-Za-z &]+)?|Master(?:'s)?(?:\s+of\s+[A-Za-z &]+)?|Diploma)\b/i);
  const institution = scalar(text, /^(?:institution|university|college|institute)\s*:\s*([^\r\n]{2,120})/im) || scalar(text, /^([^\r\n]{3,120}(?:University|College|Institute)[^\r\n]*)$/im);
  const department = scalar(text, /^(?:department|branch|major|specialization)\s*:\s*([^\r\n]{2,100})/im) || text.match(/\b(Computer\s+Science\s*(?:and|&)\s*Engineering|Computer\s+Science|Information\s+Technology|Data\s+Science|Electronics\s+and\s+Communication)\b/i)?.[1] || null;
  const graduationYearRaw = scalar(text, /\b(?:expected(?:\s+graduation)?|graduation(?:\s+year)?|year\s+of\s+graduation)\s*[:\-]?\s*((?:19|20)\d{2})\b/i);
  const cgpaRaw = scalar(text, /\b(?:CGPA|Cumulative\s+GPA)\s*[:=\-]\s*(\d{1,2}(?:\.\d{1,2})?)\b/i);
  const attendanceRaw = scalar(text, /\battendance(?:\s+percentage)?\s*[:=\-]\s*(\d{1,3}(?:\.\d+)?)\s*%?/i);
  const backlogsRaw = scalar(text, /\b(?:active\s+)?backlogs?\s*[:=\-]\s*(\d{1,2})\b/i);
  // Aptitude and communication are assessment measurements, never resume-extracted facts.
  const codingRaw = scalar(text, /\b(?:total\s+)?coding\s+problems\s+(?:solved|completed)\s*[:=\-]?\s*(\d{1,5})\b/i) || scalar(text, /\b(\d{1,5})\s+(?:coding\s+)?problems\s+solved\b/i);
  const leetcodeRaw = scalar(text, /\bLeetCode\s*(?:problems?\s*)?(?:solved\s*)?[:=\-]\s*(\d{1,5})\b/i) || scalar(text, /\b(\d{1,5})\s+problems?\s+solved\s+on\s+LeetCode\b/i);
  const leetcodeRatingRaw = scalar(text, /\bLeetCode\s+(?:contest\s+)?rating\s*[:=\-]\s*(\d{1,5})\b/i);
  const codechefRaw = scalar(text, /\bCodeChef\s*(?:problems?\s*)?(?:solved\s*)?[:=\-]\s*(\d{1,5})\b/i) || scalar(text, /\b(\d{1,5})\s+problems?\s+solved\s+on\s+CodeChef\b/i);
  const codechefRatingRaw = scalar(text, /\bCodeChef\s+(?:contest\s+)?rating\s*[:=\-]\s*(\d{1,5})\b/i);
  const semesterGrades = [...text.matchAll(/\bsemester\s*(\d{1,2})\s*[:=\-]\s*(\d(?:\.\d{1,2})?)\b/gi)]
    .map(match => ({ semester: Number(match[1]), sgpa: Number(match[2]) }))
    .filter(row => row.semester >= 1 && row.semester <= 12 && row.sgpa >= 0 && row.sgpa <= 10)
    .filter((row, index, rows) => rows.findIndex(item => item.semester === row.semester) === index)
    .sort((a, b) => a.semester - b.semester);

  const skills = unique(skillsLines.flatMap(line => line.split(/[,;|•]/).map(item => item.trim().replace(/^[A-Za-z &/]+:\s*/, '')).filter(Boolean)));
  const projects = unique(projectLines.reduce<string[]>((groups, rawLine) => {
    const line = rawLine.replace(/\s*[-|–—]\s*/g, ' — ');
    const looksLikeTitle = /^[A-Z][\w'-]*(?:\s+[A-Z][\w'&-]*){1,7}$/.test(line);
    if (looksLikeTitle || groups.length === 0) groups.push(line);
    else groups[groups.length - 1] = `${groups[groups.length - 1]} â€” ${line}`;
    return groups;
  }, []));
  const certifications = unique(certificationLines);
  const directInternships = [...internshipLines.join(' ').matchAll(/(?:worked|working|served)\s+as\s+([^\r\n.;]{3,100}?)\s+at\s+([^\r\n.;]{2,100}?)\s+for\s+(\d+(?:\.\d+)?\s+(?:months?|years?))/gi)]
    .map(match => `${match[1].trim()} â€” ${match[2].trim()} â€” ${match[3].trim()}`);
  const groupedInternshipLines:string[]=[];
  for(const line of internshipLines){
    if(/^(?:duration|dates?|period)\s*:/i.test(line)&&groupedInternshipLines.length){groupedInternshipLines[groupedInternshipLines.length-1]=`${groupedInternshipLines[groupedInternshipLines.length-1]} â€” ${line}`;continue;}
    groupedInternshipLines.push(line);
  }
  const sectionInternships=groupedInternshipLines.filter(line=>/intern|company|organization|role|months?|years?/i.test(line)).filter(line=>
    !directInternships.some(direct=>direct.split(' â€” ').slice(0,2).some(part=>line.toLocaleLowerCase().includes(part.toLocaleLowerCase())))
  );
  const internships = unique([...directInternships,...sectionInternships]);
  const asNumber = (value: string | null, min: number, max: number) => {
    if (value === null) return null;
    const n = Number(value);
    return Number.isFinite(n) && n >= min && n <= max ? n : null;
  };

  const result:ParsedResume = {
    fullName: name,
    email,
    phone,
    degree,
    institution,
    department,
    graduationYear: graduationYearRaw ? Number(graduationYearRaw) : null,
    cgpa: asNumber(cgpaRaw, 0, 10),
    attendance: asNumber(attendanceRaw, 0, 100),
    backlogs: asNumber(backlogsRaw, 0, 100),
    semesterGrades,
    technicalSkills: skills,
    projects,
    certifications,
    internships,
    codingProblemsSolved: asNumber(codingRaw, 0, 100_000),
    leetcodeSolved: asNumber(leetcodeRaw, 0, 100_000),
    leetcodeRating: asNumber(leetcodeRatingRaw, 0, 100_000),
    codechefSolved: asNumber(codechefRaw, 0, 100_000),
    codechefRating: asNumber(codechefRatingRaw, 0, 100_000),
    aptitudeScore: null,
    communicationScore: null
  };
  return enrichResumeText(text, result);
}

export interface ResumeTextExtraction { text: string; method: 'pdf-text'|'docx-text'|'txt'|'ocr'|'antiword'|'unavailable'; warnings: string[]; pages?: number; }

async function runOcr(buffer:Buffer):Promise<{text:string;pages:number}>{
  const renderer=process.env.PDFTOPPM_CMD;const tesseract=process.env.TESSERACT_CMD;
  if(!renderer||!tesseract)return {text:'',pages:0};
  const directory=path.join(os.tmpdir(),`arya-resume-ocr-${randomUUID()}`);fs.mkdirSync(directory,{recursive:true});
  try{
    const source=path.join(directory,'input.pdf');const prefix=path.join(directory,'page');fs.writeFileSync(source,buffer,{flag:'wx'});
    await execFile(renderer,['-f','1','-l','25','-r','180','-png',source,prefix],{timeout:45000,maxBuffer:2*1024*1024,windowsHide:true});
    const images=fs.readdirSync(directory).filter(file=>/^page-\d+\.png$/i.test(file)).sort((a,b)=>Number(a.match(/\d+/)?.[0])-Number(b.match(/\d+/)?.[0]));
    const text:string[]=[];for(const image of images){const result=await execFile(tesseract,[path.join(directory,image),'stdout','--psm','3'],{timeout:30000,maxBuffer:2*1024*1024,windowsHide:true});if(result.stdout.trim())text.push(result.stdout);}
    return {text:finalizeResumeText(text.join('\n')),pages:images.length};
  }finally{fs.rmSync(directory,{recursive:true,force:true});}
}

export async function extractResumeDocument(buffer: Buffer, extension: string): Promise<ResumeTextExtraction> {
  if (!buffer.length || buffer.length > MAX_RESUME_BYTES) throw new Error('Resume must be between 1 byte and 5 MB.');
  let text = '';let method:ResumeTextExtraction['method']='unavailable';const warnings:string[]=[];let pages:number|undefined;
  if (extension === '.txt') {
    text = new TextDecoder('utf-8', { fatal: false }).decode(buffer);
    method='txt';
  } else if(extension==='.doc'){
    if(buffer.subarray(0,8).toString('hex')!=='d0cf11e0a1b11ae1')throw new Error('The legacy DOC document is malformed or unsupported.');
    const antiword=process.env.ANTIWORD_CMD;
    if(!antiword){warnings.push('Legacy DOC text extraction is unavailable. Configure ANTIWORD_CMD to enable safe extraction; the original file has been retained.');return {text:'',method,warnings};}
    const directory=path.join(os.tmpdir(),`arya-resume-doc-${randomUUID()}`);fs.mkdirSync(directory,{recursive:true});const source=path.join(directory,'input.doc');
    try{fs.writeFileSync(source,buffer,{flag:'wx'});const result=await execFile(antiword,[source],{timeout:30000,maxBuffer:MAX_RESUME_TEXT*4,windowsHide:true});text=result.stdout;method='antiword';}finally{fs.rmSync(directory,{recursive:true,force:true});}
  } else if (extension === '.docx') {
    if (buffer.subarray(0, 2).toString('ascii') !== 'PK') throw new Error('The DOCX document is malformed or unsupported.');
    validateDocxArchive(buffer);
    const result = await mammoth.convertToHtml({ buffer });
    const html=result.value.replace(/<\/(?:p|div|h[1-6]|li|tr)>/gi,'\n').replace(/<br\s*\/?>/gi,'\n').replace(/<\/(?:td|th)>/gi,' | ');
    const visible=html.replace(/<[^>]*>/g,' ').replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&#39;/g,"'").replace(/&quot;/g,'"');
    const raw=await mammoth.extractRawText({buffer});text=visible.trim().length>raw.value.trim().length?visible:raw.value;method='docx-text';
  } else if (extension === '.pdf') {
    if (buffer.subarray(0, 5).toString('ascii') !== '%PDF-') throw new Error('The PDF document is malformed or unsupported.');
    // Loaded lazily: pdf-parse needs a native canvas library. If that library is missing on this
    // machine only PDF parsing is affected - the API server itself still starts.
    let PDFParse: typeof import('pdf-parse').PDFParse;
    try {
      ({ PDFParse } = await import('pdf-parse'));
    } catch {
      throw new Error('PDF parsing is unavailable on this server (native dependency missing). Upload a DOCX or TXT resume, or run `npm install` again.');
    }
    const parser = new PDFParse({ data: buffer });
    try {
      const result = await parser.getText();
      text = result.text;
      pages=result.total;
    } finally {
      await parser.destroy();
    }
    method='pdf-text';
    if(text.replace(/\s/g,'').length<30){
      try{const ocr=await runOcr(buffer);if(ocr.text){text=ocr.text;method='ocr';pages=ocr.pages;}else warnings.push('This PDF appears to be scanned or contains no selectable text. OCR is unavailable; configure PDFTOPPM_CMD and TESSERACT_CMD. The original resume has been retained for manual review.');}
      catch{warnings.push('OCR processing failed. The original resume has been retained; please try a text-based PDF or enter profile details manually.');}
    }
  } else {
    throw new Error('Supported resume files are PDF, TXT, or DOCX.');
  }
  return {text:finalizeResumeText(cleanText(text)),method,warnings,pages};
}

export async function extractResumeText(buffer: Buffer, extension: string): Promise<string> {
  return (await extractResumeDocument(buffer,extension)).text;
}

export function resumeParseStatus(extracted: ParsedResume): 'PARSED' | 'PARTIALLY_PARSED' | 'FAILED' {
  const sections = [
    extracted.fullName || extracted.email || extracted.phone,
    extracted.degree || extracted.institution || extracted.department || extracted.graduationYear || extracted.cgpa !== null || extracted.attendance !== null || extracted.backlogs !== null || extracted.semesterGrades.length,
    extracted.technicalSkills.length,
    extracted.projects.length,
    extracted.certifications.length,
    extracted.internships.length,
    extracted.codingProblemsSolved !== null || extracted.leetcodeSolved !== null || extracted.leetcodeRating !== null || extracted.codechefSolved !== null || extracted.codechefRating !== null,
    extracted.aptitudeScore !== null || extracted.communicationScore !== null,
    extracted.achievements?.length || extracted.achievementsDetailed?.length || extracted.resumeActivities?.length
  ].filter(Boolean).length;
  return sections >= 3 ? 'PARSED' : 'PARTIALLY_PARSED';
}

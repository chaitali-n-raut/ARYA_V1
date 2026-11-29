import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractResumeDocument, extractResumeText, parseResumeText, resumeParseStatus } from './resumeParser';

const here=path.dirname(fileURLToPath(import.meta.url));

function makePdf(text:string):Buffer{
  const escape=(value:string)=>value.replace(/\\/g,'\\\\').replace(/\(/g,'\\(').replace(/\)/g,'\\)');
  const stream=`BT /F1 10 Tf 72 760 Td 13 TL ${text.split(/\r?\n/).map(line=>`(${escape(line)}) Tj T*`).join(' ')} ET`;
  const objects=[
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`
  ];
  let pdf='%PDF-1.4\n';const offsets=[0];
  objects.forEach((object,index)=>{offsets.push(Buffer.byteLength(pdf));pdf+=`${index+1} 0 obj\n${object}\nendobj\n`;});
  const xref=Buffer.byteLength(pdf);pdf+=`xref\n0 ${objects.length+1}\n0000000000 65535 f \n`;
  for(const offset of offsets.slice(1))pdf+=`${String(offset).padStart(10,'0')} 00000 n \n`;
  pdf+=`trailer\n<< /Size ${objects.length+1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(pdf,'binary');
}

test('TXT extraction and explicit profile parsing preserve missing values',async()=>{
  const content=[
    'Name: Example Student','Email: example@student.test','Phone: +91 9876543210',
    'CGPA: 8.40','Graduation Year: 2027','Semester 1: 7.8','Semester 2: 8.1',
    'Skills','Python, SQL, Python, Power BI','Projects','Student Placement Analytics â€” Built a dashboard',
    'Certifications','Microsoft Power BI Data Analyst','Internship','Worked as Data Analytics Intern at Example Org for 2 months',
    'Coding problems solved: 120','Aptitude: 78/100','Communication: 8/10'
  ].join('\n');
  const resultText=await extractResumeText(Buffer.from(content,'utf8'),'.txt');
  const parsed=parseResumeText(resultText);
  assert.equal(parsed.cgpa,8.4);assert.equal(parsed.attendance,null);assert.equal(parsed.backlogs,null);
  assert.deepEqual(parsed.semesterGrades,[{semester:1,sgpa:7.8},{semester:2,sgpa:8.1}]);
  assert.ok(['Python','SQL','Power BI'].every(skill=>parsed.technicalSkills.includes(skill)));
  assert.equal(parsed.projects.length,1);assert.equal(parsed.certifications.length,1);
  assert.equal(parsed.internships.length,1);assert.match(parsed.internships[0],/Example Org.*Data Analytics Intern.*2 months/);
  assert.equal(parsed.codingProblemsSolved,120);assert.equal(parsed.aptitudeScore,null);assert.equal(parsed.communicationScore,null);
  assert.equal(resumeParseStatus(parsed),'PARSED');
});

test('PDF text extraction reads text-based PDFs and does not infer missing profile fields',async()=>{
  const text=await extractResumeText(makePdf('Name: Example Student CGPA: 8.40'),'.pdf');
  const parsed=parseResumeText(text);
  assert.match(text,/Example Student/);assert.equal(parsed.cgpa,8.4);assert.equal(parsed.attendance,null);assert.deepEqual(parsed.semesterGrades,[]);
});

test('generated multi-line PDF preserves the synthetic Aarav internship and certification sections',async()=>{
  const fixture=fs.readFileSync(path.resolve(here,'fixtures/aarav-resume-regression.txt'),'utf8');
  const extracted=await extractResumeDocument(makePdf(fixture),'.pdf');
  assert.match(extracted.text,/INTERNSHIP EXPERIENCE/i);assert.match(extracted.text,/CERTIFICATIONS\s*&\s*DEVELOPMENT/i);
  const parsed=parseResumeText(extracted.text);
  assert.equal(parsed.internshipsDetailed.length,2);assert.equal(parsed.certificationsDetailed.length,4);
  assert.equal(parsed.projectsDetailed.length,3);
  assert.ok(parsed.internshipsDetailed.every(item=>item.evidence.some(record=>record.sourceText.includes('Academic Demo Experience'))));
  assert.ok(parsed.certificationsDetailed.every(item=>item.issuer===null&&item.issueDate===null&&item.evidence.length>0));
});

test('PDF with no selectable text returns an explicit OCR-unavailable warning when OCR is not configured',async()=>{
  const renderer=process.env.PDFTOPPM_CMD;const tesseract=process.env.TESSERACT_CMD;
  delete process.env.PDFTOPPM_CMD;delete process.env.TESSERACT_CMD;
  try{
    const result=await extractResumeDocument(makePdf(''),'.pdf');
    assert.equal(result.text,'');
    assert.match(result.warnings.join(' '),/OCR is unavailable/i);
  }finally{
    if(renderer===undefined)delete process.env.PDFTOPPM_CMD;else process.env.PDFTOPPM_CMD=renderer;
    if(tesseract===undefined)delete process.env.TESSERACT_CMD;else process.env.TESSERACT_CMD=tesseract;
  }
});

test('explicit coding ratings, categorized skills, and project descriptions remain mapped',()=>{
  const parsed=parseResumeText([
    'CGPA: 8.60','Attendance: 91%','Backlogs: 0','Coding problems solved: 150',
    'LeetCode problems solved: 90','LeetCode rating: 1650','CodeChef rating: 1420',
    'Aptitude: 78/100','Communication: 8/10','Technical Skills',
    'Programming: Python, SQL','Data: Pandas, Excel','Visualization: Power BI','Machine Learning: Scikit-learn',
    'Projects','Student Placement Analytics','Academic project using Python and Pandas.',
    'Heart Disease Prediction','Machine learning project using Scikit-learn.','Certifications',
    'Microsoft Power BI Data Analyst â€” 2026','Internships','DataWorks Solutions â€” Data Analytics Intern â€” 2 months'
  ].join('\n'));
  assert.equal(parsed.cgpa,8.6);assert.equal(parsed.attendance,91);assert.equal(parsed.backlogs,0);
  assert.equal(parsed.codingProblemsSolved,150);assert.equal(parsed.leetcodeSolved,90);
  assert.equal(parsed.leetcodeRating,1650);assert.equal(parsed.codechefRating,1420);
  assert.equal(parsed.aptitudeScore,null);assert.equal(parsed.communicationScore,null);
  assert.ok(['Python','SQL','Pandas','Excel','Power BI','scikit-learn','Machine Learning'].every(skill=>parsed.technicalSkills.includes(skill)));
  assert.equal(parsed.projects.length,2);assert.ok(parsed.projectsDetailed?.[0].description.sourceFacts.some(fact=>/Python and Pandas/.test(fact)));
});

test('DOCX text extraction handles valid Word documents',async()=>{
  const fixture=path.resolve(here,'fixtures/resume-parser-test.docx');
  const text=await extractResumeText(fs.readFileSync(fixture),'.docx');
  assert.ok(text.trim().length>0);
});

test('internship section keeps role, organization, and explicit duration together',()=>{
  const parsed=parseResumeText('INTERNSHIP\nDataWorks Solutions - Data Analytics Intern\nDuration: 2 months\nEDUCATION\nB.Tech');
  assert.match(parsed.internships[0],/DataWorks Solutions.*Data Analytics Intern.*2 months/);
  assert.match(parsed.internships[0],/DataWorks Solutions.*Data Analytics Intern.*2 months/);
});

test('parser does not promote a generic heading to a student name',()=>{
  const parsed=parseResumeText('Profile\nFinal Year Student\nInterested in data analytics');
  assert.equal(parsed.fullName,null);
});

test('malformed documents, empty PDFs, and oversized files fail safely',async()=>{
  await assert.rejects(extractResumeText(Buffer.from('not a pdf'),'.pdf'),/malformed/);
  await assert.rejects(extractResumeText(Buffer.from('not a zip'),'.docx'),/malformed/);
  await assert.rejects(extractResumeText(Buffer.alloc(5*1024*1024+1),'.txt'),/5 MB/);
  const empty=parseResumeText('');assert.equal(resumeParseStatus(empty),'PARTIALLY_PARSED');
});

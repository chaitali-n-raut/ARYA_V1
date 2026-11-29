import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseResumeText } from './resumeParser';
import { generateResumeDescriptions } from './resumeGeneration';

test('generation disabled by default returns explicitly labeled factual fallback summaries',async()=>{
  const enabled=process.env.RESUME_GENERATION_ENABLED;const key=process.env.GEMINI_API_KEY;
  delete process.env.RESUME_GENERATION_ENABLED;delete process.env.GEMINI_API_KEY;
  try{
    const parsed=parseResumeText('Projects\nStudent Record Portal\nBuilt a student records web application using React and MySQL.');
    const result=await generateResumeDescriptions(parsed);
    assert.equal(result.generation?.provider,'rule_based_fallback');
    assert.match(result.generation?.notice||'',/not AI-generated/i);
    assert.ok(result.projectsDetailed[0].description.text.length>30);
    assert.equal(result.projectsDetailed[0].description.method,'rule_based_fallback');
  }finally{
    if(enabled===undefined)delete process.env.RESUME_GENERATION_ENABLED;else process.env.RESUME_GENERATION_ENABLED=enabled;
    if(key===undefined)delete process.env.GEMINI_API_KEY;else process.env.GEMINI_API_KEY=key;
  }
});

test('configured Gemini request extracts only source-grounded records from relevant sections',async()=>{
  const parsed=parseResumeText([
    'Name: Private Synthetic Person','Email: private@example.test',
    'Industry Certifications','Cloud Security Essentials - Example Institute - 2024','Credential ID: ABC123',
    'Academic Achievements','Winner of Example Cloud Challenge, 2025'
  ].join('\n'));
  let requestBody='';let requestModel='';
  const result=await generateResumeDescriptions(parsed,{
    enabled:true,apiKey:'synthetic-test-only',model:'gemini-3.8-flash',
    client:{models:{generateContent:async request=>{requestBody=String(request.contents);requestModel=request.model;return {text:JSON.stringify({
      internships:[],
      certifications:[{name:'Cloud Security Essentials',issuer:'Example Institute',issueDate:'2024',credentialId:'ABC123',evidenceText:'Cloud Security Essentials - Example Institute - 2024\nCredential ID: ABC123',description:'Completed Cloud Security Essentials through Example Institute in 2024.'}],
      achievements:[{title:'Winner of Example Cloud Challenge',event:'Example Cloud Challenge',date:'2025',recognition:'Winner',evidenceText:'Winner of Example Cloud Challenge, 2025',description:'Won the Example Cloud Challenge in 2025.'}],activities:[],projectDescriptions:[],internshipDescriptions:[]
    })};}}}
  });
  assert.equal(requestModel,'gemini-3.8-flash');
  assert.ok(!requestBody.includes('private@example.test'));
  assert.equal(result.generation?.provider,'gemini');
  assert.ok(result.certificationsDetailed[0].evidence.some(item=>item.method==='model_assisted'));
  assert.ok(result.achievementsDetailed[0].evidence[0].sourceText.includes('Winner'));
});

test('Gemini request failure preserves deterministic extraction and reports fallback',async()=>{
  const parsed=parseResumeText('Industry Certifications\nCloud Security Essentials - Example Institute - 2024');
  const result=await generateResumeDescriptions(parsed,{enabled:true,apiKey:'synthetic-test-only',client:{models:{generateContent:async()=>{throw new Error('synthetic provider failure');}}}});
  assert.equal(result.generation?.provider,'rule_based_fallback');
  assert.equal(result.certificationsDetailed.length,1);
  assert.equal(result.certificationsDetailed[0].name,'Cloud Security Essentials');
});

test('malformed Gemini JSON preserves deterministic records and falls back safely',async()=>{
  const parsed=parseResumeText('Industry Certifications\nCloud Security Essentials - Example Institute - 2024');
  const result=await generateResumeDescriptions(parsed,{enabled:true,apiKey:'synthetic-test-only',client:{models:{generateContent:async()=>({text:'not valid JSON'})}}});
  assert.equal(result.generation?.provider,'rule_based_fallback');
  assert.equal(result.certificationsDetailed.length,1);
  assert.equal(result.certificationsDetailed[0].name,'Cloud Security Essentials');
  assert.equal(result.certificationsDetailed[0].description.method,'rule_based_fallback');
});

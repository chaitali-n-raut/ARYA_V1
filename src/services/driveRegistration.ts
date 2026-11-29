import { RegistrationQuestion, RegistrationQuestionType } from '../types';

const CHOICE_TYPES:RegistrationQuestionType[]=['dropdown','single_choice','multiple_choice'];
const ALLOWED_TYPES:RegistrationQuestionType[]=['short_answer','long_answer','email','phone','number','dropdown','single_choice','multiple_choice','checkbox','date'];

export function validateRegistrationQuestions(value:unknown):string|null{
  if(value===undefined||value===null)return null;if(!Array.isArray(value)||value.length>30)return 'Registration form must contain at most 30 questions.';
  const seen=new Set<string>();
  for(const raw of value){const q=raw as RegistrationQuestion;const id=String(q?.id||'').trim();const label=String(q?.label||'').trim();if(!/^[A-Za-z0-9_-]{1,80}$/.test(id)||seen.has(id))return 'Registration question IDs must be unique and valid.';seen.add(id);if(!label||label.length>240)return 'Each registration question needs a label of 1–240 characters.';if(!ALLOWED_TYPES.includes(q.type))return 'Unsupported registration question type. Secure file questions are not supported.';if(CHOICE_TYPES.includes(q.type)){const options=Array.isArray(q.options)?q.options.map(x=>String(x).trim()).filter(Boolean):[];if(options.length<2||options.length>50||new Set(options.map(x=>x.toLowerCase())).size!==options.length||options.some(x=>x.length>200))return `Question “${label}” needs 2–50 unique options.`;}}
  return null;
}

export function validateRegistrationAnswers(questions:RegistrationQuestion[],input:unknown):{answers:Record<string,unknown>;errors:Record<string,string>}{
  const source=input&&typeof input==='object'&&!Array.isArray(input)?input as Record<string,unknown>:{};const answers:Record<string,unknown>={};const errors:Record<string,string>={};
  for(const q of questions||[]){const raw=source[q.id];const missing=raw===undefined||raw===null||raw===''||(Array.isArray(raw)&&raw.length===0)||raw===false;
    if(missing){if(q.required)errors[q.id]='This field is required.';else if(q.type==='checkbox')answers[q.id]=false;continue;}
    if(['short_answer','long_answer','email','phone','date','dropdown','single_choice'].includes(q.type)){
      if(typeof raw!=='string'){errors[q.id]='Enter a text value.';continue;}const value=raw.trim();const limit=q.type==='long_answer'?5000:1000;if(value.length>limit){errors[q.id]=`Keep this answer under ${limit} characters.`;continue;}
      if(q.type==='email'&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)){errors[q.id]='Enter a valid email address.';continue;}
      if(q.type==='phone'&&!/^\+?[\d().\s-]{7,24}$/.test(value)||q.type==='phone'&&value.replace(/\D/g,'').length<7||q.type==='phone'&&value.replace(/\D/g,'').length>15){errors[q.id]='Enter a valid phone number with 7–15 digits.';continue;}
      if(q.type==='date'&&(!/^\d{4}-\d{2}-\d{2}$/.test(value)||Number.isNaN(Date.parse(`${value}T00:00:00Z`)))){errors[q.id]='Enter a valid date.';continue;}
      if((q.type==='dropdown'||q.type==='single_choice')&&!(q.options||[]).includes(value)){errors[q.id]='Choose one of the listed options.';continue;}
      answers[q.id]=value;
    }else if(q.type==='number'){
      const number=typeof raw==='number'?raw:typeof raw==='string'&&raw.trim()?Number(raw):NaN;if(!Number.isFinite(number)||Math.abs(number)>1e12)errors[q.id]='Enter a valid number.';else answers[q.id]=number;
    }else if(q.type==='multiple_choice'){
      if(!Array.isArray(raw)||raw.some(x=>typeof x!=='string'||!(q.options||[]).includes(x))){errors[q.id]='Choose only from the listed options.';continue;}answers[q.id]=[...new Set(raw)];
    }else if(q.type==='checkbox'){
      if(typeof raw!=='boolean'){errors[q.id]='Choose yes or no.';continue;}answers[q.id]=raw;
    }
  }
  const known=new Set((questions||[]).map(q=>q.id));if(Object.keys(source).some(key=>!known.has(key)))errors._form='The form contains an unknown question. Refresh and try again.';
  return{answers,errors};
}

export type RegistrationReviewState = { view: 'form' | 'review'; answers: Record<string,unknown>; errors: Record<string,string> };

export function transitionToRegistrationReview(questions:RegistrationQuestion[],answers:Record<string,unknown>):RegistrationReviewState{
  const result=validateRegistrationAnswers(questions,answers);
  return{view:Object.keys(result.errors).length?'form':'review',answers:result.answers,errors:result.errors};
}

export function transitionToRegistrationEdit(answers:Record<string,unknown>):RegistrationReviewState{
  return{view:'form',answers:{...answers},errors:{}};
}

export function hasValidRegistrationResume(required:boolean,selectedResumeId:string|undefined,ownedResumeIds:string[]):boolean{
  return !required||Boolean(selectedResumeId&&ownedResumeIds.includes(selectedResumeId));
}

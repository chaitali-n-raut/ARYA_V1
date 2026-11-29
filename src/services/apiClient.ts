import { StudentRecord, StudentResume, User } from '../types';
import { normalizeResumeUploadResponse, ResumeUploadResult } from './resumeUploadContract';

// Empty = same origin: in development Vite proxies /api to the backend (see vite.config.ts), which avoids
// CORS and cookie problems. Set VITE_API_URL only if the API is hosted somewhere else.
const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

function networkError(): Error {
  return new Error('Cannot reach the ARYA backend server. Start it with "npm run backend" (or run everything with "npm run dev"), then try again.');
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...options,
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) }
    });
  } catch {
    throw networkError();
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) { const error: any = new Error(data.error || `API request failed (${response.status})`); error.fieldErrors = data.fieldErrors || (data.field ? { [data.field]: data.error } : undefined); throw error; }
  return data as T;
}

export const apiClient = {
  baseUrl: API_BASE,
  health: () => request<any>('/api/health'),
  tenants: () => request<any[]>('/api/tenants'),
  submitInstitutionRequest: (body: any) => request<any>('/api/institutions/register', { method: 'POST', body: JSON.stringify(body) }),
  me: () => request<{user: User; tenant: any}>('/api/auth/me'),
  users: (role?: string) => request<User[]>(`/api/users${role ? `?role=${encodeURIComponent(role)}` : ''}`),
  register: (body: any) => request<{user: User; tenant: any}>('/api/auth/register', { method: 'POST', body: JSON.stringify(body) }),
  registerRecruiter: (body: any) => request<{user: User; tenant: any}>('/api/recruiter/register', { method: 'POST', body: JSON.stringify(body) }),
  login: (body: any) => request<{user: User; tenant: any}>('/api/auth/login', { method: 'POST', body: JSON.stringify(body) }),
  logout: () => request<any>('/api/auth/logout', { method: 'POST' }),
  students: () => request<StudentRecord[]>('/api/students'),
  getStudent: (id: string) => request<StudentRecord>(`/api/students/${encodeURIComponent(id)}`),
  saveStudent: (student: StudentRecord) => request<StudentRecord>(`/api/students/${encodeURIComponent(student.Student_ID)}`, { method: 'PUT', body: JSON.stringify(student) }),
  async uploadResume(studentId:string,file:File,metadata:{label?:string;targetRole?:string}={}):Promise<ResumeUploadResult & {resumes:StudentResume[]}>{
    const extension=file.name.toLowerCase().slice(file.name.lastIndexOf('.'));
    const fallbackMime:Record<string,string>={'.pdf':'application/pdf','.txt':'text/plain','.doc':'application/msword','.docx':'application/vnd.openxmlformats-officedocument.wordprocessingml.document'};
    let response: Response;
    try {
      response=await fetch(`${API_BASE}/api/students/${encodeURIComponent(studentId)}/resume`,{method:'PUT',credentials:'include',headers:{'Content-Type':file.type||fallbackMime[extension]||'application/octet-stream','X-File-Name':encodeURIComponent(file.name),'X-Resume-Label':encodeURIComponent(metadata.label||''),'X-Target-Role':encodeURIComponent(metadata.targetRole||'')},body:file});
    } catch { throw networkError(); }
    const data=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(data.error||`Resume upload failed (${response.status})`);
    return {...normalizeResumeUploadResponse(data),resumes:Array.isArray(data.resumes)?data.resumes:[]};
  },
  deleteResume: (studentId:string,resumeId:string) => request<{success:boolean;resumes:StudentResume[]}>(`/api/students/${encodeURIComponent(studentId)}/resumes/${encodeURIComponent(resumeId)}`,{method:'DELETE'}),
  setDefaultResume: (studentId:string,resumeId:string) => request<{success:boolean;resumes:StudentResume[]}>(`/api/students/${encodeURIComponent(studentId)}/resumes/${encodeURIComponent(resumeId)}/default`,{method:'PUT',body:'{}'}),
  resumeUrl: (studentId:string,resumeId:string) => `${API_BASE}/api/students/${encodeURIComponent(studentId)}/resumes/${encodeURIComponent(resumeId)}/file`,
  applicationResumeUrl: (applicationId:string) => `${API_BASE}/api/applications/${encodeURIComponent(applicationId)}/resume`,
  createStudent: (student: StudentRecord) => request<StudentRecord>('/api/students', { method: 'POST', body: JSON.stringify(student) }),
  bulkStudents: (students: StudentRecord[], batchId: string) => request<any>('/api/students/bulk', { method: 'POST', body: JSON.stringify({ students, batchId }) }),
  assignMentor: (studentId: string, mentorName: string, mentorEmail: string) => request<StudentRecord>(`/api/students/${encodeURIComponent(studentId)}/mentor`, { method: 'POST', body: JSON.stringify({ mentorName, mentorEmail }) }),
  addMentoringNote: (studentId: string, note: string) => request<StudentRecord>(`/api/students/${encodeURIComponent(studentId)}/mentoring-note`, { method: 'POST', body: JSON.stringify({ note }) }),
  deleteStudent: (id: string) => request<any>(`/api/students/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  importBatches: () => request<any[]>('/api/import-batches'),
  createImportBatch: (body: any) => request<any>('/api/import-batches', { method: 'POST', body: JSON.stringify(body) }),
  updateImportBatch: (id: string, body: any) => request<any>(`/api/import-batches/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteImportBatch: (id: string) => request<any>(`/api/import-batches/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  recruiters: () => request<User[]>('/api/recruiters'),
  recruiterProfile: () => request<User>('/api/recruiter/profile'),
  updateRecruiterProfile: (body: any) => request<User>('/api/recruiter/profile', { method: 'PATCH', body: JSON.stringify(body) }),
  recruiterOpportunities: () => request<any[]>('/api/recruiter/opportunities'),
  recruiterOpportunity: (id: string) => request<any>(`/api/recruiter/opportunities/${encodeURIComponent(id)}`),
  saveRecruiterOpportunity: (body: any, id?: string) => request<any>(id ? `/api/recruiter/opportunities/${encodeURIComponent(id)}` : '/api/recruiter/opportunities', { method: id ? 'PUT' : 'POST', body: JSON.stringify(body) }),
  submitRecruiterOpportunity: (id: string) => request<any>(`/api/recruiter/opportunities/${encodeURIComponent(id)}/submit`, { method: 'POST', body: '{}' }),
  deleteRecruiterOpportunity: (id: string) => request<any>(`/api/recruiter/opportunities/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  async uploadOpportunityDocument(id: string, file: File, classification: string, documentType = 'Supporting Document') {
    let response: Response;
    try { response = await fetch(`${API_BASE}/api/recruiter/opportunities/${encodeURIComponent(id)}/documents`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': file.type || 'application/pdf', 'X-File-Name': encodeURIComponent(file.name), 'X-Document-Classification': classification, 'X-Document-Type': documentType }, body: file }); }
    catch { throw networkError(); }
    const data = await response.json().catch(() => ({})); if (!response.ok) throw new Error(data.error || `Document upload failed (${response.status})`); return data;
  },
  updateOpportunityDocumentClassification: (id: string, documentId: string, classification: string) => request<any>(`/api/recruiter/opportunities/${encodeURIComponent(id)}/documents/${encodeURIComponent(documentId)}/classification`, { method: 'PATCH', body: JSON.stringify({ classification }) }),
  async downloadOpportunityDocument(id: string, documentId: string, tnp = false): Promise<Blob> {
    const url = tnp ? `/api/tnp/opportunities/${encodeURIComponent(id)}/documents/${encodeURIComponent(documentId)}` : `/api/recruiter/opportunities/${encodeURIComponent(id)}/documents/${encodeURIComponent(documentId)}`;
    let response: Response; try { response = await fetch(`${API_BASE}${url}`, { credentials: 'include' }); } catch { throw networkError(); }
    if (!response.ok) { const data = await response.json().catch(() => ({})); throw new Error(data.error || `Document download failed (${response.status})`); } return response.blob();
  },
  tnpOpportunities: (status = 'all') => request<any[]>(`/api/tnp/opportunities?status=${encodeURIComponent(status)}`),
  tnpOpportunity: (id: string) => request<any>(`/api/tnp/opportunities/${encodeURIComponent(id)}`),
  reviewOpportunity: (id: string, action: string, reason = '') => request<any>(`/api/tnp/opportunities/${encodeURIComponent(id)}/action`, { method: 'POST', body: JSON.stringify({ action, reason }) }),
  addOpportunityInternalNote: (id: string, note: string) => request<any>(`/api/tnp/opportunities/${encodeURIComponent(id)}/notes`, { method: 'POST', body: JSON.stringify({ note }) }),
  publishOpportunity: (id: string, body: any) => request<any>(`/api/tnp/opportunities/${encodeURIComponent(id)}/publish`, { method: 'POST', body: JSON.stringify(body) }),
  publishedOpportunities: () => request<any[]>('/api/placement-opportunities'),
  createRecruiter: (body: any) => request<User>('/api/recruiters', { method: 'POST', body: JSON.stringify(body) }),
  updateRecruiter: (id: string, patch: any) => request<User>(`/api/recruiters/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  deleteRecruiter: (id: string) => request<any>(`/api/recruiters/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  shortlists: () => request<any[]>('/api/shortlists'),
  myShortlist: () => request<any[]>('/api/recruiter/shortlist'),
  setShortlist: (studentId: string, driveId: string, shortlisted: boolean) => request<any[]>('/api/recruiter/shortlist', { method: 'POST', body: JSON.stringify({ studentId, driveId, shortlisted }) }),
  clearImportBatches: () => request<any>('/api/import-batches', { method: 'DELETE' }),
  drives: () => request<any[]>('/api/drives'),
  driveEligibility: (id: string) => request<{ eligibilityCount: number; eligibilityTotal: number; eligibilityResults: Record<string, { eligible: boolean; reasons: string[] }> }>(`/api/drives/${encodeURIComponent(id)}/eligibility`),
  createDrive: (drive: any) => request<any>('/api/drives', { method: 'POST', body: JSON.stringify(drive) }),
  updateDrive: (id: string, patch: any) => request<any>(`/api/drives/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(patch) }),
  deleteDrive: (id: string) => request<any>(`/api/drives/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  applications: (query = '') => request<any[]>(`/api/applications${query}`),
  async downloadDriveApplicationsCsv(driveId:string):Promise<{blob:Blob;filename:string}>{
    let response:Response;try{response=await fetch(`${API_BASE}/api/drives/${encodeURIComponent(driveId)}/applications.csv`,{credentials:'include'});}catch{throw networkError();}
    if(!response.ok){const data=await response.json().catch(()=>({}));throw new Error(data.error||`CSV export failed (${response.status})`);}
    const filename=response.headers.get('Content-Disposition')?.match(/filename="?([^";]+)"?/i)?.[1]||'Company_Registration_Responses.csv';return{blob:await response.blob(),filename};
  },
  apply: (driveId: string,resumeId:string|undefined,registrationAnswers:Record<string,unknown>) => request<any>('/api/applications', { method: 'POST', body: JSON.stringify({ driveId,resumeId,registrationAnswers }) }),
  updateApplication: (id: string, patch: any) => request<any>(`/api/applications/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  notifications: (studentId?: string) => request<any[]>(`/api/notifications${studentId ? `?studentId=${encodeURIComponent(studentId)}` : ''}`),
  createNotification: (body: any) => request<any>('/api/notifications', { method: 'POST', body: JSON.stringify(body) }),
  markNotification: (id: string, read: boolean) => request<any>(`/api/notifications/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify({ read }) }),
  analytics: () => request<any>('/api/analytics/overview'),
  cleanSlate: () => request<{ success: boolean }>('/api/tnp/clean-slate', { method: 'POST' }),
  readiness: (studentId: string) => request<any>('/api/ai/readiness', { method: 'POST', body: JSON.stringify({ studentId }) }),
  coach: (studentId: string, question?: string) => request<any>('/api/ai/coach', { method: 'POST', body: JSON.stringify({ studentId, question }) }),
  buildPrompt: (studentId: string, question?: string) => request<any>('/api/ai/prompt', { method: 'POST', body: JSON.stringify({ studentId, question }) }),
  aiRuns: (studentId: string) => request<any[]>(`/api/ai/runs/${encodeURIComponent(studentId)}`)
};

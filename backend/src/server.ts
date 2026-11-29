import dotenv from 'dotenv';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { generateLocalGuidance } from './guidanceEngine';
import { normalizeSemesterGrades } from './profileValidation';
import { checkDriveEligibility } from './branch';
import { evaluatePublishedOpportunityEligibility, evaluateStudentDriveEligibility, summarizeDriveEligibility } from './driveEligibility';
import { validateDrive, validateApplicationSubmission } from './driveValidation';
import { visibleApplications } from './applicationAccess';
import { buildSubmittedApplicationsCsv } from './applicationExport';
import { extractResumeDocument, MAX_RESUME_BYTES, parseResumeText, resumeParseStatus } from './resumeParser';
import { generateResumeDescriptions } from './resumeGeneration';
import { closeDatabase, initializeDatabase, loadSnapshot, replaceSnapshot } from './database';
import { DOCUMENT_CLASSIFICATIONS, OPPORTUNITY_DOCUMENT_TYPES, OPPORTUNITY_TYPES, buildPublicProjection, canAccessOpportunityDocument, isCompletePdf, normalizeOpportunityUrl, opportunityUrlFieldErrors, resolveOpportunityTransition, updateDocumentClassification } from './opportunityPolicy';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
dotenv.config({ path: path.resolve(ROOT, '..', '.env') });
const RESUME_DIR = path.join(ROOT, 'data', 'resumes');
const OPPORTUNITY_DOCUMENT_DIR = path.join(ROOT, 'data', 'opportunity-documents');
const MAX_OPPORTUNITY_PDF_BYTES = Math.max(1024 * 1024, Math.min(Number(process.env.OPPORTUNITY_MAX_PDF_BYTES || 10 * 1024 * 1024), 25 * 1024 * 1024));
const ML_DIR = path.resolve(ROOT, '..', 'ml');

type Db = {
  tenants: any[];
  users: any[];
  students: any[];
  drives: any[];
  applications: any[];
  notifications: any[];
  notificationReads: any[];
  aiRuns: any[];
  importBatches: any[];
  sessions: any[];
  shortlists: any[];
  opportunities: any[];
  opportunityDocuments: any[];
  opportunityReviews: any[];
  opportunityNotes: any[];
  opportunityPublications: any[];
};

type AuthUser = { id: string; tenantId: string; role: string; name: string; email: string; studentId?: string; department?: string; organization?: string; driveIds?: string[] };

function studentResumes(student: any): any[] {
  if (Array.isArray(student.Resumes) && student.Resumes.length) return student.Resumes;
  if (!student.ResumeUploaded || !student.ResumeFileName || !student.ResumeStorageKey) return [];
  return [{
    resumeId: `legacy-${student.ResumeStorageKey}`,
    fileName: student.ResumeFileName,
    storageKey: student.ResumeStorageKey,
    uploadedAt: student.ResumeUploadedAt || '',
    parsingStatus: student.ResumeParsingStatus || 'NOT_PARSED',
    lastParsedAt: student.ResumeLastParsedAt,
    label: path.basename(student.ResumeFileName, path.extname(student.ResumeFileName)),
    targetRole: '',
    isDefault: true
  }];
}

const app = express();
const configuredOrigins = (process.env.FRONTEND_ORIGIN || 'http://localhost:3000').split(',').map(o => o.trim()).filter(Boolean);
// Any local dev origin (localhost / 127.0.0.1, any port) is accepted, plus the origins listed in FRONTEND_ORIGIN.
// Without this the browser reports "Failed to fetch" when the app is opened on 127.0.0.1 or on port 3001.
function isAllowedOrigin(o: string): boolean {
  if (configuredOrigins.includes(o)) return true;
  return /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(o);
}
app.use((req, res, next) => {
  const reqOrigin = String(req.headers.origin || '');
  if (reqOrigin && isAllowedOrigin(reqOrigin)) {
    res.setHeader('Access-Control-Allow-Origin', reqOrigin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-File-Name, X-Resume-Label, X-Target-Role, X-Document-Classification');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});
app.use(express.json({ limit: '5mb' }));

// Preserve the existing synchronous route handlers while acknowledging every MySQL write
// before the response is sent. Subsequent requests also wait for the previous transaction.
app.use('/api', async (_req, res, next) => {
  await pendingWrites;
  if (writeFailure) return res.status(503).json({ error: 'Database persistence is unavailable. Check the MySQL connection and restart the API.' });
  next();
});
app.use((req, res, next) => {
  const sendJson = res.json.bind(res);
  res.json = ((body: any) => {
    const writes = pendingWrites;
    void writes.then(() => {
      if (writeFailure) {
        res.status(503);
        sendJson({ error: 'Database persistence failed. Check MySQL and restart the API.' });
      } else sendJson(body);
    });
    return res;
  }) as express.Response['json'];
  next();
});

// ---------------- Recruiter access control ----------------
// Recruiters are limited to assigned placement features plus their own narrowly scoped profile.
// Every other endpoint is refused here, before its route handler can run.
const RECRUITER_ALLOWED = [
  /^GET \/api\/(health|auth\/me|students|students\/[^/]+|drives|applications|applications\/[^/]+\/resume|notifications|recruiter\/(shortlist|profile|opportunities|opportunities\/[^/]+|opportunities\/[^/]+\/documents\/[^/]+))$/,
  /^POST \/api\/auth\/(login|logout)$/,
  /^POST \/api\/recruiter\/shortlist$/,
  /^POST \/api\/recruiter\/opportunities(\/[^/]+(\/submit|\/documents)?)?$/,
  /^PATCH \/api\/recruiter\/profile$/,
  /^PUT \/api\/recruiter\/opportunities\/[^/]+$/,
  /^PATCH \/api\/recruiter\/opportunities\/[^/]+\/documents\/[^/]+\/classification$/,
  /^DELETE \/api\/recruiter\/opportunities\/[^/]+$/
];
app.use('/api', (req, res, next) => {
  const u = auth(req);
  if (!u || u.role !== 'recruiter') return next();
  const key = `${req.method} ${req.baseUrl}${req.path}`.replace(/\/$/, '');
  if (RECRUITER_ALLOWED.some(rx => rx.test(key))) return next();
  res.status(403).json({ error: 'Recruiter accounts have read-only access to the drives assigned by the T&P office.' });
});

function recruiterDriveIds(user: AuthUser): Set<string> { return new Set(user.driveIds || []); }
function recruiterDrives(db: Db, user: AuthUser): any[] {
  const ids = recruiterDriveIds(user);
  return db.drives.filter(d => d.tenantId === user.tenantId && ids.has(d.id) && d.published !== false);
}
/** A recruiter may see a student only if that student is eligible for at least one drive assigned to them. */
function recruiterCanSeeStudent(user: AuthUser, student: any): boolean {
  if (student.tenantId !== user.tenantId) return false;
  const db = readDb();
  return recruiterDrives(db, user).some(d => checkDriveEligibility(student, d).eligible);
}
/** Recruiters never receive contact details, mentor notes, grades or resume file keys. */
function recruiterStudentView(student: any) {
  const { Phone, Email, Mentor, Mentor_Email, Mentorship_Notes, Class_Teacher, Semester_Grades, Resumes, Bio, ResumeStorageKey, ResumeFileName, ...safe } = student;
  return safe;
}

// Failed-login throttle: 5 wrong passwords for the same e-mail + address locks sign-in for 10 minutes.
const loginAttempts = new Map<string, { count: number; lockedUntil: number }>();
const MAX_LOGIN_FAILURES = 5;
const LOGIN_LOCK_MS = 10 * 60 * 1000;

function emptyDb(): Db {
  return { tenants: [], users: [], students: [], drives: [], applications: [], notifications: [], notificationReads: [], aiRuns: [], importBatches: [], sessions: [], shortlists: [], opportunities: [], opportunityDocuments: [], opportunityReviews: [], opportunityNotes: [], opportunityPublications: [] };
}
let dbState: Db = emptyDb();
let dbInitialized = false;
let pendingWrites: Promise<void> = Promise.resolve();
let writeFailure: unknown;
function readDb(): Db {
  if (!dbInitialized) throw new Error('Database has not finished initializing.');
  return dbState;
}
function writeDb(db: Db) {
  dbState = db;
  const snapshot = structuredClone(db);
  pendingWrites = pendingWrites.then(() => replaceSnapshot(snapshot)).then(()=>{writeFailure=undefined;});
  pendingWrites = pendingWrites.catch(error => { writeFailure = error; console.error('MySQL transaction failed:', error); });
}
async function writeDbAndWait(db:Db):Promise<void>{writeDb(db);await pendingWrites;if(writeFailure)throw new Error('MySQL persistence failed. The requested change was not confirmed.');}
function id(prefix: string) { return `${prefix}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`; }
function slugify(value: string) {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || id('college');
}
function generateCollegeCode(db: Db) {
  let code = '';
  do {
    code = `ARYA-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  } while (db.tenants.some(t => String(t.collegeCode || '').toUpperCase() === code));
  return code;
}
function hashPassword(password: string) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}
function verifyPassword(password: string, stored: string) {
  const [salt, hash] = String(stored || '').split(':');
  if (!salt || !hash) return false;
  const actual = crypto.scryptSync(password, salt, 64).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(actual, 'hex'), Buffer.from(hash, 'hex'));
}
function safeUser(user: any) {
  const { passwordHash, ...rest } = user;
  return { ...rest, isAuthenticated: true };
}
function setSession(res: express.Response, db: Db, user: any) {
  const token = crypto.randomBytes(32).toString('hex');
  db.sessions = db.sessions.filter(x => x.expiresAt > Date.now());
  db.sessions.push({ token, userId: user.id, expiresAt: Date.now() + 7 * 24 * 60 * 60 * 1000 });
  writeDb(db);
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader('Set-Cookie', `arya_session=${token}; HttpOnly; Path=/; SameSite=Lax${secure}; Max-Age=${7 * 24 * 60 * 60}`);
}
function clearSession(res: express.Response) {
  res.setHeader('Set-Cookie', 'arya_session=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0');
}
function cookie(req: express.Request, name: string) {
  const raw = req.headers.cookie || '';
  const item = raw.split(';').map(x => x.trim()).find(x => x.startsWith(`${name}=`));
  return item ? decodeURIComponent(item.slice(name.length + 1)) : undefined;
}
function auth(req: express.Request): AuthUser | null {
  const db = readDb();
  const token = cookie(req, 'arya_session') || String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const session = db.sessions.find(s => s.token === token && s.expiresAt > Date.now());
  if (!session) return null;
  const user = db.users.find(u => u.id === session.userId);
  if (!user || user.active === false) return null; // disabled accounts lose access immediately
  return { id: user.id, tenantId: user.tenantId, role: user.role, name: user.name, email: user.email, studentId: user.studentId, department: user.department, organization: user.organization, driveIds: Array.isArray(user.driveIds) ? user.driveIds : [] };
}
function requireAuth(req: express.Request, res: express.Response): AuthUser | null {
  const user = auth(req);
  if (!user) { res.status(401).json({ error: 'Authentication required' }); return null; }
  return user;
}
function tenantRows(rows: any[], user: AuthUser) { return rows.filter(x => x.tenantId === user.tenantId); }
function recruiterOwnedOpportunity(db: Db, user: AuthUser, opportunityId: string) {
  return db.opportunities.find(x => x.id === opportunityId && x.tenantId === user.tenantId && x.recruiterId === user.id);
}
function safeOpportunityDocument(document: any) {
  const { storageKey: _storageKey, contentHash: _contentHash, ...metadata } = document;
  const inferredType = /job description|(?:^|[^a-z0-9])jd(?:$|[^a-z0-9])/i.test(String(metadata.fileName || '')) ? 'Job Description' : 'Supporting Document';
  return { ...metadata, documentType: metadata.documentType || inferredType };
}
function opportunityFolder(tenantId: string, opportunityId: string) {
  const tenantKey = crypto.createHash('sha256').update(tenantId).digest('hex');
  const opportunityKey = crypto.createHash('sha256').update(opportunityId).digest('hex');
  return path.join(OPPORTUNITY_DOCUMENT_DIR, tenantKey, opportunityKey);
}
function notifyUsers(db: Db, tenantId: string, recipientUserId: string | undefined, audienceRole: string, title: string, message: string, opportunityId: string) {
  db.notifications.unshift({ id: id('notif'), tenantId, recipientUserId, audienceRole, opportunityId, title, message, type: 'opportunity', timestamp: new Date().toISOString(), read: false });
}
function notifyInstitutionRole(db: Db, tenantId: string, role: string, title: string, message: string, opportunityId: string) {
  notifyUsers(db, tenantId, undefined, role, title, message, opportunityId);
}
function removeStudentDependentRecords(db: Db, tenantId: string, studentIds: Set<string>) {
  const belongs = (value: unknown) => studentIds.has(String(value || '').toUpperCase());
  db.applications = db.applications.filter(x => !(x.tenantId === tenantId && belongs(x.studentId)));
  db.aiRuns = db.aiRuns.filter(x => !(x.tenantId === tenantId && belongs(x.studentId)));
  db.shortlists = db.shortlists.filter(x => !(x.tenantId === tenantId && belongs(x.studentId)));
  const notificationIds = new Set(db.notifications.filter(x => x.tenantId === tenantId && x.studentId && belongs(x.studentId)).map(x => x.id));
  db.notifications = db.notifications.filter(x => !notificationIds.has(x.id));
  db.notificationReads = db.notificationReads.filter(x => !notificationIds.has(x.notificationId));
}
function canManage(user: AuthUser) { return user.role === 'tnp'; }
function canFacultyOrManage(user: AuthUser) { return ['faculty', 'tnp'].includes(user.role); }
function canSeeStudent(user: AuthUser, student: any) {
  if (student.tenantId !== user.tenantId) return false;
  if (user.role === 'tnp') return true;
  if (user.role === 'recruiter') return recruiterCanSeeStudent(user, student);
  if (user.role === 'faculty') {
    return (!!student.Mentor_Email && student.Mentor_Email.toLowerCase() === user.email.toLowerCase()) ||
      (!!student.Mentor && student.Mentor.trim().toLowerCase() === user.name.trim().toLowerCase());
  }
  return user.role === 'student' && user.studentId?.toUpperCase() === String(student.Student_ID).toUpperCase();
}

app.get('/api/health', (_req, res) => {
  const db = readDb();
  const metricsPath = path.join(ML_DIR, 'models', 'training_metrics.json');
  let modelVersion: string | null = null;
  try { modelVersion = JSON.parse(fs.readFileSync(metricsPath, 'utf8')).model_version || null; } catch { /* health remains available if optional model metadata is absent */ }
  res.json({ ok: true, service: 'ARYA AI TalentLink API', backend_entry: 'backend/src/server.ts', resume_parser: 'backend/src/resumeParser.ts', storage: 'MySQL', model: fs.existsSync(path.join(ML_DIR, 'models', 'arya_placement_model.joblib')), model_version: modelVersion });
});

// ---------------- Tenants / institution onboarding ----------------
app.get('/api/tenants', (_req, res) => {
  const db = readDb();
  res.json(db.tenants.filter(t => t.status === 'active').map(t => ({
    id: t.id,
    name: t.name,
    slug: t.slug,
    logoUrl: t.logoUrl,
    settings: t.settings,
    status: t.status
  })));
});

// Institution registration is immediate. It creates the active college and its T&P account.
app.post('/api/institutions/register', (req, res) => {
  const body = req.body || {};
  const collegeName = String(body.collegeName || '').trim();
  const name = String(body.name || '').trim();
  const email = String(body.email || '').trim().toLowerCase();
  const password = String(body.password || '');
  const department = String(body.department || 'Training & Placement').trim();
  const designation = String(body.designation || 'Training & Placement Officer').trim();

  if (!collegeName || !name || !email || password.length < 8) {
    return res.status(400).json({ error: 'College name, T&P name, email and password (minimum 8 characters) are required.' });
  }

  const db = readDb();
  if (db.tenants.some(t => String(t.name).trim().toLowerCase() === collegeName.toLowerCase())) {
    return res.status(409).json({ error: 'This institution is already registered. Use its existing College Code.' });
  }
  if (db.users.some(u => String(u.email).toLowerCase() === email)) {
    return res.status(409).json({ error: 'This email is already registered. Please use another email address.' });
  }

  const slugBase = slugify(collegeName);
  let slug = slugBase;
  let n = 2;
  while (db.tenants.some(t => t.slug === slug)) slug = `${slugBase}-${n++}`;

  const tenant = {
    id: id('tenant'),
    name: collegeName,
    collegeCode: generateCollegeCode(db),
    slug,
    status: 'active',
    settings: {},
    createdAt: new Date().toISOString()
  };

  const user = {
    id: id('usr'),
    tenantId: tenant.id,
    name,
    email,
    role: 'tnp',
    passwordHash: hashPassword(password),
    department,
    designation,
    organization: collegeName,
    createdAt: new Date().toISOString()
  };

  db.tenants.push(tenant);
  db.users.push(user);
  writeDb(db);

  res.status(201).json({
    success: true,
    status: 'active',
    collegeCode: tenant.collegeCode,
    tenant,
    user: safeUser(user),
    message: 'Institution registered successfully. The T&P account can sign in immediately with email and password.'
  });
});

// ---------------- Authentication ----------------
app.get('/api/auth/me', (req, res) => {
  const user = auth(req);
  if (!user) return res.status(401).json({ error: 'Not authenticated' });
  const db = readDb();
  const stored = db.users.find(u => u.id === user.id);
  const tenant = db.tenants.find(t => t.id === user.tenantId);
  res.json({ user: safeUser(stored), tenant });
});
app.post('/api/auth/register', (req, res) => {
  const body = req.body || {};
  const email = String(body.email || '').trim().toLowerCase();
  const role = String(body.role || 'student');
  const name = String(body.name || '').trim();
  const collegeName = String(body.collegeName || '').trim();
  const collegeCode = String(body.collegeCode || '').trim().toUpperCase();

  if (!['student', 'faculty'].includes(role)) {
    return res.status(403).json({ error: 'Only Student and Faculty accounts can self-register.' });
  }
  if (!email || !name || !body.password) return res.status(400).json({ error: 'Name, email and password are required.' });
  if (String(body.password).length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters.' });
  if (!collegeName || !collegeCode) return res.status(400).json({ error: 'College Name and College Code are required for Student and Faculty registration.' });

  const db = readDb();
  const tenant = db.tenants.find(t =>
    t.status === 'active' &&
    String(t.name).trim().toLowerCase() === collegeName.toLowerCase() &&
    String(t.collegeCode || '').trim().toUpperCase() === collegeCode
  );

  if (!tenant) return res.status(400).json({ error: 'College Name and College Code do not match a registered institution.' });
  if (db.users.some(u => String(u.email).toLowerCase() === email)) {
    return res.status(409).json({ error: 'An account with this email already exists. Please sign in instead.' });
  }

  const studentId = role === 'student'
    ? String(body.studentId || `STU-${Date.now().toString().slice(-6)}`).trim().toUpperCase()
    : undefined;

  if (role === 'student' && db.students.some(s => s.tenantId === tenant.id && String(s.Student_ID).toUpperCase() === studentId)) {
    return res.status(409).json({ error: 'Student ID already exists in this college.' });
  }

  const user = {
    id: id('usr'),
    tenantId: tenant.id,
    name,
    email,
    role,
    passwordHash: hashPassword(String(body.password)),
    studentId,
    department: String(body.department || 'Computer Science and Engineering').trim(),
    designation: body.designation || undefined,
    organization: tenant.name,
    createdAt: new Date().toISOString()
  };

  db.users.push(user);

  if (role === 'student') {
    db.students.push({
      tenantId: tenant.id,
      Student_ID: studentId,
      Full_Name: name,
      Email: email,
      Phone: '',
      College: tenant.name,
      Department: user.department,
      Branch: user.department,
      Year: 4,
      Section: 'A',
      Graduation_Year: 2026,
      CGPA: Number(body.initialCgpa || 0),
      Attendance_Percentage: Number(body.initialAttendance || 0),
      Backlogs: Number(body.initialBacklogs || 0),
      Semester_Grades: [],
      Technical_Skills: [],
      Certifications: [],
      Internships: [],
      Projects: [],
      Coding_Activity: {
        platform: 'LeetCode',
        problemsSolved: Number(body.initialLeetcode || 0),
        contestRating: 0,
        leetcodeSolved: Number(body.initialLeetcode || 0),
        codechefSolved: Number(body.initialCodechef || 0),
        leetcodeRating: 0,
        codechefRating: 0
      },
      Aptitude_Score: Number(body.initialAptitude || 0),
      Communication_Score: Number(body.initialCommunication || 0),
      Class_Teacher: '',
      Mentor: '',
      Location: '',
      Target_Role: body.initialTargetRole || '',
      Bio: '',
      Mentorship_Notes: [],
      isProfileCompleted: false,
      ResumeUploaded: false,
      UpdatedAt: new Date().toISOString()
    });
  }

  writeDb(db);
  setSession(res, db, user);
  res.status(201).json({ user: safeUser(user), tenant });
});

// Recruiter registration uses the same users table, password hashing and sessions as other roles.
// College Code resolves an existing active institution; this route never creates a tenant.
app.post('/api/recruiter/register', (req, res) => {
  const body = req.body || {};
  const email = String(body.email || '').trim().toLowerCase();
  const name = String(body.name || '').trim();
  const password = String(body.password || '');
  const phone = String(body.phone || '').trim();
  const organization = String(body.organization || '').trim();
  const designation = String(body.designation || '').trim();
  const industry = String(body.industry || '').trim();
  const collegeCode = String(body.collegeCode || '').trim().toUpperCase();
  const companyWebsite = String(body.companyWebsite || '').trim();
  if (!name || !email || !password || !phone || !organization || !designation || !industry || !collegeCode) {
    return res.status(400).json({ error: 'Complete all required recruiter registration fields.' });
  }
  if (name.length > 160 || email.length > 320 || phone.length > 40 || organization.length > 180 || designation.length > 120 || industry.length > 120 || collegeCode.length > 32 || companyWebsite.length > 255) {
    return res.status(400).json({ error: 'One or more fields exceed the allowed length.' });
  }
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return res.status(400).json({ error: 'Enter a valid email address.' });
  if (password.length < 8 || password.length > 128) return res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
  if (!/^[+()\d.\-\s]{7,24}$/.test(phone)) return res.status(400).json({ error: 'Enter a valid phone number.' });
  if (companyWebsite) {
    try { const website = new URL(companyWebsite); if (!['http:', 'https:'].includes(website.protocol)) throw new Error(); }
    catch { return res.status(400).json({ error: 'Enter a valid company website URL.' }); }
  }
  const db = readDb();
  const tenant = db.tenants.find(t => t.status === 'active' && String(t.collegeCode || '').trim().toUpperCase() === collegeCode);
  if (!tenant) return res.status(400).json({ error: 'College Code does not match an active registered institution.' });
  if (db.users.some(u => String(u.email).trim().toLowerCase() === email)) return res.status(409).json({ error: 'An account with this email already exists.' });
  const recruiter = {
    id: id('usr'), tenantId: tenant.id, name, email, role: 'recruiter', passwordHash: hashPassword(password),
    phone, organization, designation, industry, companyWebsite: companyWebsite || undefined,
    driveIds: [], active: true, registrationSource: 'self-service', createdAt: new Date().toISOString()
  };
  db.users.push(recruiter);
  writeDb(db);
  res.status(201).json({ user: { ...safeUser(recruiter), isAuthenticated: false }, tenant: { id: tenant.id, name: tenant.name, collegeCode: tenant.collegeCode } });
});

// Sign-in deliberately accepts ONLY email + password. The tenant is resolved from the account.
app.post('/api/auth/login', (req, res) => {
  const db = readDb();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  if (!email || !password) return res.status(400).json({ error: 'Email and password are required.' });

  const throttleKey = `${email}|${req.ip}`;
  const state = loginAttempts.get(throttleKey);
  if (state && state.lockedUntil > Date.now()) {
    const minutes = Math.ceil((state.lockedUntil - Date.now()) / 60000);
    return res.status(429).json({ error: `Too many failed sign-in attempts. Try again in ${minutes} minute(s).` });
  }

  const candidates = db.users.filter(u => String(u.email).toLowerCase() === email && u.role !== 'admin');
  const user = candidates.find(u => verifyPassword(password, u.passwordHash));
  if (!user) {
    const lockExpired = !!state && state.lockedUntil > 0 && state.lockedUntil <= Date.now();
    const next = { count: (lockExpired ? 0 : state?.count || 0) + 1, lockedUntil: 0 };
    if (next.count >= MAX_LOGIN_FAILURES) { next.lockedUntil = Date.now() + LOGIN_LOCK_MS; next.count = 0; }
    loginAttempts.set(throttleKey, next);
    return res.status(401).json({ error: 'Invalid email or password.' });
  }
  loginAttempts.delete(throttleKey);

  // The optional requested role is only a constraint; the stored account role remains authoritative.
  if (req.body?.expectedRole && req.body.expectedRole !== user.role) {
    return res.status(403).json({ error: 'This account does not have the requested portal role.' });
  }

  if (user.active === false) {
    return res.status(403).json({ error: 'This account has been disabled. Please contact your institution\'s Training & Placement office.' });
  }
  const tenant = db.tenants.find(t => t.id === user.tenantId && t.status === 'active');
  if (!tenant) return res.status(403).json({ error: 'This institution is not active.' });

  setSession(res, db, user);
  res.json({ user: safeUser(user), tenant });
});

app.post('/api/auth/logout', (req, res) => {
  const token = cookie(req, 'arya_session');
  if (token) { const db = readDb(); const before = db.sessions.length; db.sessions = db.sessions.filter(s => s.token !== token); if (db.sessions.length !== before) writeDb(db); }
  clearSession(res); res.json({ success: true });
});

// ---------------- Users ----------------
app.get('/api/users', (req, res) => { const user=requireAuth(req,res); if(!user)return; if(!canManage(user))return res.status(403).json({error:'T&P only'}); const db=readDb(); let rows=tenantRows(db.users,user).map(safeUser); if(req.query.role) rows=rows.filter(u=>u.role===req.query.role); res.json(rows); });

// ---------------- Recruiter accounts (issued and controlled by the T&P office) ----------------
// Recruiters cannot self-register: only an authenticated T&P officer can create, restrict or revoke them.
function validDriveIds(db: Db, user: AuthUser, ids: unknown): string[] {
  const wanted = Array.isArray(ids) ? ids.map(String) : [];
  const owned = new Set(db.drives.filter(d => d.tenantId === user.tenantId).map(d => d.id));
  return Array.from(new Set(wanted.filter(i => owned.has(i))));
}
app.get('/api/recruiters', (req, res) => {
  const user = requireAuth(req, res); if (!user) return;
  if (!canManage(user)) return res.status(403).json({ error: 'T&P only' });
  const db = readDb();
  const rows = tenantRows(db.users, user).filter(u => u.role === 'recruiter').map(u => ({
    id: u.id, tenantId: u.tenantId, role: u.role, name: u.name, email: u.email,
    phone: u.phone || '', organization: u.organization || '', designation: u.designation || '',
    industry: u.industry || '', companyWebsite: u.companyWebsite || '', createdAt: u.createdAt,
    registrationSource: u.registrationSource || 'T&P issued',
    active: u.active !== false,
    driveIds: Array.isArray(u.driveIds) ? u.driveIds : [],
    shortlistCount: db.shortlists.filter(x => x.recruiterId === u.id).length
  }));
  res.json(rows);
});
app.get('/api/recruiter/profile', (req, res) => {
  const user = requireAuth(req, res); if (!user) return;
  if (user.role !== 'recruiter') return res.status(403).json({ error: 'Recruiter accounts only.' });
  const profile = readDb().users.find(u => u.id === user.id && u.tenantId === user.tenantId && u.role === 'recruiter');
  if (!profile) return res.status(404).json({ error: 'Recruiter profile not found.' });
  res.json({ id: profile.id, role: profile.role, name: profile.name, email: profile.email, phone: profile.phone || '', organization: profile.organization || '', designation: profile.designation || '', industry: profile.industry || '', companyWebsite: profile.companyWebsite || '' });
});
app.patch('/api/recruiter/profile', (req, res) => {
  const user = requireAuth(req, res); if (!user) return;
  if (user.role !== 'recruiter') return res.status(403).json({ error: 'Recruiter accounts only.' });
  const db = readDb();
  const profile = db.users.find(u => u.id === user.id && u.tenantId === user.tenantId && u.role === 'recruiter');
  if (!profile) return res.status(404).json({ error: 'Recruiter profile not found.' });
  const body = req.body || {};
  const fields: Array<[keyof typeof profile, number]> = [['name', 160], ['phone', 40], ['organization', 180], ['designation', 120], ['industry', 120], ['companyWebsite', 255]];
  for (const [field, max] of fields) {
    if (body[field] === undefined) continue;
    if (typeof body[field] !== 'string' || String(body[field]).trim().length > max) return res.status(400).json({ error: `Invalid ${String(field)} value.` });
    (profile as any)[field] = String(body[field]).trim();
  }
  for (const field of ['name', 'phone', 'organization', 'designation', 'industry'] as const) {
    if (body[field] !== undefined && !String((profile as any)[field] || '').trim()) return res.status(400).json({ error: `${field} is required.` });
  }
  if (profile.phone && !/^[+()\d.\-\s]{7,24}$/.test(profile.phone)) return res.status(400).json({ error: 'Enter a valid phone number.' });
  if (profile.companyWebsite) {
    try { const website = new URL(profile.companyWebsite); if (!['http:', 'https:'].includes(website.protocol)) throw new Error(); }
    catch { return res.status(400).json({ error: 'Enter a valid company website URL.' }); }
  }
  profile.profileUpdatedAt = new Date().toISOString();
  writeDb(db);
  res.json({ id: profile.id, role: profile.role, name: profile.name, email: profile.email, phone: profile.phone, organization: profile.organization, designation: profile.designation, industry: profile.industry, companyWebsite: profile.companyWebsite || '' });
});

function stringList(value: unknown): string[] {
  const items = Array.isArray(value) ? value : typeof value === 'string' ? value.split(/[,\n]/) : [];
  return Array.from(new Set(items.map(x => String(x || '').trim()).filter(Boolean))).slice(0, 100);
}
function normalizedOpportunity(body: any, user: AuthUser, existing?: any) {
  const text = (key: string, max = 5000) => String(body[key] ?? existing?.[key] ?? '').trim().slice(0, max);
  const number = (key: string, fallback: number | null = null) => {
    const value = body[key] === undefined ? existing?.[key] : body[key];
    if (value === '' || value === null || value === undefined) return fallback;
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  };
  const roundsRaw = Array.isArray(body.selectionRounds) ? body.selectionRounds : existing?.selectionRounds || [];
  const selectionRounds = roundsRaw.slice(0, 20).map((round: any, index: number) => ({
    id: String(round?.id || `round-${index + 1}`), name: String(round?.name || '').trim().slice(0, 120),
    description: String(round?.description || '').trim().slice(0, 1500), mode: String(round?.mode || '').trim().slice(0, 80),
    expectedDate: String(round?.expectedDate || '').trim().slice(0, 32), duration: String(round?.duration || '').trim().slice(0, 80),
    officialLink: normalizeOpportunityUrl(String(round?.officialLink || '').slice(0, 500))
  }));
  const opportunity = {
    ...(existing || {}), tenantId: user.tenantId, recruiterId: user.id, recruiterName: user.name,
    companyName: text('companyName', 180) || String(user.organization || ''), title: text('title', 180),
    opportunityType: OPPORTUNITY_TYPES.includes(body.opportunityType) ? body.opportunityType : existing?.opportunityType || 'Full-time Job',
    jobRole: text('jobRole', 180), department: text('department', 180), jobDescription: text('jobDescription', 12000),
    requiredSkills: stringList(body.requiredSkills ?? existing?.requiredSkills), openings: number('openings', 0), employmentType: text('employmentType', 100),
    workLocation: text('workLocation', 180), workMode: ['On-site','Hybrid','Remote'].includes(body.workMode) ? body.workMode : existing?.workMode || 'On-site',
    companyWebsite: normalizeOpportunityUrl(text('companyWebsite', 255)), salaryMin: number('salaryMin'), salaryMax: number('salaryMax'), salaryUnit: text('salaryUnit', 24) || 'LPA', currency: text('currency', 8) || 'INR',
    ppoAvailable: body.ppoAvailable === undefined ? Boolean(existing?.ppoAvailable) : Boolean(body.ppoAvailable), ppoConditions: text('ppoConditions', 2000), benefits: text('benefits', 3000),
    eligibleDepartments: stringList(body.eligibleDepartments ?? existing?.eligibleDepartments), graduationYears: stringList(body.graduationYears ?? existing?.graduationYears).map(Number).filter(Number.isInteger),
    minCGPA: number('minCGPA', 0), maxActiveBacklogs: number('maxActiveBacklogs', 0), minAttendance: number('minAttendance'), otherConditions: text('otherConditions', 3000),
    selectionRounds, registrationStart: text('registrationStart', 32), registrationDeadline: text('registrationDeadline', 32), prePlacementTalkDate: text('prePlacementTalkDate', 32),
    onlineTestDate: text('onlineTestDate', 32), interviewDates: stringList(body.interviewDates ?? existing?.interviewDates), driveDate: text('driveDate', 32), reportingTime: text('reportingTime', 80),
    venue: (()=>{const value=text('venue',500);return /^(?:[a-z][a-z\d+.-]*:\/\/|www\.|[\w-]+\.[a-z]{2,})/i.test(value)?normalizeOpportunityUrl(value):value;})(), contactPerson: text('contactPerson', 160), contactEmail: text('contactEmail', 320), bondDetails: text('bondDetails', 3000),
    probationPeriod: text('probationPeriod', 180), joiningDate: text('joiningDate', 32), additionalInstructions: text('additionalInstructions', 5000),
    officialTestLink: normalizeOpportunityUrl(text('officialTestLink', 500)), applicationLink: normalizeOpportunityUrl(text('applicationLink', 500)),
    createdAt: existing?.createdAt || new Date().toISOString(), updatedAt: new Date().toISOString()
  };
  return opportunity;
}
function validateOpportunity(opportunity: any, submitted: boolean): { error: string; field?: string } | null {
  if (submitted) {
    const required: Array<[string, unknown, string]> = [['title',opportunity.title,'Add an opportunity title.'],['companyName',opportunity.companyName,'Add the company name.'],['jobRole',opportunity.jobRole,'Add the job role.'],['jobDescription',opportunity.jobDescription,'Add the job description.'],['eligibleDepartments',opportunity.eligibleDepartments?.length,'Add at least one eligible department.'],['graduationYears',opportunity.graduationYears?.length,'Add at least one graduation year.']];
    const missing = required.find(([,value])=>!value);
    if (missing) return { field: missing[0], error: missing[2] };
  }
  if (!OPPORTUNITY_TYPES.includes(opportunity.opportunityType)) return { field:'opportunityType', error:'Choose a valid opportunity type.' };
  if (opportunity.openings < 0 || opportunity.openings > 100000 || (opportunity.salaryMin !== null && opportunity.salaryMin < 0) || (opportunity.salaryMax !== null && opportunity.salaryMax < 0)) return { error:'Openings and compensation values must be non-negative.' };
  if (opportunity.salaryMin !== null && opportunity.salaryMax !== null && opportunity.salaryMax < opportunity.salaryMin) return { field:'salaryMax', error:'Maximum compensation must be greater than or equal to minimum compensation.' };
  if (opportunity.minCGPA < 0 || opportunity.minCGPA > 10 || opportunity.maxActiveBacklogs < 0 || opportunity.minAttendance !== null && (opportunity.minAttendance < 0 || opportunity.minAttendance > 100)) return { error:'Eligibility values are outside the accepted range.' };
  if (opportunity.contactEmail && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(opportunity.contactEmail)) return { field:'contactEmail', error:'Enter a valid opportunity contact email.' };
  const urlErrors=opportunityUrlFieldErrors(opportunity);const firstUrlError=Object.entries(urlErrors)[0];if(firstUrlError)return {field:firstUrlError[0],error:firstUrlError[1]};
  return null;
}
function recordOpportunityReview(db: Db, opportunity: any, officer: AuthUser, nextStatus: string, comment = '') {
  const previousStatus = opportunity.status;
  opportunity.status = nextStatus;
  opportunity.updatedAt = new Date().toISOString();
  db.opportunityReviews.push({ id: id('oprev'), opportunityId: opportunity.id, tenantId: officer.tenantId, officerId: officer.id, officerName: officer.name, actorRole: officer.role, previousStatus, newStatus: nextStatus, comment, createdAt: new Date().toISOString() });
}

app.get('/api/recruiter/opportunities', (req,res) => { const user=requireAuth(req,res);if(!user)return;if(user.role!=='recruiter')return res.status(403).json({error:'Recruiters only.'});const db=readDb();res.json(db.opportunities.filter(o=>o.tenantId===user.tenantId&&o.recruiterId===user.id).map(o=>({...o,documents:db.opportunityDocuments.filter(d=>d.opportunityId===o.id&&d.tenantId===user.tenantId&&d.recruiterId===user.id).map(safeOpportunityDocument),reviews:db.opportunityReviews.filter(r=>r.opportunityId===o.id&&r.tenantId===user.tenantId)}))); });
app.get('/api/recruiter/opportunities/:id', (req,res) => { const user=requireAuth(req,res);if(!user)return;if(user.role!=='recruiter')return res.status(403).json({error:'Recruiters only.'});const db=readDb();const o=recruiterOwnedOpportunity(db,user,req.params.id);if(!o)return res.status(404).json({error:'Opportunity not found.'});res.json({...o,documents:db.opportunityDocuments.filter(d=>d.opportunityId===o.id&&canAccessOpportunityDocument(user,o,d)).map(safeOpportunityDocument),reviews:db.opportunityReviews.filter(r=>r.opportunityId===o.id&&r.tenantId===user.tenantId)}); });
app.post('/api/recruiter/opportunities', (req,res) => { const user=requireAuth(req,res);if(!user)return;if(user.role!=='recruiter')return res.status(403).json({error:'Recruiters only.'});const db=readDb();const opportunity={...normalizedOpportunity(req.body||{},user),id:id('opp'),status:'Draft',submittedAt:null};const validation=validateOpportunity(opportunity,false);if(validation)return res.status(422).json(validation);db.opportunities.unshift(opportunity);writeDb(db);res.status(201).json(opportunity); });
app.put('/api/recruiter/opportunities/:id', (req,res) => { const user=requireAuth(req,res);if(!user)return;if(user.role!=='recruiter')return res.status(403).json({error:'Recruiters only.'});const db=readDb();const o=recruiterOwnedOpportunity(db,user,req.params.id);if(!o)return res.status(404).json({error:'Opportunity not found.'});if(!['Draft','Changes Requested'].includes(o.status))return res.status(409).json({error:'Only drafts and opportunities requesting changes can be edited.'});const updated=normalizedOpportunity(req.body||{},user,o);const validation=validateOpportunity(updated,false);if(validation)return res.status(422).json(validation);Object.assign(o,updated);writeDb(db);res.json(o); });
app.post('/api/recruiter/opportunities/:id/submit', (req,res) => { const user=requireAuth(req,res);if(!user)return;if(user.role!=='recruiter')return res.status(403).json({error:'Recruiters only.'});const db=readDb();const o=recruiterOwnedOpportunity(db,user,req.params.id);if(!o)return res.status(404).json({error:'Opportunity not found.'});if(!['Draft','Changes Requested'].includes(o.status))return res.status(409).json({error:'This opportunity cannot be submitted in its current status.'});const validation=validateOpportunity(o,true);if(validation)return res.status(422).json(validation);const next=o.status==='Changes Requested'?'Resubmitted':'Submitted';o.submittedAt=new Date().toISOString();recordOpportunityReview(db,o,{...user,role:'recruiter'},next);notifyInstitutionRole(db,user.tenantId,'tnp','New recruiter opportunity submitted','A recruiter submitted a placement opportunity for review.',o.id);writeDb(db);res.json(o); });
app.delete('/api/recruiter/opportunities/:id', (req,res) => { const user=requireAuth(req,res);if(!user)return;if(user.role!=='recruiter')return res.status(403).json({error:'Recruiters only.'});const db=readDb();const o=recruiterOwnedOpportunity(db,user,req.params.id);if(!o)return res.status(404).json({error:'Opportunity not found.'});if(o.status!=='Draft')return res.status(409).json({error:'Only an unpublished draft can be deleted.'});const docs=db.opportunityDocuments.filter(d=>d.opportunityId===o.id);db.opportunityDocuments=db.opportunityDocuments.filter(d=>d.opportunityId!==o.id);db.opportunities=db.opportunities.filter(x=>x.id!==o.id);writeDb(db);void pendingWrites.then(()=>{for(const d of docs){const file=path.join(opportunityFolder(d.tenantId,d.opportunityId),d.storageKey);if(!writeFailure&&fs.existsSync(file))fs.unlinkSync(file);}});res.json({success:true}); });
app.post('/api/recruiter/opportunities/:id/documents', express.raw({type:'application/pdf',limit:MAX_OPPORTUNITY_PDF_BYTES}), (req,res) => {
  const user=requireAuth(req,res);if(!user)return;if(user.role!=='recruiter')return res.status(403).json({error:'Recruiters only.'});
  const db=readDb();const o=recruiterOwnedOpportunity(db,user,req.params.id);if(!o)return res.status(404).json({error:'Opportunity not found.'});
  if(['Published','Closed','Rejected'].includes(o.status))return res.status(409).json({error:'Documents cannot be added in this status.'});
  if(db.opportunityDocuments.filter(d=>d.tenantId===user.tenantId&&d.opportunityId===o.id).length>=50)return res.status(409).json({error:'This opportunity has reached the 50-document limit.'});
  const buffer=Buffer.isBuffer(req.body)?req.body:Buffer.alloc(0);if(!buffer.length)return res.status(400).json({error:'Upload a PDF document.'});
  let suppliedName=String(req.headers['x-file-name']||'document.pdf');try{suppliedName=decodeURIComponent(suppliedName);}catch{return res.status(400).json({error:'Invalid document filename.'});}
  const original=suppliedName.replace(/[\r\n\0]/g,' ').split(/[\\/]/).pop()?.slice(0,255)||'document.pdf';
  if(path.extname(original).toLowerCase()!=='.pdf'||String(req.headers['content-type']||'').split(';')[0].trim().toLowerCase()!=='application/pdf'||!isCompletePdf(buffer))return res.status(415).json({error:'Only complete, valid PDF files are accepted.'});
  const requestedClassification=String(req.headers['x-document-classification']||DOCUMENT_CLASSIFICATIONS[0]);
  const classification=DOCUMENT_CLASSIFICATIONS.find(value=>value===requestedClassification);
  if(!classification)return res.status(400).json({error:'Choose one of the supported document confidentiality classifications.'});
  const requestedType=String(req.headers['x-document-type']||'Supporting Document');
  const documentType=OPPORTUNITY_DOCUMENT_TYPES.find(value=>value===requestedType);
  if(!documentType)return res.status(400).json({error:'Choose a supported document type.'});
  const contentHash=crypto.createHash('sha256').update(buffer).digest('hex');
  const duplicate=db.opportunityDocuments.find((item:any)=>{
    if(item.opportunityId!==o.id||item.tenantId!==user.tenantId||item.recruiterId!==user.id)return false;
    if(item.contentHash)return item.contentHash===contentHash;
    const existingPath=path.join(opportunityFolder(user.tenantId,o.id),String(item.storageKey||''));
    try{return Boolean(item.storageKey&&fs.existsSync(existingPath)&&crypto.createHash('sha256').update(fs.readFileSync(existingPath)).digest('hex')===contentHash);}catch{return false;}
  });
  if(duplicate)return res.json(safeOpportunityDocument(duplicate));
  const folder=opportunityFolder(user.tenantId,o.id);fs.mkdirSync(folder,{recursive:true});const storageKey=`${crypto.randomBytes(20).toString('hex')}.pdf`;const file=path.join(folder,storageKey);
  try{fs.writeFileSync(file,buffer,{flag:'wx'});}catch{return res.status(500).json({error:'Could not store the PDF document.'});}
  const document={id:id('opdoc'),opportunityId:o.id,tenantId:user.tenantId,recruiterId:user.id,fileName:original,mimeType:'application/pdf',fileSize:buffer.length,classification,documentType,contentHash,storageKey,uploadedAt:new Date().toISOString()};
  db.opportunityDocuments.push(document);notifyInstitutionRole(db,user.tenantId,'tnp','Recruiter uploaded opportunity documents','A recruiter uploaded a supporting document for T&P review.',o.id);writeDb(db);const persisted=pendingWrites;void persisted.then(()=>{if(writeFailure&&fs.existsSync(file))fs.unlinkSync(file);});res.status(201).json(safeOpportunityDocument(document));
});
app.patch('/api/recruiter/opportunities/:id/documents/:documentId/classification', (req,res) => {
  const user=requireAuth(req,res);if(!user)return;if(user.role!=='recruiter')return res.status(403).json({error:'Recruiters only.'});
  const db=readDb();const opportunity=recruiterOwnedOpportunity(db,user,req.params.id);if(!opportunity)return res.status(404).json({error:'Opportunity not found.'});
  if(!['Draft','Changes Requested'].includes(opportunity.status))return res.status(409).json({error:'Document classification can only be changed while editing a draft or requested changes.'});
  const document=db.opportunityDocuments.find(item=>item.id===req.params.documentId&&item.opportunityId===opportunity.id&&canAccessOpportunityDocument(user,opportunity,item));
  if(!document)return res.status(404).json({error:'Document not found.'});
  const updated=updateDocumentClassification(document,String(req.body?.classification||''));if(!updated)return res.status(400).json({error:'Choose one of the supported document confidentiality classifications.'});
  Object.assign(document,updated);writeDb(db);res.json(safeOpportunityDocument(document));
});
app.get('/api/recruiter/opportunities/:id/documents/:documentId', (req,res) => { const user=requireAuth(req,res);if(!user)return;if(user.role!=='recruiter')return res.status(403).json({error:'Recruiters only.'});const db=readDb();const o=recruiterOwnedOpportunity(db,user,req.params.id);const doc=db.opportunityDocuments.find(d=>d.id===req.params.documentId&&d.opportunityId===req.params.id&&canAccessOpportunityDocument(user,o||{id:'',tenantId:'',recruiterId:''},d));if(!o||!doc)return res.status(404).json({error:'Document not found.'});const file=path.join(opportunityFolder(user.tenantId,o.id),doc.storageKey);if(!fs.existsSync(file))return res.status(404).json({error:'Document is no longer available.'});res.type('application/pdf');res.setHeader('Content-Disposition',`attachment; filename*=UTF-8''${encodeURIComponent(doc.fileName)}`);res.sendFile(file); });

app.get('/api/tnp/opportunities', (req,res) => { const user=requireAuth(req,res);if(!user)return;if(!canManage(user))return res.status(403).json({error:'T&P only.'});const db=readDb();const status=String(req.query.status||'');let rows=tenantRows(db.opportunities,user);if(status&&status!=='all')rows=rows.filter(o=>o.status===status);res.json(rows.map(o=>({...o,recruiter:db.users.find(x=>x.id===o.recruiterId&&x.tenantId===user.tenantId)?((({passwordHash:_p,...u})=>({id:u.id,name:u.name,email:u.email,phone:u.phone||'',organization:u.organization||'',designation:u.designation||'',industry:u.industry||'',companyWebsite:u.companyWebsite||''}))(db.users.find(x=>x.id===o.recruiterId&&x.tenantId===user.tenantId))):null,documents:db.opportunityDocuments.filter(d=>d.opportunityId===o.id).map(safeOpportunityDocument)}))); });
app.get('/api/tnp/opportunities/:id', (req,res) => { const user=requireAuth(req,res);if(!user)return;if(!canManage(user))return res.status(403).json({error:'T&P only.'});const db=readDb();const o=db.opportunities.find(x=>x.id===req.params.id&&x.tenantId===user.tenantId);if(!o)return res.status(404).json({error:'Opportunity not found.'});const recruiter=db.users.find(x=>x.id===o.recruiterId&&x.tenantId===user.tenantId);res.json({...o,recruiter:recruiter?{id:recruiter.id,name:recruiter.name,email:recruiter.email,phone:recruiter.phone,organization:recruiter.organization,designation:recruiter.designation,industry:recruiter.industry,companyWebsite:recruiter.companyWebsite}:null,documents:db.opportunityDocuments.filter(d=>d.opportunityId===o.id&&d.tenantId===user.tenantId).map(safeOpportunityDocument),reviews:db.opportunityReviews.filter(r=>r.opportunityId===o.id&&r.tenantId===user.tenantId),internalNotes:db.opportunityNotes.filter(n=>n.opportunityId===o.id&&n.tenantId===user.tenantId),publications:db.opportunityPublications.filter(p=>p.opportunityId===o.id&&p.tenantId===user.tenantId)}); });
app.get('/api/tnp/opportunities/:id/documents/:documentId', (req,res) => { const user=requireAuth(req,res);if(!user)return;if(!canManage(user))return res.status(403).json({error:'T&P only.'});const db=readDb();const opportunity=db.opportunities.find(o=>o.id===req.params.id&&o.tenantId===user.tenantId);const doc=db.opportunityDocuments.find(d=>d.id===req.params.documentId&&d.opportunityId===req.params.id&&opportunity&&canAccessOpportunityDocument(user,opportunity,d));if(!doc)return res.status(404).json({error:'Document not found.'});const file=path.join(opportunityFolder(user.tenantId,doc.opportunityId),doc.storageKey);if(!fs.existsSync(file))return res.status(404).json({error:'Document is no longer available.'});res.type('application/pdf');res.setHeader('Content-Disposition',`attachment; filename*=UTF-8''${encodeURIComponent(doc.fileName)}`);res.sendFile(file); });
app.post('/api/tnp/opportunities/:id/action', (req,res) => { const user=requireAuth(req,res);if(!user)return;if(!canManage(user))return res.status(403).json({error:'T&P only.'});const db=readDb();const o=db.opportunities.find(x=>x.id===req.params.id&&x.tenantId===user.tenantId);if(!o)return res.status(404).json({error:'Opportunity not found.'});const action=String(req.body?.action||'');const comment=String(req.body?.reason||'').trim().slice(0,3000);const transition=resolveOpportunityTransition(o.status,action,comment);if(transition.error)return res.status(transition.error.includes('reason')?400:409).json({error:transition.error});const nextStatus=transition.status!;recordOpportunityReview(db,o,user,nextStatus,comment);if(nextStatus==='Closed')for(const publication of db.opportunityPublications.filter(x=>x.opportunityId===o.id))publication.active=false;notifyUsers(db,user.tenantId,o.recruiterId,'recruiter',`Opportunity ${nextStatus.toLowerCase()}`,`T&P ${nextStatus.toLowerCase()} your opportunity${comment?`: ${comment}`:''}.`,o.id);writeDb(db);res.json(o); });
app.post('/api/tnp/opportunities/:id/notes', (req,res) => { const user=requireAuth(req,res);if(!user)return;if(!canManage(user))return res.status(403).json({error:'T&P only.'});const db=readDb();const o=db.opportunities.find(x=>x.id===req.params.id&&x.tenantId===user.tenantId);if(!o)return res.status(404).json({error:'Opportunity not found.'});const note=String(req.body?.note||'').trim();if(!note||note.length>5000)return res.status(400).json({error:'Enter an internal note of up to 5000 characters.'});const record={id:id('opnote'),opportunityId:o.id,tenantId:user.tenantId,officerId:user.id,officerName:user.name,note,createdAt:new Date().toISOString()};db.opportunityNotes.unshift(record);writeDb(db);res.status(201).json(record); });
app.post('/api/tnp/opportunities/:id/publish', (req,res) => {
  const user=requireAuth(req,res);if(!user)return;if(!canManage(user))return res.status(403).json({error:'T&P only.'});
  const db=readDb();const o=db.opportunities.find(x=>x.id===req.params.id&&x.tenantId===user.tenantId);if(!o)return res.status(404).json({error:'Opportunity not found.'});
  if(!['Approved','Published'].includes(o.status))return res.status(409).json({error:'Approve the opportunity before publication.'});
  const audiences=req.body?.audiences||{};
  if(!audiences.students&&!audiences.faculty){for(const p of db.opportunityPublications.filter(x=>x.opportunityId===o.id&&x.tenantId===user.tenantId))p.active=false;if(o.status==='Published')recordOpportunityReview(db,o,user,'Approved','Publication withdrawn.');writeDb(db);return res.json({success:true,published:false});}
  const selections=req.body?.fields||{};const instructions=String(req.body?.tnpApprovedInstructions||'').trim().slice(0,2000);const publishedAt=new Date().toISOString();
  const pending:Array<{audience:'student'|'faculty';projection:any;record:any}> = [];
  for(const audience of ['student','faculty'] as const){
    const enabled=audience==='student'?Boolean(audiences.students):Boolean(audiences.faculty);if(!enabled)continue;
    const selectedFields=Array.isArray(selections[audience])?selections[audience].map(String):[];
    for(const required of ['title','companyName','eligibleDepartments','graduationYears'])if(!selectedFields.includes(required))return res.status(400).json({error:`Select ${required} before publishing this audience.`});
    const result=buildPublicProjection({...o,tnpApprovedInstructions:instructions},audience,selectedFields,publishedAt);
    if(result.error)return res.status(400).json({error:result.error});
    pending.push({audience,projection:result.projection,record:db.opportunityPublications.find(x=>x.opportunityId===o.id&&x.tenantId===user.tenantId&&x.audience===audience)});
  }
  o.tnpApprovedInstructions=instructions;
  for(const {audience,projection,record:existing} of pending){
    if(!existing)db.opportunityPublications.push({id:id('oppub'),opportunityId:o.id,tenantId:user.tenantId,audience,active:true,publishedAt,payload:projection});
    else{existing.active=true;existing.publishedAt=publishedAt;existing.payload=projection;}
  }
  for(const audience of ['student','faculty'] as const){if((audience==='student'&&!audiences.students)||(audience==='faculty'&&!audiences.faculty)){const row=db.opportunityPublications.find(x=>x.opportunityId===o.id&&x.tenantId===user.tenantId&&x.audience===audience);if(row)row.active=false;}}
  if(o.status!=='Published')recordOpportunityReview(db,o,user,'Published');else o.updatedAt=publishedAt;
  notifyUsers(db,user.tenantId,o.recruiterId,'recruiter','Opportunity published','T&P published your opportunity to an approved audience.',o.id);
  if(audiences.students)notifyInstitutionRole(db,user.tenantId,'student','New placement opportunity','A new placement opportunity has been approved by your T&P office.',o.id);
  if(audiences.faculty)notifyInstitutionRole(db,user.tenantId,'faculty','Placement drive update','A placement opportunity has been published for faculty coordination.',o.id);
  writeDb(db);res.json({success:true,published:true});
});
app.get('/api/placement-opportunities', (req,res) => { const user=requireAuth(req,res);if(!user)return;if(!['student','faculty'].includes(user.role))return res.status(403).json({error:'Student or faculty accounts only.'});const audience=user.role==='student'?'student':'faculty';const db=readDb();const publications=db.opportunityPublications.filter(p=>p.tenantId===user.tenantId&&p.audience===audience&&p.active&&db.opportunities.some(o=>o.id===p.opportunityId&&o.tenantId===user.tenantId&&o.status==='Published'));if(user.role==='faculty')return res.json(publications.map(p=>p.payload));const student=db.students.find(s=>s.tenantId===user.tenantId&&String(s.Student_ID).toUpperCase()===String(user.studentId||'').toUpperCase());res.json(publications.map(p=>({...p.payload,studentEligibility:student?evaluatePublishedOpportunityEligibility(student,p.payload,user.department,user.tenantId):{eligible:false,reasons:['Student profile is not recorded for this account.']}}))); });

app.post('/api/recruiters', (req, res) => {
  const user = requireAuth(req, res); if (!user) return;
  if (!canManage(user)) return res.status(403).json({ error: 'T&P only' });
  const body = req.body || {};
  const name = String(body.name || '').trim();
  const email = String(body.email || '').trim().toLowerCase();
  const organization = String(body.organization || '').trim();
  const password = String(body.password || '');
  if (!name || !email || !organization) return res.status(400).json({ error: 'Recruiter name, e-mail and company are required.' });
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return res.status(400).json({ error: 'Enter a valid e-mail address.' });
  if (password.length < 8) return res.status(400).json({ error: 'Temporary password must be at least 8 characters.' });
  const db = readDb();
  if (db.users.some(u => String(u.email).toLowerCase() === email)) return res.status(409).json({ error: 'An account with this e-mail already exists.' });
  const recruiter = {
    id: id('usr'), tenantId: user.tenantId, name, email, role: 'recruiter',
    passwordHash: hashPassword(password), organization,
    designation: String(body.designation || 'Recruiter').trim(),
    driveIds: validDriveIds(db, user, body.driveIds),
    active: true, createdBy: user.id, createdAt: new Date().toISOString()
  };
  db.users.push(recruiter); writeDb(db);
  res.status(201).json({ ...safeUser(recruiter), shortlistCount: 0 });
});
app.patch('/api/recruiters/:id', (req, res) => {
  const user = requireAuth(req, res); if (!user) return;
  if (!canManage(user)) return res.status(403).json({ error: 'T&P only' });
  const db = readDb();
  const target = db.users.find(u => u.id === req.params.id && u.tenantId === user.tenantId && u.role === 'recruiter');
  if (!target) return res.status(404).json({ error: 'Recruiter not found' });
  if (db.opportunities.some(o => o.tenantId === user.tenantId && o.recruiterId === target.id)) return res.status(409).json({ error: 'This recruiter has opportunity submissions. Close or remove those records before deleting the account.' });
  const body = req.body || {};
  if (typeof body.active === 'boolean') target.active = body.active;
  if (typeof body.organization === 'string' && body.organization.trim()) target.organization = body.organization.trim();
  if (typeof body.name === 'string' && body.name.trim()) target.name = body.name.trim();
  if (body.driveIds !== undefined) target.driveIds = validDriveIds(db, user, body.driveIds);
  if (body.password !== undefined) {
    if (String(body.password).length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters.' });
    target.passwordHash = hashPassword(String(body.password));
  }
  // Disabling the account or changing the password signs the recruiter out everywhere.
  if (target.active === false || body.password !== undefined) db.sessions = db.sessions.filter(x => x.userId !== target.id);
  writeDb(db);
  res.json({ ...safeUser(target), active: target.active !== false, driveIds: target.driveIds || [], shortlistCount: db.shortlists.filter(x => x.recruiterId === target.id).length });
});
app.delete('/api/recruiters/:id', (req, res) => {
  const user = requireAuth(req, res); if (!user) return;
  if (!canManage(user)) return res.status(403).json({ error: 'T&P only' });
  const db = readDb();
  const target = db.users.find(u => u.id === req.params.id && u.tenantId === user.tenantId && u.role === 'recruiter');
  if (!target) return res.status(404).json({ error: 'Recruiter not found' });
  db.users = db.users.filter(u => u.id !== target.id);
  db.sessions = db.sessions.filter(x => x.userId !== target.id);
  db.shortlists = db.shortlists.filter(x => x.recruiterId !== target.id);
  db.notificationReads = db.notificationReads.filter(x => x.userId !== target.id);
  writeDb(db);
  res.json({ success: true });
});

// Recruiter shortlists are stored on the server, so they survive refreshes and are visible to the T&P office.
app.get('/api/recruiter/shortlist', (req, res) => {
  const user = requireAuth(req, res); if (!user) return;
  if (user.role !== 'recruiter') return res.status(403).json({ error: 'Recruiter accounts only' });
  const db = readDb();
  res.json(db.shortlists.filter(x => x.recruiterId === user.id));
});
app.post('/api/recruiter/shortlist', (req, res) => {
  const user = requireAuth(req, res); if (!user) return;
  if (user.role !== 'recruiter') return res.status(403).json({ error: 'Recruiter accounts only' });
  const db = readDb();
  const studentId = String(req.body?.studentId || '').trim().toUpperCase();
  const driveId = String(req.body?.driveId || '').trim();
  const shortlisted = req.body?.shortlisted !== false;
  const drive = recruiterDrives(db, user).find(d => d.id === driveId);
  if (!drive) return res.status(403).json({ error: 'This drive is not assigned to your account.' });
  const student = db.students.find(x => x.tenantId === user.tenantId && String(x.Student_ID).toUpperCase() === studentId);
  if (!student || !checkDriveEligibility(student, drive).eligible) return res.status(404).json({ error: 'Candidate not found among eligible students for this drive.' });
  db.shortlists = db.shortlists.filter(x => !(x.recruiterId === user.id && x.driveId === driveId && x.studentId === studentId));
  if (shortlisted) db.shortlists.push({ id: id('sl'), tenantId: user.tenantId, recruiterId: user.id, recruiterName: user.name, organization: user.organization, driveId, studentId, studentName: student.Full_Name, createdAt: new Date().toISOString() });
  writeDb(db);
  res.json(db.shortlists.filter(x => x.recruiterId === user.id));
});
app.get('/api/shortlists', (req, res) => {
  const user = requireAuth(req, res); if (!user) return;
  if (!canManage(user)) return res.status(403).json({ error: 'T&P only' });
  res.json(tenantRows(readDb().shortlists, user));
});

// ---------------- Students ----------------
app.get('/api/students', (req, res) => {
  const user = requireAuth(req, res); if (!user) return; const db = readDb(); let rows = tenantRows(db.students, user);
  if (user.role === 'student') rows = rows.filter(s => s.Student_ID.toUpperCase() === String(user.studentId || '').toUpperCase());
  if (user.role === 'faculty') rows = rows.filter(s => canSeeStudent(user, s));
  if (user.role === 'recruiter') { const drives = recruiterDrives(db, user); return res.json(rows.filter(s => drives.some(d => checkDriveEligibility(s, d).eligible)).map(recruiterStudentView)); }
  if (req.query.mentorEmail) rows = rows.filter(s => String(s.Mentor_Email || '').toLowerCase() === String(req.query.mentorEmail).toLowerCase());
  res.json(rows.map((student:any)=>({...student,Resumes:studentResumes(student)})));
});
app.get('/api/students/:id', (req, res) => {
  const user = requireAuth(req, res); if (!user) return; const db = readDb(); const s = db.students.find(x => x.tenantId === user.tenantId && String(x.Student_ID).toUpperCase() === req.params.id.toUpperCase());
  if (!s || !canSeeStudent(user, s)) return res.status(404).json({ error: 'Student not found' }); if (user.role === 'recruiter') return res.json(recruiterStudentView(s)); res.json({...s,Resumes:studentResumes(s)});
});
app.put('/api/students/:id/resume', express.raw({type:()=>true,limit:'5mb'}), async (req,res)=>{
  const user=requireAuth(req,res);if(!user)return;
  if(user.role!=='student'||user.studentId?.toUpperCase()!==req.params.id.toUpperCase())return res.status(403).json({error:'Students may upload a resume only to their own profile.'});
  if(!Buffer.isBuffer(req.body)||req.body.length===0)return res.status(422).json({error:'Choose a non-empty resume file.'});
  const db=readDb();const student=db.students.find(s=>s.tenantId===user.tenantId&&String(s.Student_ID).toUpperCase()===req.params.id.toUpperCase());
  if(!student)return res.status(404).json({error:'Student not found'});
  let originalName='';try{originalName=decodeURIComponent(String(req.headers['x-file-name']||''));}catch{return res.status(422).json({error:'Resume filename is invalid.'});}
  originalName=path.basename(originalName).replace(/[^a-zA-Z0-9._ -]/g,'_').slice(0,120);
  const extension=path.extname(originalName).toLowerCase();
  const mediaType=String(req.headers['content-type']||'').split(';')[0].toLowerCase();
  const supported:Record<string,string[]>={'.pdf':['application/pdf'],'.txt':['text/plain'],'.doc':['application/msword','application/vnd.ms-word']};
  supported['.docx']=['application/vnd.openxmlformats-officedocument.wordprocessingml.document'];
  if(!originalName||!supported[extension]||!supported[extension].includes(mediaType))return res.status(415).json({error:'Supported resume files are PDF, DOC, DOCX, or TXT.'});
  if(req.body.length>MAX_RESUME_BYTES)return res.status(413).json({error:'Resume files must be no larger than 5 MB.'});
  let extracted:any;let parseStatus:'PARSED'|'PARTIALLY_PARSED'|'FAILED';let extraction:any;
  try{
    extraction=await extractResumeDocument(req.body,extension);
    extracted=parseResumeText(extraction.text);
    extracted=await generateResumeDescriptions(extracted);
    parseStatus=extraction.text.trim()?resumeParseStatus(extracted):'FAILED';
  }catch(error){
    return res.status(422).json({error:error instanceof Error?error.message:'The resume could not be processed. Verify the document and try again.'});
  }
  let label='';let targetRole='';try{label=decodeURIComponent(String(req.headers['x-resume-label']||''));targetRole=decodeURIComponent(String(req.headers['x-target-role']||''));}catch{return res.status(422).json({error:'Resume label or target role is invalid.'});}
  label=label.trim().slice(0,80)||path.basename(originalName,path.extname(originalName));targetRole=targetRole.trim().slice(0,80);
  const folder=path.join(RESUME_DIR,user.tenantId);const storageKey=`${crypto.randomBytes(16).toString('hex')}${extension}`;
  try{
    fs.mkdirSync(folder,{recursive:true});fs.writeFileSync(path.join(folder,storageKey),req.body,{flag:'wx'});
    const now=new Date().toISOString();
    const resumes=studentResumes(student);
    const isDefault=resumes.length===0;
    const resume={resumeId:id('resume'),fileName:originalName,storageKey,uploadedAt:now,parsingStatus:parseStatus,lastParsedAt:now,label,targetRole,isDefault};
    student.Resumes=[...resumes,resume];
    if(isDefault){student.ResumeUploaded=true;student.ResumeFileName=originalName;student.ResumeUploadedAt=now;student.ResumeStorageKey=storageKey;student.ResumeParsingStatus=parseStatus;student.ResumeLastParsedAt=now;}
    student.UpdatedAt=now;writeDb(db);
    const warnings=[...(extraction.warnings||[]),...(parseStatus==='FAILED'?['No readable text was found in this resume. The original file was saved; please use OCR-enabled PDF tools or enter profile details manually.']:parseStatus==='PARTIALLY_PARSED'?['Resume parsed partially. Some profile fields were not found and remain unchanged.']:[])];
    extracted.extraction={method:extraction.method,pages:extraction.pages,warnings};
    return res.status(201).json({success:true,status:parseStatus,resume:{ResumeUploaded:true,ResumeFileName:originalName,ResumeUploadedAt:now,ResumeStorageKey:storageKey,ResumeParsingStatus:parseStatus,ResumeLastParsedAt:now},resumes:student.Resumes,extracted,warnings});
  }catch(error){console.error('Local resume storage failed:',error);return res.status(500).json({error:'Could not store the resume file locally.'});}
});
app.get('/api/students/:id/resume',(req,res)=>{
  const user=requireAuth(req,res);if(!user)return;const db=readDb();const student=db.students.find(s=>s.tenantId===user.tenantId&&String(s.Student_ID).toUpperCase()===req.params.id.toUpperCase());
  if(!student||!canSeeStudent(user,student))return res.status(404).json({error:'Student not found'});
  const key=String(student.ResumeStorageKey||'');if(!key||path.basename(key)!==key)return res.status(404).json({error:'No stored resume is available.'});
  const file=path.join(RESUME_DIR,user.tenantId,key);if(!fs.existsSync(file))return res.status(404).json({error:'No stored resume is available.'});
  return res.download(file,student.ResumeFileName||'resume');
});
app.get('/api/students/:id/resumes/:resumeId/file',(req,res)=>{
  const user=requireAuth(req,res);if(!user)return;const db=readDb();const student=db.students.find(s=>s.tenantId===user.tenantId&&String(s.Student_ID).toUpperCase()===req.params.id.toUpperCase());
  if(!student||!canSeeStudent(user,student))return res.status(404).json({error:'Student not found'});
  const resume=studentResumes(student).find((item:any)=>item.resumeId===req.params.resumeId);if(!resume||path.basename(String(resume.storageKey))!==resume.storageKey)return res.status(404).json({error:'Resume not found'});
  const file=path.join(RESUME_DIR,user.tenantId,resume.storageKey);if(!fs.existsSync(file))return res.status(404).json({error:'Resume file is no longer available.'});
  return res.download(file,resume.fileName);
});
app.delete('/api/students/:id/resumes/:resumeId',(req,res)=>{
  const user=requireAuth(req,res);if(!user)return;if(user.role!=='student'||user.studentId?.toUpperCase()!==req.params.id.toUpperCase())return res.status(403).json({error:'Students may delete resumes only from their own profile.'});
  const db=readDb();const student=db.students.find(s=>s.tenantId===user.tenantId&&String(s.Student_ID).toUpperCase()===req.params.id.toUpperCase());if(!student)return res.status(404).json({error:'Student not found'});
  const resumes=studentResumes(student);const resume=resumes.find((item:any)=>item.resumeId===req.params.resumeId);if(!resume)return res.status(404).json({error:'Resume not found'});
  if(db.applications.some(a=>a.tenantId===user.tenantId&&a.studentId===student.Student_ID&&(a.resumeId===resume.resumeId||a.resumeStorageKeySnapshot===resume.storageKey||(!a.resumeId&&a.resumeFileName===resume.fileName))))return res.status(409).json({error:'This resume is attached to an application and cannot be deleted.'});
  const remaining=resumes.filter((item:any)=>item.resumeId!==resume.resumeId);if(resume.isDefault&&remaining.length)remaining[0].isDefault=true;student.Resumes=remaining;
  const current=remaining.find((item:any)=>item.isDefault)||remaining[0];if(current){student.ResumeUploaded=true;student.ResumeFileName=current.fileName;student.ResumeUploadedAt=current.uploadedAt;student.ResumeStorageKey=current.storageKey;student.ResumeParsingStatus=current.parsingStatus;student.ResumeLastParsedAt=current.lastParsedAt;}else{student.ResumeUploaded=false;delete student.ResumeFileName;delete student.ResumeUploadedAt;delete student.ResumeStorageKey;delete student.ResumeParsingStatus;delete student.ResumeLastParsedAt;}
  const storedFile=path.join(RESUME_DIR,user.tenantId,resume.storageKey);student.UpdatedAt=new Date().toISOString();writeDb(db);void pendingWrites.then(()=>{if(!writeFailure&&fs.existsSync(storedFile))fs.unlinkSync(storedFile);});
  return res.json({success:true,resumes:remaining});
});
app.put('/api/students/:id/resumes/:resumeId/default',(req,res)=>{
  const user=requireAuth(req,res);if(!user)return;if(user.role!=='student'||user.studentId?.toUpperCase()!==req.params.id.toUpperCase())return res.status(403).json({error:'Students may manage defaults only on their own profile.'});
  const db=readDb();const student=db.students.find(s=>s.tenantId===user.tenantId&&String(s.Student_ID).toUpperCase()===req.params.id.toUpperCase());if(!student)return res.status(404).json({error:'Student not found'});
  const resumes=studentResumes(student);if(!resumes.some((item:any)=>item.resumeId===req.params.resumeId))return res.status(404).json({error:'Resume not found'});
  student.Resumes=resumes.map((item:any)=>({...item,isDefault:item.resumeId===req.params.resumeId}));const current=student.Resumes.find((item:any)=>item.isDefault);
  student.ResumeUploaded=true;student.ResumeFileName=current.fileName;student.ResumeUploadedAt=current.uploadedAt;student.ResumeStorageKey=current.storageKey;student.ResumeParsingStatus=current.parsingStatus;student.ResumeLastParsedAt=current.lastParsedAt;student.UpdatedAt=new Date().toISOString();writeDb(db);return res.json({success:true,resumes:student.Resumes});
});
app.post('/api/students', (req, res) => {
  const user = requireAuth(req, res); if (!user) return; if (!canFacultyOrManage(user)) return res.status(403).json({ error: 'Insufficient role permissions' });
  const db = readDb(); const s = req.body; if (!s?.Student_ID || !s?.Full_Name || !s?.Email) return res.status(400).json({ error: 'Student_ID, Full_Name and Email are required' });
  if (db.students.some(x => x.tenantId === user.tenantId && String(x.Student_ID).toUpperCase() === String(s.Student_ID).toUpperCase())) return res.status(409).json({ error: 'Student already exists in this college' });
  const row = { ...s, tenantId: user.tenantId, Student_ID: String(s.Student_ID).toUpperCase(), College: db.tenants.find(t => t.id === user.tenantId)?.name || s.College, UpdatedAt: new Date().toISOString() }; db.students.push(row); writeDb(db); res.status(201).json(row);
});
app.put('/api/students/:id', (req, res) => {
  const user = requireAuth(req, res); if (!user) return; const db = readDb(); const idx = db.students.findIndex(x => x.tenantId === user.tenantId && String(x.Student_ID).toUpperCase() === req.params.id.toUpperCase());
  if (idx < 0 || !canSeeStudent(user, db.students[idx])) return res.status(404).json({ error: 'Student not found' });
  if (user.role === 'student' && String(db.students[idx].Student_ID).toUpperCase() !== String(user.studentId || '').toUpperCase()) return res.status(403).json({ error: 'Students may only edit their own profile' });
  const { tenantId: _tenant, Student_ID: _sid, Resumes: _resumes, ...submittedPatch } = req.body || {};
  const studentEditableFields = new Set(['Full_Name','Phone','Department','Branch','Year','Section','Graduation_Year','Degree','CGPA','Attendance_Percentage','Backlogs','Semester_Grades','Current_Semester','Technical_Skills','SkillGroups','Certifications','CertificationsDetailed','Internships','InternshipsDetailed','Projects','ProjectsDetailed','Achievements','AchievementsDetailed','ResumeActivities','CompetitiveProfiles','Coding_Activity','Aptitude_Score','Communication_Score','Location','Target_Role','Bio','ResumeFieldSources','ResumeFieldEvidence','isProfileCompleted']);
  const patch = user.role === 'student'
    ? Object.fromEntries(Object.entries(submittedPatch).filter(([key]) => studentEditableFields.has(key)))
    : submittedPatch;
  const profileRanges: Record<string, [number, number]> = { CGPA:[0,10], Attendance_Percentage:[0,100], Backlogs:[0,100], Aptitude_Score:[0,100], Communication_Score:[0,10], Year:[1,8], Graduation_Year:[2000,2100] };
  for (const [field,[min,max]] of Object.entries(profileRanges)) if (Object.prototype.hasOwnProperty.call(patch,field) && (typeof patch[field] !== 'number' || !Number.isFinite(patch[field]) || patch[field] < min || patch[field] > max)) return res.status(422).json({error:`${field} must be between ${min} and ${max}.`});
  if (Object.prototype.hasOwnProperty.call(patch,'Backlogs') && !Number.isInteger(patch.Backlogs)) return res.status(422).json({error:'Backlogs must be a whole number.'});
  for(const field of ['ResumeUploaded','ResumeFileName','ResumeUploadedAt','ResumeStorageKey','ResumeParsingStatus','ResumeLastParsedAt'])delete patch[field];
  if (Object.prototype.hasOwnProperty.call(patch,'Current_Semester')) {
    if(patch.Current_Semester===null||patch.Current_Semester==='')delete patch.Current_Semester;
    else if(!Number.isInteger(patch.Current_Semester)||patch.Current_Semester<1||patch.Current_Semester>12)return res.status(422).json({error:'Current semester must be an integer from 1 to 12.'});
  }
  if (Object.prototype.hasOwnProperty.call(patch,'Semester_Grades')) {
    try { patch.Semester_Grades=normalizeSemesterGrades(patch.Semester_Grades); }
    catch (error:any) { return res.status(422).json({error:error.message}); }
  }
  db.students[idx] = { ...db.students[idx], ...patch, tenantId: user.tenantId, Student_ID: db.students[idx].Student_ID, UpdatedAt: new Date().toISOString() }; writeDb(db); res.json({...db.students[idx],Resumes:studentResumes(db.students[idx])});
});
app.delete('/api/students/:id', (req, res) => {
  const user = requireAuth(req, res); if (!user) return; if (!canFacultyOrManage(user)) return res.status(403).json({ error: 'Insufficient role permissions' }); const db = readDb(); const before = db.students.length; const sid = req.params.id.toUpperCase(); removeStudentDependentRecords(db, user.tenantId, new Set([sid])); db.students = db.students.filter(x => !(x.tenantId === user.tenantId && String(x.Student_ID).toUpperCase() === sid)); writeDb(db); res.json({ success: db.students.length < before });
});
app.post('/api/students/bulk', (req, res) => {
  const user = requireAuth(req, res); if (!user) return; if (!canFacultyOrManage(user)) return res.status(403).json({ error: 'Insufficient role permissions' }); const db = readDb(); const records = Array.isArray(req.body?.students) ? req.body.students : []; const added:any[]=[]; const skipped:string[]=[]; const existing = new Set(db.students.filter(s=>s.tenantId===user.tenantId).map(s=>String(s.Student_ID).toUpperCase())); const batchId=String(req.body?.batchId||'');
  for (const record of records) { const sid=String(record?.Student_ID||'').trim().toUpperCase(); if(!sid||existing.has(sid)){if(sid)skipped.push(sid);continue;} existing.add(sid); added.push({...record,tenantId:user.tenantId,Student_ID:sid,College:db.tenants.find(t=>t.id===user.tenantId)?.name||record.College,Import_Batch_ID:batchId||record.Import_Batch_ID,UpdatedAt:new Date().toISOString()}); }
  db.students.push(...added); writeDb(db); res.status(201).json({addedCount:added.length,skippedIds:skipped,students:added});
});
app.post('/api/students/:id/mentor', (req,res)=>{ const user=requireAuth(req,res); if(!user)return; if(!canManage(user))return res.status(403).json({error:'T&P only'}); const db=readDb(); const s=db.students.find(x=>x.tenantId===user.tenantId&&String(x.Student_ID).toUpperCase()===req.params.id.toUpperCase()); if(!s)return res.status(404).json({error:'Student not found'}); s.Mentor=String(req.body?.mentorName||''); s.Mentor_Email=String(req.body?.mentorEmail||''); s.UpdatedAt=new Date().toISOString(); writeDb(db); res.json(s); });
app.post('/api/students/:id/mentoring-note',(req,res)=>{ const user=requireAuth(req,res); if(!user)return; if(!canFacultyOrManage(user))return res.status(403).json({error:'Faculty/T&P only'}); const db=readDb(); const s=db.students.find(x=>x.tenantId===user.tenantId&&String(x.Student_ID).toUpperCase()===req.params.id.toUpperCase()); if(!s)return res.status(404).json({error:'Student not found'}); const date=new Date().toISOString().split('T')[0]; s.Mentorship_Notes=[`${date}: ${String(req.body?.note||'').trim()}`,...(s.Mentorship_Notes||[])]; s.UpdatedAt=new Date().toISOString(); writeDb(db); res.json(s); });

// ---------------- Import batches ----------------
app.get('/api/import-batches',(req,res)=>{const user=requireAuth(req,res);if(!user)return;if(!canFacultyOrManage(user))return res.status(403).json({error:'Faculty/T&P only'});res.json(tenantRows(readDb().importBatches,user));});
app.post('/api/import-batches',(req,res)=>{const user=requireAuth(req,res);if(!user)return;if(!canFacultyOrManage(user))return res.status(403).json({error:'Faculty/T&P only'});const db=readDb();const num=String(tenantRows(db.importBatches,user).length+1).padStart(3,'0');const batchId=String(req.body?.id||`BATCH-${num}`);if(db.importBatches.some(x=>x.tenantId===user.tenantId&&x.id===batchId))return res.status(409).json({error:'Import batch ID already exists.'});const batch={id:batchId,label:`Import Batch ${num}`,tenantId:user.tenantId,fileName:String(req.body?.fileName||'import.csv'),uploadedAt:new Date().toISOString(),uploadedById:user.id,uploadedByName:user.name,recordCount:Number(req.body?.recordCount||0),skippedCount:Number(req.body?.skippedCount||0)};db.importBatches.unshift(batch);writeDb(db);res.status(201).json(batch);});
app.patch('/api/import-batches/:id',(req,res)=>{const user=requireAuth(req,res);if(!user)return;if(!canFacultyOrManage(user))return res.status(403).json({error:'Faculty/T&P only'});const db=readDb();const b=db.importBatches.find(x=>x.tenantId===user.tenantId&&x.id===req.params.id);if(!b)return res.status(404).json({error:'Batch not found'});if(user.role==='faculty'&&b.uploadedById!==user.id)return res.status(403).json({error:'Faculty may update only their own import batches.'});Object.assign(b,{recordCount:req.body?.recordCount??b.recordCount,skippedCount:req.body?.skippedCount??b.skippedCount});writeDb(db);res.json(b);});
app.delete('/api/import-batches/:id',(req,res)=>{const user=requireAuth(req,res);if(!user)return;if(!canFacultyOrManage(user))return res.status(403).json({error:'Faculty/T&P only'});const db=readDb();const batch=db.importBatches.find(x=>x.tenantId===user.tenantId&&x.id===req.params.id);if(!batch)return res.status(404).json({error:'Batch not found'});if(user.role==='faculty'&&batch.uploadedById!==user.id)return res.status(403).json({error:'Faculty may delete only their own import batches.'});const removedIds=new Set(db.students.filter(x=>x.tenantId===user.tenantId&&x.Import_Batch_ID===req.params.id).map(x=>String(x.Student_ID).toUpperCase()));removeStudentDependentRecords(db,user.tenantId,removedIds);db.importBatches=db.importBatches.filter(x=>!(x.tenantId===user.tenantId&&x.id===req.params.id));db.students=db.students.filter(x=>!(x.tenantId===user.tenantId&&x.Import_Batch_ID===req.params.id));writeDb(db);res.json({success:true});});
app.delete('/api/import-batches',(req,res)=>{const user=requireAuth(req,res);if(!user)return;if(!canManage(user))return res.status(403).json({error:'T&P only'});const db=readDb();const removedIds=new Set(db.students.filter(x=>x.tenantId===user.tenantId).map(x=>String(x.Student_ID).toUpperCase()));removeStudentDependentRecords(db,user.tenantId,removedIds);db.importBatches=db.importBatches.filter(x=>x.tenantId!==user.tenantId);db.students=db.students.filter(x=>x.tenantId!==user.tenantId);writeDb(db);res.json({success:true});});

// ---------------- Tenant clean-slate ----------------
app.post('/api/tnp/clean-slate',(req,res)=>{const user=requireAuth(req,res);if(!user)return;if(!canManage(user))return res.status(403).json({error:'T&P only'});const db=readDb();const removedNotificationIds=new Set(db.notifications.filter(x=>x.tenantId===user.tenantId).map(x=>x.id));const removedDocuments=db.opportunityDocuments.filter(x=>x.tenantId===user.tenantId);db.notificationReads=db.notificationReads.filter(x=>!removedNotificationIds.has(x.notificationId));for(const key of ['students','drives','applications','notifications','aiRuns','importBatches','shortlists','opportunities','opportunityDocuments','opportunityReviews','opportunityNotes','opportunityPublications'] as const){db[key]=db[key].filter((x:any)=>x.tenantId!==user.tenantId);}writeDb(db);void pendingWrites.then(()=>{if(!writeFailure)for(const d of removedDocuments){const file=path.join(opportunityFolder(d.tenantId,d.opportunityId),d.storageKey);if(fs.existsSync(file))fs.unlinkSync(file);}});res.json({success:true});});

// ---------------- Notifications ----------------
app.get('/api/notifications',(req,res)=>{
  const user=requireAuth(req,res);if(!user)return;const db=readDb();const sid=req.query.studentId?String(req.query.studentId):undefined;
  let rows=tenantRows(db.notifications,user);
  if(user.role==='recruiter')rows=rows.filter(n=>n.recipientUserId===user.id&&n.audienceRole==='recruiter');
  else rows=rows.filter(n=>!n.recipientUserId||n.recipientUserId===user.id).filter(n=>!n.audienceRole||n.audienceRole===user.role);
  if(user.role==='student')rows=rows.filter(n=>!n.studentId||String(n.studentId).toUpperCase()===String(user.studentId||'').toUpperCase());
  else if(user.role==='faculty'){const assigned=new Set(tenantRows(db.students,user).filter(s=>canSeeStudent(user,s)).map(s=>String(s.Student_ID).toUpperCase()));rows=rows.filter(n=>!n.studentId||assigned.has(String(n.studentId).toUpperCase()));}
  else if(user.role==='tnp'&&sid)rows=rows.filter(n=>!n.studentId||String(n.studentId).toUpperCase()===sid.toUpperCase());
  res.json(rows.map(n=>{const {recipientUserId:_recipient,audienceRole:_audience,...visible}=n;return {...visible,read:db.notificationReads.some(r=>r.notificationId===n.id&&r.userId===user.id)};}));
});
app.post('/api/notifications',(req,res)=>{const user=requireAuth(req,res);if(!user)return;if(!canManage(user))return res.status(403).json({error:'T&P only'});const db=readDb();const n={id:id('notif'),tenantId:user.tenantId,timestamp:new Date().toISOString(),read:false,...req.body};delete n.tenantId; n.tenantId=user.tenantId;db.notifications.unshift(n);writeDb(db);res.status(201).json(n);});
app.patch('/api/notifications/:id',(req,res)=>{const user=requireAuth(req,res);if(!user)return;const db=readDb();const n=db.notifications.find(x=>x.tenantId===user.tenantId&&x.id===req.params.id);if(!n)return res.status(404).json({error:'Notification not found'});if(!['student','faculty','tnp'].includes(user.role))return res.status(403).json({error:'Insufficient role permissions'});if(user.role==='student'&&n.studentId&&String(n.studentId).toUpperCase()!==String(user.studentId||'').toUpperCase())return res.status(404).json({error:'Notification not found'});if(user.role==='faculty'&&n.studentId){const student=db.students.find(s=>s.tenantId===user.tenantId&&String(s.Student_ID).toUpperCase()===String(n.studentId).toUpperCase());if(!student||!canSeeStudent(user,student))return res.status(404).json({error:'Notification not found'});}const read=Boolean(req.body?.read);db.notificationReads=db.notificationReads.filter(x=>!(x.notificationId===n.id&&x.userId===user.id));if(read)db.notificationReads.push({notificationId:n.id,userId:user.id,readAt:new Date().toISOString()});writeDb(db);res.json({...n,read});});

// ---------------- Analytics ----------------
app.get('/api/analytics/overview',(req,res)=>{const user=requireAuth(req,res);if(!user)return;if(!canManage(user))return res.status(403).json({error:'T&P only'});const db=readDb();const students=tenantRows(db.students,user);const drives=tenantRows(db.drives,user);const apps=tenantRows(db.applications,user);const avg=(k:string)=>students.length?Number((students.reduce((a,s)=>a+Number(s[k]||0),0)/students.length).toFixed(2)):0;res.json({students:students.length,averageCgpa:avg('CGPA'),averageAttendance:avg('Attendance_Percentage'),activeDrives:drives.filter(d=>d.published!==false).length,applications:apps.length,selected:apps.filter(a=>a.status==='Selected').length,aiRuns:tenantRows(db.aiRuns,user).length});});

// ---------------- Drives / applications ----------------
app.get('/api/drives',(req,res)=>{const user=requireAuth(req,res);if(!user)return;const db=readDb();let rows=tenantRows(db.drives,user);if(user.role==='student'){rows=rows.filter(d=>d.published!==false);const student=db.students.find(s=>s.tenantId===user.tenantId&&String(s.Student_ID).toUpperCase()===String(user.studentId||'').toUpperCase());return res.json(rows.map(d=>({...d,studentEligibility:student?evaluateStudentDriveEligibility(student,d,user.department):{eligible:false,reasons:['Student profile is not recorded for this account.']}})));}if(user.role==='recruiter')return res.json(recruiterDrives(db,user));if(user.role==='tnp')return res.json(rows.map(d=>({...d,...summarizeDriveEligibility(d,tenantRows(db.students,user),tenantRows(db.users,user))})));res.json(rows);});
app.get('/api/drives/:id/eligibility',(req,res)=>{const user=requireAuth(req,res);if(!user)return;if(!canManage(user))return res.status(403).json({error:'T&P only'});const db=readDb();const drive=db.drives.find(d=>d.tenantId===user.tenantId&&d.id===req.params.id);if(!drive)return res.status(404).json({error:'Drive not found'});res.json(summarizeDriveEligibility(drive,tenantRows(db.students,user),tenantRows(db.users,user)));});
app.post('/api/drives',(req,res)=>{const user=requireAuth(req,res);if(!user)return;if(!canManage(user))return res.status(403).json({error:'T&P only'});const db=readDb();const body={...(req.body||{})};delete body.id;delete body.tenantId;delete body.createdAt;const validation=validateDrive(body);if(validation)return res.status(422).json({error:validation});const now=new Date().toISOString();const d={...body,id:id('drive'),tenantId:user.tenantId,createdAt:now,published:body.published!==false,...(body.published!==false?{publishedAt:now}:{})};db.drives.unshift(d);void writeDbAndWait(db).then(()=>res.status(201).json({...d,...summarizeDriveEligibility(d,tenantRows(db.students,user),tenantRows(db.users,user))})).catch(()=>res.status(503).json({error:'The drive could not be confirmed in MySQL.'}));});
app.put('/api/drives/:id',(req,res)=>{const user=requireAuth(req,res);if(!user)return;if(!canManage(user))return res.status(403).json({error:'T&P only'});const db=readDb();const d=db.drives.find(x=>x.tenantId===user.tenantId&&x.id===req.params.id);if(!d)return res.status(404).json({error:'Drive not found'});const was=d.published;const patch={...req.body};for(const field of ['tenantId','id','createdAt','publishedAt'])delete patch[field];Object.assign(d,patch);const validation=validateDrive(d);if(validation)return res.status(422).json({error:validation});if(!was&&d.published)d.publishedAt=new Date().toISOString();void writeDbAndWait(db).then(()=>res.json({...d,...summarizeDriveEligibility(d,tenantRows(db.students,user),tenantRows(db.users,user))})).catch(()=>res.status(503).json({error:'The drive could not be confirmed in MySQL.'}));});
app.delete('/api/drives/:id',(req,res)=>{const user=requireAuth(req,res);if(!user)return;if(!canManage(user))return res.status(403).json({error:'T&P only'});const db=readDb();db.drives=db.drives.filter(x=>!(x.tenantId===user.tenantId&&x.id===req.params.id));db.applications=db.applications.filter(x=>!(x.tenantId===user.tenantId&&x.driveId===req.params.id));db.shortlists=db.shortlists.filter(x=>!(x.tenantId===user.tenantId&&x.driveId===req.params.id));writeDb(db);res.json({success:true});});
app.get('/api/applications',(req,res)=>{const user=requireAuth(req,res);if(!user)return;const db=readDb();const assignedStudentIds=user.role==='faculty'?new Set(tenantRows(db.students,user).filter(s=>canSeeStudent(user,s)).map(s=>String(s.Student_ID).toUpperCase())):undefined;let rows=visibleApplications({applications:db.applications,tenantId:user.tenantId,role:user.role,studentId:user.studentId,assignedStudentIds,assignedDriveIds:user.role==='recruiter'?recruiterDriveIds(user):undefined,students:db.students,drives:db.drives});if(req.query.studentId)rows=rows.filter(a=>String(a.studentId).toUpperCase()===String(req.query.studentId).toUpperCase());if(req.query.driveId)rows=rows.filter(a=>a.driveId===req.query.driveId);if(req.query.mentorEmail&&user.role!=='faculty'){const ids=new Set(tenantRows(db.students,user).filter(s=>String(s.Mentor_Email||'').toLowerCase()===String(req.query.mentorEmail).toLowerCase()).map(s=>String(s.Student_ID).toUpperCase()));rows=rows.filter(a=>ids.has(String(a.studentId).toUpperCase()));}res.json(rows.map((application:any)=>{const {resumeStorageKeySnapshot:_key,...safe}=application;return safe;}));});
app.post('/api/applications',(req,res)=>{
  const user=requireAuth(req,res);if(!user)return;if(user.role!=='student')return res.status(403).json({error:'Only students may submit applications'});
  const db=readDb();const s=db.students.find(x=>x.tenantId===user.tenantId&&String(x.Student_ID).toUpperCase()===String(user.studentId||'').toUpperCase());const d=db.drives.find(x=>x.tenantId===user.tenantId&&x.id===req.body?.driveId);if(!s||!d)return res.status(404).json({error:'Student or drive not found'});
  if(d.published===false||(d.status||'Active')==='Closed')return res.status(400).json({error:'This drive is not open'});
  const today=new Date().toISOString().slice(0,10);if(d.registrationStart&&today<d.registrationStart)return res.status(400).json({error:'Registration has not opened yet.'});if(d.applicationDeadline&&today>d.applicationDeadline)return res.status(400).json({error:'The application deadline has passed.'});
  const eligibilityReasons=evaluateStudentDriveEligibility(s,d,user.department).reasons;if(eligibilityReasons.length)return res.status(403).json({error:'Student is not eligible to apply.',reasons:eligibilityReasons});
  if(db.applications.some(a=>a.tenantId===user.tenantId&&a.studentId===user.studentId&&a.driveId===d.id))return res.status(409).json({error:'Already applied'});
  const validation=validateApplicationSubmission(d,req.body);if(validation.error)return res.status(422).json({error:validation.error});
  const resumeId=String(req.body?.resumeId||'');const selected=resumeId?studentResumes(s).find((item:any)=>item.resumeId===resumeId):undefined;if(d.requireResume!==false&&!selected)return res.status(422).json({error:'Select a resume from your own resume library before applying.'});if(resumeId&&!selected)return res.status(422).json({error:'Selected resume is not in your own resume library.'});
  const now=new Date();const appRecord:any={id:id('app'),tenantId:user.tenantId,driveId:d.id,studentId:s.Student_ID,studentName:s.Full_Name,companyName:d.companyName,role:d.role,packageLPA:d.packageLPA,appliedAt:now.toISOString(),appliedDate:now.toISOString().split('T')[0],status:'Applied',stageNotes:'Application received. Awaiting review by the T&P Cell.',...(selected?{resumeId:selected.resumeId,resumeLabelSnapshot:selected.label,resumeTargetRoleSnapshot:selected.targetRole||'',resumeFileNameSnapshot:selected.fileName,resumeStorageKeySnapshot:selected.storageKey,resumeFileName:selected.fileName}:{}),registrationAnswers:validation.answers,registrationQuestionsSnapshot:structuredClone(d.registrationQuestions||[])};
  db.applications.unshift(appRecord);const {resumeStorageKeySnapshot:_key,...safeApplication}=appRecord;void writeDbAndWait(db).then(()=>res.status(201).json(safeApplication)).catch(()=>res.status(503).json({error:'The application could not be confirmed in MySQL.'}));
});
app.get('/api/drives/:id/applications.csv',(req,res)=>{const user=requireAuth(req,res);if(!user)return;if(!canManage(user))return res.status(403).json({error:'T&P only.'});const db=readDb();const drive=db.drives.find(item=>item.tenantId===user.tenantId&&item.id===req.params.id);if(!drive)return res.status(404).json({error:'Drive not found.'});const result=buildSubmittedApplicationsCsv(drive,tenantRows(db.applications,user),tenantRows(db.students,user));if(!result.rowCount)return res.status(404).json({error:'No submitted applications are available to export.'});res.setHeader('Content-Type','text/csv; charset=utf-8');res.setHeader('Content-Disposition',`attachment; filename=\"${result.filename}\"`);res.setHeader('Cache-Control','no-store');res.send(result.csv);});
app.get('/api/applications/:id/resume',(req,res)=>{
  const user=requireAuth(req,res);if(!user)return;const db=readDb();const appRecord=db.applications.find(a=>a.tenantId===user.tenantId&&a.id===req.params.id);if(!appRecord)return res.status(404).json({error:'Application not found'});
  const student=db.students.find(s=>s.tenantId===user.tenantId&&String(s.Student_ID).toUpperCase()===String(appRecord.studentId).toUpperCase());if(!student||!canSeeStudent(user,student))return res.status(404).json({error:'Application not found'});
  if(user.role==='recruiter'&&!recruiterDriveIds(user).has(appRecord.driveId))return res.status(404).json({error:'Application not found'});
  const key=String(appRecord.resumeStorageKeySnapshot||'');if(!key||path.basename(key)!==key)return res.status(404).json({error:'Submitted resume is no longer available.'});const file=path.join(RESUME_DIR,user.tenantId,key);if(!fs.existsSync(file))return res.status(404).json({error:'Submitted resume is no longer available.'});return res.download(file,appRecord.resumeFileNameSnapshot||'resume');
});
app.patch('/api/applications/:id',(req,res)=>{const user=requireAuth(req,res);if(!user)return;if(!canManage(user))return res.status(403).json({error:'T&P only'});const db=readDb();const a=db.applications.find(x=>x.tenantId===user.tenantId&&x.id===req.params.id);if(!a)return res.status(404).json({error:'Application not found'});const status=String(req.body?.status||a.status);const statuses=['Applied','Under Review','Shortlisted','Interview','Selected','Rejected','Waitlisted'];if(!statuses.includes(status))return res.status(422).json({error:'Unsupported application status.'});const stageNotes=typeof req.body?.stageNotes==='string'?req.body.stageNotes.trim().slice(0,2000):a.stageNotes;Object.assign(a,{status,stageNotes,updatedAt:new Date().toISOString()});const {resumeStorageKeySnapshot:_key,...safe}=a;void writeDbAndWait(db).then(()=>res.json(safe)).catch(()=>res.status(503).json({error:'The application update could not be confirmed in MySQL.'}));});

// ---------------- Local synthetic-demo ML + deterministic guidance ----------------
function runPython(payload:any):Promise<any>{return new Promise((resolve,reject)=>{const child=spawn(process.env.ML_PYTHON||'python',[path.join(ML_DIR,'predict.py')],{cwd:ML_DIR});let out='',err='';child.stdout.on('data',d=>out+=d);child.stderr.on('data',d=>err+=d);child.on('close',code=>{if(code!==0)return reject(new Error(err||`ML process exited ${code}`));try{resolve(JSON.parse(out));}catch{reject(new Error(`Invalid ML response: ${out}`));}});child.stdin.write(JSON.stringify(payload));child.stdin.end();});}
class ReadinessValidationError extends Error {}
function requiredNumber(value:any,name:string,min:number,max:number,integer=false){if(typeof value!=='number'||!Number.isFinite(value))throw new ReadinessValidationError(`${name} is missing; complete your student profile before requesting a prototype estimate.`);if(value<min||value>max||(integer&&!Number.isInteger(value)))throw new ReadinessValidationError(`${name} must be ${integer?'an integer between':'between'} ${min} and ${max}.`);return value;}
function recordedCount(value:any,name:string,max:number){if(!Array.isArray(value))throw new ReadinessValidationError(`${name} is not recorded in the student profile.`);if(value.length>max)throw new ReadinessValidationError(`${name} count must be between 0 and ${max}.`);return value.length;}
function studentFeaturePayload(s:any){if(s.isProfileCompleted!==true)throw new ReadinessValidationError('Complete your student profile before requesting a prototype estimate.');const coding=s.Coding_Activity;if(!coding||typeof coding!=='object')throw new ReadinessValidationError('Coding activity is not recorded in the student profile.');return {cgpa:requiredNumber(s.CGPA,'CGPA',0,10),attendance_percentage:requiredNumber(s.Attendance_Percentage,'Attendance',0,100),backlogs:requiredNumber(s.Backlogs,'Backlogs',0,10,true),coding_problems_solved:requiredNumber(coding.problemsSolved,'Coding problems solved',0,1000,true),aptitude_score:requiredNumber(s.Aptitude_Score,'Aptitude score',0,100),communication_score:requiredNumber(s.Communication_Score,'Communication score',0,10),technical_skills_count:recordedCount(s.Technical_Skills,'Technical skills',50),projects_count:recordedCount(s.Projects,'Projects',50),internships_count:recordedCount(s.Internships,'Internships',20),certifications_count:recordedCount(s.Certifications,'Certifications',50)};}
function readinessError(res:express.Response,error:any){if(error instanceof ReadinessValidationError)return res.status(422).json({error:error.message});return res.status(503).json({error:'Local prototype inference is unavailable.'});}
app.post('/api/ai/readiness',async(req,res)=>{const user=requireAuth(req,res);if(!user)return;if(user.role==='recruiter')return res.status(403).json({error:'Not available for recruiter accounts.'});try{const db=readDb();const sid=String(req.body?.studentId||user.studentId||'');const student=db.students.find(s=>s.tenantId===user.tenantId&&String(s.Student_ID).toUpperCase()===sid.toUpperCase());if(!student||!canSeeStudent(user,student))return res.status(404).json({error:'Student not found'});const result=await runPython({action:'readiness',features:studentFeaturePayload(student)});res.json({student_id:student.Student_ID,...result});}catch(e:any){return readinessError(res,e);}});
app.post('/api/ai/prompt',async(req,res)=>{const user=requireAuth(req,res);if(!user)return;if(user.role==='recruiter')return res.status(403).json({error:'Not available for recruiter accounts.'});try{const db=readDb();const sid=String(req.body?.studentId||user.studentId||'');const student=db.students.find(s=>s.tenantId===user.tenantId&&String(s.Student_ID).toUpperCase()===sid.toUpperCase());if(!student||!canSeeStudent(user,student))return res.status(404).json({error:'Student not found'});const ml=await runPython({action:'readiness',features:studentFeaturePayload(student)});const result=generateLocalGuidance(student,ml);res.json({provider:'local',summary:result.summary,guidance:result.guidance,localModel:ml});}catch(e:any){return readinessError(res,e);}});
app.post('/api/ai/coach', async (req, res) => {
  const user = requireAuth(req, res);

  if (!user) return;

  try {
    const db = readDb();

    const sid = String(
      req.body?.studentId || user.studentId || ''
    );

    const student = db.students.find(
      s =>
        s.tenantId === user.tenantId &&
        String(s.Student_ID).toUpperCase() === sid.toUpperCase()
    );

    if (!student || !canSeeStudent(user, student)) {
      return res.status(404).json({
        error: 'Student not found'
      });
    }

    let modelResult:any = null;
    let inferenceUnavailable:string|undefined;
    try {
      const features = studentFeaturePayload(student);
      modelResult = await runPython({ action: 'readiness', features });
    } catch (error:any) {
      if (error instanceof ReadinessValidationError &&
          (student.isProfileCompleted !== true || /missing|not recorded/i.test(error.message))) {
        inferenceUnavailable = error.message;
      } else {
        throw error;
      }
    }

    const result = generateLocalGuidance(student, modelResult || {});

    const run = {
      id: id('guidance'),
      tenantId: user.tenantId,
      createdAt: new Date().toISOString(),
      studentId: student.Student_ID,
      localModel: modelResult,
      inferenceUnavailable,
      guidance: result.guidance,
      summary: result.summary,
      provider: 'local'
    };

    db.aiRuns.push(run);
    writeDb(db);

    return res.json({
      provider: 'local',
      student_id: student.Student_ID,
      summary: result.summary,
      guidance: result.guidance,
      localModel: modelResult,
      inference: modelResult ? { available: true } : { available: false, reason: inferenceUnavailable },
      runId: run.id
    });

  } catch (error) {
    console.error('Local prototype guidance generation failed:', error);
    return readinessError(res,error);
  }
});
app.get('/api/ai/runs/:studentId',(req,res)=>{const user=requireAuth(req,res);if(!user)return;const db=readDb();const sid=req.params.studentId;const student=db.students.find(s=>s.tenantId===user.tenantId&&String(s.Student_ID).toUpperCase()===sid.toUpperCase());if(!student||!canSeeStudent(user,student))return res.status(404).json({error:'Student not found'});res.json(tenantRows(db.aiRuns,user).filter(x=>String(x.studentId).toUpperCase()===String(student.Student_ID).toUpperCase()).slice(-20).reverse());});

app.use('/api',(req,res)=>res.status(404).json({error:'API resource not found'}));
// Keep parser and unexpected failures in the API's JSON contract without exposing stack traces.
app.use((error:any,_req:express.Request,res:express.Response,_next:express.NextFunction)=>{
  if (error?.type === 'entity.parse.failed') return res.status(400).json({error:'Malformed JSON request body'});
  if (error?.type === 'entity.too.large') return res.status(413).json({error:'Request body exceeds the allowed size.'});
  console.error('Unhandled API error:', error);
  return res.status(500).json({error:'Internal server error'});
});

const dist=path.resolve(ROOT,'..','dist');if(fs.existsSync(dist)){app.use(express.static(dist));app.get('*',(req,res,next)=>req.path.startsWith('/api/')?next():res.sendFile(path.join(dist,'index.html')));}
const port=Number(process.env.PORT||4000);
for (const signal of ['SIGINT','SIGTERM'] as const) process.once(signal,()=>{
  void pendingWrites.then(()=>closeDatabase()).catch(()=>undefined).finally(()=>process.exit(0));
});
async function startServer() {
  try {
    await initializeDatabase();
    dbState = { ...emptyDb(), ...(await loadSnapshot()) };
    dbInitialized = true;
    app.listen(port,()=>console.log(`ARYA backend running at http://localhost:${port} (MySQL)`));
  } catch (error: any) {
    console.error(`Could not initialize the ARYA MySQL database: ${error.message}`);
    process.exitCode = 1;
    await closeDatabase();
  }
}
void startServer();

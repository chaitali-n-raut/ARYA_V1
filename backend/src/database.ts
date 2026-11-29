import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql, { Pool, RowDataPacket } from 'mysql2/promise';

export type DatabaseSnapshot = {
  tenants: any[]; users: any[]; students: any[]; drives: any[]; applications: any[];
  notifications: any[]; notificationReads: any[]; aiRuns: any[]; importBatches: any[]; sessions: any[]; shortlists: any[];
  opportunities: any[]; opportunityDocuments: any[]; opportunityReviews: any[]; opportunityNotes: any[]; opportunityPublications: any[];
};

let pool: Pool | undefined;
const schemaPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../sql/schema.sql');

function getPool(): Pool {
  if (pool) return pool;
  const host = process.env.MYSQL_HOST;
  const database = process.env.MYSQL_DATABASE;
  if (!host || !database || !process.env.MYSQL_USER) {
    throw new Error('Configure MYSQL_HOST, MYSQL_DATABASE, MYSQL_USER, and MYSQL_PASSWORD in the root .env file.');
  }
  pool = mysql.createPool({
    host, port: Number(process.env.MYSQL_PORT || 3306), database,
    user: process.env.MYSQL_USER, password: process.env.MYSQL_PASSWORD || '',
    waitForConnections: true, connectionLimit: Number(process.env.MYSQL_CONNECTION_LIMIT || 10),
    queueLimit: 0, charset: 'utf8mb4', decimalNumbers: true,
    enableKeepAlive: true, keepAliveInitialDelay: 0
  });
  return pool;
}

export async function initializeDatabase(): Promise<void> {
  const db = getPool();
  await db.query('SELECT 1');
  const sql = fs.readFileSync(schemaPath, 'utf8');
  for (const statement of sql.split(';').map(x => x.trim()).filter(Boolean)) await db.query(statement);
}

function jsonValue(value: unknown): any {
  if (typeof value === 'string') return JSON.parse(value);
  return value;
}

export function hydrateOpportunityDocument(payload: unknown, row: Record<string, any>): any {
  return { ...jsonValue(payload), fileName: row.file_name, mimeType: row.mime_type, fileSize: Number(row.file_size), classification: row.classification, uploadedAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at };
}

async function rows(table: string): Promise<any[]> {
  const [result] = await getPool().query<RowDataPacket[]>(`SELECT payload FROM \`${table}\``);
  return result.map(row => jsonValue(row.payload));
}

async function opportunityDocumentRows(): Promise<any[]> {
  const [result] = await getPool().query<RowDataPacket[]>('SELECT payload, file_name, mime_type, file_size, classification, created_at FROM opportunity_documents');
  return result.map(row => hydrateOpportunityDocument(row.payload, row));
}

export async function loadSnapshot(): Promise<DatabaseSnapshot> {
  const [tenants, users, students, drives, applications, notifications, notificationReads, aiRuns, importBatches, sessions, shortlists, opportunities, opportunityDocuments, opportunityReviews, opportunityNotes, opportunityPublications] = await Promise.all([
    rows('institutions'), rows('users'), rows('students'), rows('drives'), rows('applications'),
    rows('notifications'), rows('notification_reads'), rows('ai_runs'), rows('import_batches'), rows('sessions'), rows('shortlists'),
    rows('opportunities'), opportunityDocumentRows(), rows('opportunity_reviews'), rows('opportunity_internal_notes'), rows('opportunity_publications')
  ]);
  for (const student of students) {
    const related = async (table: string, orderBy = 'position') => {
      const [result] = await getPool().execute<RowDataPacket[]>(`SELECT * FROM \`${table}\` WHERE tenant_id=? AND student_id=? ORDER BY \`${orderBy}\``, [student.tenantId, student.Student_ID]);
      return result;
    };
    // Child tables are canonical relational records; payload arrays keep legacy API shape.
    const [skills, projects, internships, certifications, grades, resumes, notes] = await Promise.all([
      related('student_skills'), related('student_projects'), related('student_internships'), related('student_certifications'),
      related('semester_grades', 'semester'), getPool().execute<RowDataPacket[]>('SELECT payload FROM resumes WHERE tenant_id=? AND student_id=?', [student.tenantId, student.Student_ID]).then(([r]) => r), related('mentorship_records')
    ]);
    if (skills.length) student.Technical_Skills = skills.map((x: any) => x.skill);
    if (projects.length) student.Projects = projects.map((x: any) => x.project);
    if (internships.length) student.Internships = internships.map((x: any) => x.internship);
    if (certifications.length) student.Certifications = certifications.map((x: any) => x.certification);
    if (grades.length) student.Semester_Grades = grades.map((x: any) => ({ semester: x.semester, sgpa: Number(x.sgpa) }));
    if (resumes.length) student.Resumes = resumes.map((x: any) => jsonValue(x.payload));
    if (notes.length) student.Mentorship_Notes = notes.map((x: any) => x.note);
  }
  return { tenants, users, students, drives, applications, notifications, notificationReads, aiRuns, importBatches, sessions, shortlists, opportunities, opportunityDocuments, opportunityReviews, opportunityNotes, opportunityPublications };
}

function dateValue(value: unknown): Date | null {
  if (!value) return null;
  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date;
}

const DELETE_ORDER = ['opportunity_documents','opportunity_reviews','opportunity_internal_notes','opportunity_rounds','opportunity_publications','opportunities','shortlists','sessions','ai_runs','applications','notification_reads','notifications','import_batches','student_skills','student_projects','student_internships','student_certifications','semester_grades','resumes','mentorship_records','drives','students','users','institutions'];

export async function replaceSnapshot(snapshot: DatabaseSnapshot): Promise<void> {
  const connection = await getPool().getConnection();
  try {
    await connection.beginTransaction();
    for (const table of DELETE_ORDER) await connection.query(`DELETE FROM \`${table}\``);
    const add = async (table: string, columns: string[], values: any[][]) => {
      if (!values.length) return;
      const row = `(${columns.map(() => '?').join(',')})`;
      const query = `INSERT INTO \`${table}\` (${columns.map(c => `\`${c}\``).join(',')}) VALUES `;
      for (let offset = 0; offset < values.length; offset += 200) {
        const batch = values.slice(offset, offset + 200);
        await connection.query(`${query}${batch.map(() => row).join(',')}`, batch.flat());
      }
    };
    await add('institutions',['id','name','college_code','slug','status','payload'],snapshot.tenants.map(x=>[x.id,x.name,x.collegeCode,x.slug,x.status,JSON.stringify(x)]));
    await add('users',['id','tenant_id','email','role','student_id','payload'],snapshot.users.map(x=>[x.id,x.tenantId,x.email,x.role,x.studentId||null,JSON.stringify(x)]));
    await add('opportunities',['id','tenant_id','recruiter_id','status','created_at','updated_at','payload'],snapshot.opportunities.map(x=>[x.id,x.tenantId,x.recruiterId,x.status,dateValue(x.createdAt),dateValue(x.updatedAt),JSON.stringify(x)]));
    await add('opportunity_rounds',['id','opportunity_id','tenant_id','position','payload'],snapshot.opportunities.flatMap(o=>(o.selectionRounds||[]).map((round:any,position:number)=>[`${o.id}:round:${position}`,o.id,o.tenantId,position,JSON.stringify(round)])));
    await add('opportunity_documents',['id','opportunity_id','tenant_id','recruiter_id','file_name','mime_type','file_size','classification','storage_key','created_at','payload'],snapshot.opportunityDocuments.map(x=>[x.id,x.opportunityId,x.tenantId,x.recruiterId,x.fileName,x.mimeType,x.fileSize,x.classification,x.storageKey,dateValue(x.uploadedAt),JSON.stringify(x)]));
    await add('opportunity_reviews',['id','opportunity_id','tenant_id','officer_id','previous_status','new_status','created_at','payload'],snapshot.opportunityReviews.map(x=>[x.id,x.opportunityId,x.tenantId,x.officerId,x.previousStatus||'',x.newStatus,dateValue(x.createdAt),JSON.stringify(x)]));
    await add('opportunity_internal_notes',['id','opportunity_id','tenant_id','officer_id','created_at','payload'],snapshot.opportunityNotes.map(x=>[x.id,x.opportunityId,x.tenantId,x.officerId,dateValue(x.createdAt),JSON.stringify(x)]));
    await add('opportunity_publications',['id','opportunity_id','tenant_id','audience','published_at','active','payload'],snapshot.opportunityPublications.map(x=>[x.id,x.opportunityId,x.tenantId,x.audience,dateValue(x.publishedAt),x.active!==false,JSON.stringify(x)]));
    await add('students',['tenant_id','student_id','email','branch','graduation_year','cgpa','payload'],snapshot.students.map(x=>[x.tenantId,x.Student_ID,x.Email||'',x.Branch||'',x.Graduation_Year||null,Number(x.CGPA||0),JSON.stringify(x)]));
    for (const [table, field, column] of [['student_skills','Technical_Skills','skill'],['student_projects','Projects','project'],['student_internships','Internships','internship'],['student_certifications','Certifications','certification']] as const) {
      const values = snapshot.students.flatMap(s => (Array.isArray(s[field]) ? s[field] : []).map((value: string, position: number) => [s.tenantId,s.Student_ID,position,String(value)]));
      await add(table,['tenant_id','student_id','position',column],values);
    }
    await add('semester_grades',['tenant_id','student_id','semester','sgpa'],snapshot.students.flatMap(s=>(s.Semester_Grades||[]).map((x:any)=>[s.tenantId,s.Student_ID,x.semester,x.sgpa])));
    await add('resumes',['tenant_id','student_id','resume_id','storage_key','payload'],snapshot.students.flatMap(s=>(Array.isArray(s.Resumes)?s.Resumes:[]).map((x:any)=>[s.tenantId,s.Student_ID,x.resumeId,x.storageKey,JSON.stringify(x)])));
    await add('mentorship_records',['tenant_id','student_id','position','note'],snapshot.students.flatMap(s=>(s.Mentorship_Notes||[]).map((note:string,position:number)=>[s.tenantId,s.Student_ID,position,note])));
    await add('drives',['id','tenant_id','company_name','status','published','payload'],snapshot.drives.map(x=>[x.id,x.tenantId,x.companyName||'',x.status||'Active',x.published!==false,JSON.stringify(x)]));
    await add('applications',['id','tenant_id','drive_id','student_id','status','applied_at','payload'],snapshot.applications.map(x=>[x.id,x.tenantId,x.driveId,x.studentId,x.status||'Applied',dateValue(x.appliedAt),JSON.stringify(x)]));
    await add('notifications',['id','tenant_id','student_id','type','created_at','payload'],snapshot.notifications.map(x=>[x.id,x.tenantId,x.studentId||null,x.type||null,dateValue(x.timestamp),JSON.stringify(x)]));
    await add('notification_reads',['notification_id','user_id','read_at','payload'],snapshot.notificationReads.map(x=>[x.notificationId,x.userId,dateValue(x.readAt)||new Date(),JSON.stringify(x)]));
    await add('ai_runs',['id','tenant_id','student_id','created_at','payload'],snapshot.aiRuns.map(x=>[x.id,x.tenantId,x.studentId,dateValue(x.createdAt),JSON.stringify(x)]));
    await add('import_batches',['id','tenant_id','uploaded_at','payload'],snapshot.importBatches.map(x=>[x.id,x.tenantId,dateValue(x.uploadedAt),JSON.stringify(x)]));
    await add('sessions',['token','user_id','expires_at','payload'],snapshot.sessions.map(x=>[x.token,x.userId,x.expiresAt,JSON.stringify(x)]));
    await add('shortlists',['id','tenant_id','recruiter_id','drive_id','student_id','payload'],snapshot.shortlists.map(x=>[x.id||`${x.recruiterId}:${x.driveId}:${x.studentId}`,x.tenantId,x.recruiterId,x.driveId,x.studentId,JSON.stringify(x)]));
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally { connection.release(); }
}

export async function closeDatabase(): Promise<void> { if (pool) { await pool.end(); pool = undefined; } }

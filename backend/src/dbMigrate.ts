import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';
import { closeDatabase, initializeDatabase, loadSnapshot, replaceSnapshot } from './database';

const root = path.resolve(process.cwd());
dotenv.config({ path: path.join(root, '.env') });
const source = path.join(root, 'backend', 'data', 'db.json');

async function main() {
  if (!fs.existsSync(source)) throw new Error(`JSON source not found: ${source}`);
  const existing = JSON.parse(fs.readFileSync(source, 'utf8'));
  await initializeDatabase();
  const current = await loadSnapshot();
  if (Object.values(current).some(rows => rows.length > 0)) {
    throw new Error('MySQL already contains data. Migration stopped without changing it. Use an empty database or export and merge data intentionally.');
  }
  const snapshot = {
    tenants: existing.tenants || [], users: existing.users || [], students: existing.students || [],
    drives: existing.drives || [], applications: existing.applications || [], notifications: existing.notifications || [], notificationReads: [],
    aiRuns: existing.aiRuns || [], importBatches: existing.importBatches || [], sessions: existing.sessions || [],
    shortlists: existing.shortlists || [],
    opportunities: existing.opportunities || [], opportunityDocuments: existing.opportunityDocuments || [],
    opportunityReviews: existing.opportunityReviews || [], opportunityNotes: existing.opportunityNotes || [], opportunityPublications: existing.opportunityPublications || []
  };
  await replaceSnapshot(snapshot);
  console.log(`Migrated ${snapshot.tenants.length} institutions, ${snapshot.users.length} users, ${snapshot.students.length} students, ${snapshot.drives.length} drives, ${snapshot.applications.length} applications, and ${snapshot.aiRuns.length} coaching runs.`);
  console.log(`Original JSON remains unchanged at ${source}`);
}

main().catch(error => { console.error(`Database migration failed: ${error.message}`); process.exitCode = 1; }).finally(closeDatabase);

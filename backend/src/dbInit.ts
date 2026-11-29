import dotenv from 'dotenv';
import path from 'node:path';
import { closeDatabase, initializeDatabase } from './database';
dotenv.config({ path: path.resolve(process.cwd(), '.env') });
initializeDatabase().then(() => console.log('ARYA MySQL schema is ready.'))
  .catch(error => { console.error(`MySQL schema initialization failed: ${error.message}`); process.exitCode = 1; })
  .finally(closeDatabase);

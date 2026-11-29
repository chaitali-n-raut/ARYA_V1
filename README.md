# ARYA AI TalentLink

ARYA AI (Academic Readiness & Youth Analytics AI) is a tenant-aware student readiness prototype. The frontend and backend use the existing authenticated full-stack architecture; ML inference and coaching run locally.

**The current ML model is trained on synthetic/demo records only.** It does not predict verified real-world placements and has not been validated on institutional outcomes. See [ML_DATASET_CARD.md](ML_DATASET_CARD.md), [ML_SCHEMA_PROPOSAL.md](ML_SCHEMA_PROPOSAL.md), and [README_FULLSTACK.md](README_FULLSTACK.md) before running the prototype.

## Recruiter placement opportunities

Recruiters can save drafts, submit structured placement opportunities and upload supporting PDFs. T&P officers review submissions, keep private internal notes, approve or request changes, and publish an explicitly selected set of fields to students and/or faculty. Student and faculty endpoints return audience-specific projections; they do not return recruiter contact fields, internal notes, or document storage paths. Documents are stored under `backend/data/opportunity-documents`, outside the static frontend, with authenticated downloads. Set `OPPORTUNITY_MAX_PDF_BYTES` in the root `.env` to configure the upload limit (default 10 MiB, capped at 25 MiB).

The opportunity tables are created by the idempotent `npm run db:init` command. It executes `CREATE TABLE IF NOT EXISTS` schema statements and does not migrate or delete existing records. Run that command after configuring MySQL, then start the app with `npm run dev`. Do not use `npm run db:migrate` to initialize this feature.

### Local Windows run

```powershell
Set-Location 'D:\My Frontend Projects\ARYA_fixed\arya-talentlink-ml-final'
npm install
# Configure the root .env with MYSQL_HOST, MYSQL_PORT, MYSQL_DATABASE, MYSQL_USER and MYSQL_PASSWORD.
npm run db:init
npm run dev
```

Manual workflow: sign in as a recruiter, create and submit a real opportunity for T&P review; sign in as a T&P officer in the same institution, review it, select student/faculty audiences and fields, then publish. Sign in as a student or faculty member in that institution to verify only the selected audience projection is visible. Do not use real confidential documents in a development environment.

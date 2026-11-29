# ARYA AI TalentLink

ARYA AI (Academic Readiness & Youth Analytics AI) is a full-stack placement-readiness application with a React/TypeScript/Vite frontend, Express/TypeScript backend, local Python ML pipeline, and MySQL persistence. The previous JSON records remain available at `backend/data/db.json` and `backend/data/db.json.pre-mysql-backup.json` as migration source and backup.

## ML status and data ethics

The old Kaggle-style dataset remains in `ml/data/student_placement_train.csv` and `student_placement_test.csv` as diagnostic evidence. It had chance-level predictive results; it is not the model's current training source. The current prototype model uses `arya_synthetic_placement_train.csv` and a separate generated test dataset. Both are explicitly synthetic/demo data with opaque synthetic record IDs and no personal information. Their target is a noisy synthetic placement propensity draw, not a real student's or institution's placement outcome. Metrics validate the pipeline against its own stated synthetic generator only. Real institutional validation is future work and is required before any deployment claim.

The compact model schema follows the declared ARYA profile: CGPA, attendance, backlogs, recorded solved-problem count, aptitude, communication, and counts of skills/projects/internships/certifications. Details and exclusions are in [ML_SCHEMA_PROPOSAL.md](ML_SCHEMA_PROPOSAL.md). Inference rejects incomplete profiles, absent required values, and out-of-range values instead of silently supplying fabricated feature values.

## Architecture and access control

The frontend uses `VITE_API_URL` and credentialed requests. Authentication uses an HttpOnly session cookie and MySQL session records; passwords are scrypt hashed. Institution tenants remain isolated. Student access is checked against tenant and student identity. Readiness/coaching uses local Python inference and deterministic profile-based guidance; no Gemini/OpenAI service is required. Repeated API writes are serialized into MySQL transactions to preserve the existing endpoint contracts.

The schema in `backend/sql/schema.sql` stores institutions, users (including faculty and recruiter roles), student profiles, drives, applications, notifications, per-user notification reads, coaching runs, import batches, sessions, and recruiter shortlists. Skills, projects, internships, certifications, semester grades, resumes, and mentorship notes have student-linked relational tables. Announcements use the existing notification entity and type field rather than a duplicate table.

## Resume extraction and student confirmation

Resume uploads are parsed in the Express service (`backend/src/resumeParser.ts`) and enriched by the section parser in `backend/src/resumeIntelligence.ts`. PDF text and DOCX table/list text are supported directly. Legacy DOC requires a configured `ANTIWORD_CMD`; scanned PDFs need both `PDFTOPPM_CMD` (Poppler) and `TESSERACT_CMD`. If OCR or extraction is unavailable, the original upload is retained and the response contains a warning; profile fields are not silently filled.

Parsed fields include supporting text, source section, confidence and extraction method when available. Project and internship descriptions are drafts: local fallback summaries are explicitly labeled as rule-based, and students can edit, accept or reject them in the resume review dialog before saving. Missing aptitude and communication scores are never inferred from resume text. Existing manual profile values and list entries are preserved unless a student selects a replacement/merge in the review flow. Structured resume metadata is stored additively in the existing student JSON payload; no schema migration is needed.

Optional Gemini description generation is off by default. To enable it, set `RESUME_GENERATION_ENABLED=true` and `GEMINI_API_KEY` in the root `.env`. The default model is `gemini-3.8-flash`; optionally set `RESUME_GEMINI_MODEL` to override it. The service sends project/internship titles, technologies and selected source facts only; contact and academic fields are excluded. Generated text is still a student-reviewed draft, not verified evidence. This integration summarizes section-parser facts; it does not independently verify resume claims or replace human review.

## Run locally

Prerequisites: Node.js, npm, Python 3, and a running MySQL server.

```bash
npm install
python -m pip install -r ml/requirements.txt
```

Create a database and a least-privilege local account from PowerShell (replace the password placeholder with a strong local password):

```powershell
mysql -u root -p -e "CREATE DATABASE arya_talentlink CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci; CREATE USER 'arya_app'@'localhost' IDENTIFIED BY 'YOUR_STRONG_PASSWORD'; GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, REFERENCES ON arya_talentlink.* TO 'arya_app'@'localhost';"
Copy-Item .env.example .env
```

Set `MYSQL_PASSWORD` in `.env`, then initialize the schema and migrate existing JSON records. Migration refuses to run if MySQL already contains records; the JSON source and backup remain unchanged.

```powershell
npm run db:init
npm run db:migrate
```

The generator is reproducible. Validation checks schema, ranges, duplicate IDs/records, PII-like fields/values, target distribution, basic associations, train/test compatibility, and simple leakage indicators. Training compares Logistic Regression, Random Forest, Extra Trees, and Gradient Boosting with stratified CV; XGBoost is optional if installed. It selects by mean CV ROC-AUC with PR-AUC tie-break, chooses the operating threshold from training-only out-of-fold probabilities, fits the selected complete preprocessing/model pipeline, and evaluates once on the separate synthetic test CSV. Results are generated in `ml/models/training_metrics.json`.

Inference accepts JSON from stdin with every feature listed in the metrics metadata. For an example, see the valid payload in `ML_DATASET_CARD.md`. Invalid or missing values are rejected.

Start everything (API on port 4000 + frontend on port 3000) with one command:

```bash
npm run dev
```

`npm run backend` starts only the API and `npm run dev:frontend` only the website. In development the frontend calls `/api/...` on its own address and Vite forwards it to the backend, so no `VITE_API_URL` is needed (set it only when the API is hosted elsewhere). The backend reads database settings from the repository root `.env`.

### Troubleshooting: "Failed to fetch" / "Cannot reach the ARYA backend server"

The website cannot reach the API. Check that MySQL is running, `.env` has the right settings, and the terminal running `npm run dev` shows `ARYA backend running at http://localhost:4000 (MySQL)`. If another program already uses port 3000 or 4000, stop it first.

## Checks

```bash
python -m py_compile ml/generate_synthetic_data.py ml/validate_dataset.py ml/train.py ml/predict.py
python -m unittest discover -s ml/tests -v
node --import tsx --test backend/src/guidanceEngine.test.ts
npm run lint
npm run build
```

Read [ML_DATASET_CARD.md](ML_DATASET_CARD.md) and [ML_IMPROVEMENT_REPORT.md](ML_IMPROVEMENT_REPORT.md) for source history, generated metrics, limitations, and the real-data validation plan.

## Roles, sign-in and recruiter access

- **Who can sign in:** only accounts that exist on the server. Students and faculty register with their institution's College Code; recruiters can register from the Recruiter sign-in window with an existing institution's College Code; the T&P officer registers the institution.
- **Recruiter accounts** are associated with the institution resolved from College Code and visible only to that institution's T&P office. T&P can review recruiter contact and company details, issue accounts, choose drive access, disable, re-enable, reset passwords, or delete accounts. Disabling or resetting signs the recruiter out immediately. Recruiters can view and update their own permitted profile fields.
- **Recruiter placement access is read-only.** Recruiters see only their assigned (published) drives and students who are *eligible for those drives*, without e-mail, phone, mentor notes or grades. They can update only their own approved profile fields and shortlist eligible students. Shortlists are saved on the server and visible to the T&P office. The server refuses all other recruiter API calls.
- **Eligible students:** T&P portal -> drive card -> *View Eligible Students* lists everyone who meets the drive's CGPA, backlog, branch and graduation-year rules (with applied / not-applied status and CSV export). Branch names are compared by a normalised key, so "Computer Science and Engineering" and "Computer Science & Engineering" match.
- **Sign-in protection:** 5 wrong passwords for an e-mail lock sign-in for 10 minutes; disabled accounts cannot sign in; `/api/health` no longer reveals record counts.
- **Verify it yourself:** start the backend, then run `node scripts/verify-recruiter-flow.mjs` (45 checks).

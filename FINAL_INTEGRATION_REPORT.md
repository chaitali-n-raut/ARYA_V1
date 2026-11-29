# ARYA AI Final Backend and Integration Audit

## Scope and architecture tested

This audit kept the existing React/Vite frontend, Express/TypeScript backend, Python inference script, Extra Trees artifact, tenant-scoped server-side JSON datastore, and session-cookie authentication. No ML training, model tuning, threshold change, or dataset generation was performed. Integration tests used temporary QA tenants/accounts and explicitly temporary fixture records; `backend/data/db.json` was restored from its pre-test backup. The datastore is empty after the run.

**The current ML model is trained on synthetic demonstration data. Its reported metrics validate the prototype pipeline against the synthetic data-generation assumptions and do not establish real-world placement prediction performance.**

The reported metrics remain synthetic demo metrics for `arya-synthetic-demo-2026.10-v1`: ROC-AUC 0.7354, PR-AUC 0.6348, precision 0.5341, recall 0.7793, and F1 0.6338. This is not production validation or a claim of real-world placement accuracy.

## Results

| Area | Result | Evidence / limitation |
|---|---|---|
| Authentication | Pass | Tested institution registration, unique `ARYA-XXXXXX` college codes, valid/invalid code handling, student/faculty registration, login, logout, `/api/auth/me`, 401 behavior, scrypt password hashes, server-side sessions, and `HttpOnly` cookies. |
| Tenant and role isolation | Pass | Tested cross-tenant student/readiness/coach 404s, student self-only reads, student/faculty role restrictions, and faculty access limited to assigned mentees. T&P access remained institution-scoped. |
| Student profile → ML | Pass | Completed profile mapped to the fixed 10-feature schema and returned a finite probability, prediction, threshold, and model version. Incomplete data returned 422 from readiness; invalid CGPA, attendance, backlog, aptitude, and communication values each returned 422. No substitute feature values were introduced. |
| ML → guidance | Pass | Coach returned local provider metadata and the model result for complete profiles. Five profile scenarios were exercised: strong, weak academics, active backlog, weak coding/projects/experience, and incomplete. Guidance was deterministic, sorted with active backlog as Critical, and did not fabricate completed activities. Incomplete registration defaults are treated as unknown; coach reports `not_recorded` guidance and explicitly marks inference unavailable. |
| Placement flow | Pass for API path | T&P created/published a temporary drive; it was visible only to the owning institution. Eligible application succeeded, duplicate application returned 409, ineligible application was rejected by the server with 403, and T&P/assigned faculty/student application visibility was checked. The frontend applies the same eligibility criteria locally. |
| Recruiter flow | Partial | Existing role can read tenant-scoped candidate data and the frontend ranks candidates locally using eligibility, skills, projects, and coding activity. No recruiter self-registration/provisioning flow or dedicated recruiter API exists; recruiter self-registration correctly returns 403. Shortlisting is held only in component state and is not persisted. Certification count is not used by the ranking function. Full recruiter onboarding, shortlist persistence, and browser-level candidate ranking were not verified. |
| Error handling | Pass for exercised statuses | Verified 400 malformed JSON, 401 unauthenticated, 403 role/ineligible, 404 missing/inaccessible, 422 profile validation, and 500 unexpected error. Responses were JSON and the induced 500 did not expose a stack or local path. Python/model-unavailable 503 was not induced because that would require changing the model artifact/runtime state. |
| Frontend/API integration | Build and source audit pass | `apiClient` uses `VITE_API_URL` and `credentials: include`; app bootstrap hydrates authenticated student/placement data from the backend; readiness/coach display returned model data and synthetic disclaimer. Authentication, student, faculty, T&P, and recruiter components were inspected. Browser automation was not run, so interactive loading/error behavior was not verified in a browser. |
| Local data cleanup | Pass | All controlled account/profile/drive/application data was removed by restoring the exact pre-test JSON datastore. Health passed after restoration and confirmed the model artifact is present. |

## Changes made

- `backend/src/server.ts`: inference failures now return a generic 503 without Python exception details; unknown API routes return JSON 404; malformed JSON and unexpected server errors use a safe JSON error handler. Faculty student and application reads are restricted to assigned mentees. The application API now enforces deadline and the same CGPA/backlog/branch/graduation eligibility gates as the UI, so eligibility cannot be bypassed by a direct request.
- `backend/src/guidanceEngine.ts`: a profile explicitly marked incomplete no longer interprets registration-time zero and empty defaults as assessed results; those dimensions are reported as `not_recorded`.
- `backend/src/guidanceEngine.test.ts`: added a regression test for incomplete-profile defaults.
- `FINAL_INTEGRATION_REPORT.md`: this audit record.

No model, model metrics, feature schema, training data, or synthetic data files were changed.

## Tests executed

**Passed:**

- API integration assertions: 42 passed across health, auth/session, college codes, tenant/role isolation, profile-to-ML inference, numeric and list-count validation, five coach scenarios, drive visibility, eligibility, applications, duplicate prevention, and logout.
- Unexpected-error response check: generic JSON 500 with no stack/path.
- Python syntax compilation for generator, validator, trainer, predictor, and predictor tests.
- Python inference unit suite: 3 passed.
- Guidance Node test suite: 3 passed.
- `npm run ml:validate`: passed; synthetic train/test schemas compatible, no duplicate rows/IDs, ranges valid, no leakage checks failed.
- `npm run lint`: passed (`tsc --noEmit`).
- `npm run build`: passed.

**Failed:**

- No final test failed. The first placement-flow attempt had a fixture setup error because the second T&P account was not logged in. The test was corrected and rerun; the complete controlled API assertion run passed.

**Not executed:**

- No browser automation or end-to-end UI interaction test.
- No standalone recruiter workflow test because the current project does not expose recruiter account provisioning or persisted shortlist APIs.
- No deliberate Python/model-unavailable 503 test.

## Remaining limitations

1. Synthetic metrics only demonstrate recovery of the disclosed synthetic label mechanism. Obtain verified, authorized institutional outcome data and perform temporal/institution-aware validation before considering real placement predictions.
2. Recruiter accounts require out-of-band provisioning; shortlist selections are not saved, and candidate ranking does not use certifications. Treat recruiter functionality as a prototype UI rather than an integrated recruiter workflow.
3. Browser-level behavior and interactive loading/error states remain unverified.
4. Vite build passes with existing warnings for `__dirname` in the Vite config and a JavaScript bundle larger than 500 kB.
5. There is no separate ML HTTP service. The Express backend invokes local `ml/predict.py` for readiness and coaching requests.

## Run the complete local prototype

From the project root, install frontend/backend packages and Python dependencies if needed:

```powershell
npm install
python -m pip install -r ml/requirements.txt
```

Start backend and frontend together:

```powershell
npm run dev:full
```

Or start them in separate terminals:

```powershell
npm run backend
npm run dev
```

The backend defaults to `http://localhost:4000`; the frontend defaults to `http://localhost:3000`. Set `VITE_API_URL` for a non-default backend URL and `FRONTEND_ORIGIN` for a non-default frontend origin. The backend starts the local Python predictor per inference request; ensure the checked-in/current artifact `ml/models/arya_placement_model.joblib`, its `training_metrics.json`, and the Python dependencies are present. Set `ML_PYTHON` if the Python executable is not named `python`. No ML service process, retraining, or dataset generation is needed to run inference.

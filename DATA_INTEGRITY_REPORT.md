# Data Integrity and Profile Completeness Report

## Audit findings

- `StudentAnalytics` previously synthesized eight semester values from overall CGPA when no semester records existed. The JSON datastore profiles inspected during the audit had empty semester-grade lists; the displayed progression was therefore a UI fallback, not recorded academic history.
- Student registration initializes a profile shell and several empty/default fields. Registration itself remains focused on account and institution identity. Mentor/faculty assignment is handled separately by the institutional workflow and is not academic semester data.
- The existing resume flow stored a flag and filename but did not persist the uploaded file. It also attempted to read binary documents as text and included a fictional sample resume. There was no actual document parsing service.
- Existing project, certification, internship, coding, and assessment data continues to come from the stored student profile. Fields are not inferred from resume files.

## Changes made

- Removed the generated semester progression. **Semester-wise SGPA is displayed only when actual semester records exist.** With no records, the page says that semester-wise SGPA has not been recorded.
- Added validation and normalization for sparse semester records. A record uses `{ semester, sgpa }`; semesters must be integer values 1–12, SGPA must be 0–10, and duplicate semester numbers are rejected. Legacy `sem: "Sem N"` rows are normalized when saved/read. Missing semester numbers are not generated.
- Added `Current_Semester` and a profile editor for branch/department, current year/semester, and entered semester SGPA records.
- Added a profile completion indicator with eight equally weighted sections: academic information, skills, projects, certifications, internships, coding activity, aptitude/communication assessments, and resume. The percentage is `round(complete sections / 8 * 100)`. A section counts only when its required stored evidence is present; a missing section is labeled “Not recorded.” This is a completeness indicator, not a readiness or quality score.
- The analytics page now shows only evidence-backed academic and placement dimensions. Missing dimensions display “Not enough data”; recorded semester rows appear without extrapolating missing semesters. Profile dimensions, preparation breakdown, and synthetic ML estimate are labeled as separate concepts.
- Added private local resume file storage through authenticated student-owned routes. PDF, TXT, and DOCX uploads are limited to 5 MB; filename, upload date, and actual storage reference are returned. The upload/download API was exercised with a PDF-signature storage fixture. Uploaded documents are not parsed, and the interface says so. No uploaded filename is treated as evidence of extracted skills or experience.
- Removed the fictional sample resume and the behavior that marked pasted resume text as an uploaded file. Existing plain-text heuristic suggestions remain suggestions for student review; they do not overwrite registered identity fields or claim document parsing.
- Existing JSON student, drive, and application records were preserved. No production-like profile records were deleted or converted. Temporary API-test data was restored after the test run.

## Profile and data model

The profile continues to support the existing fields for CGPA, attendance, backlogs, branch/department, year, graduation year, coding activity, skills, projects, certifications, internships, and assessments. Semester rows are sparse. Mentor assignment remains separate from academic data.

Resume metadata adds upload timestamp and an opaque storage key alongside the existing upload flag and filename. Files are stored under the backend's local data directory, partitioned by tenant. This is prototype local storage, not cloud storage.

Projects, certifications, and internships remain in the existing profile representation; this change does not invent structured issuer, employer, duration, credential, or link information that the current schema does not collect.

## Missing-data and analytics behavior

Absent semester grades remain absent. Missing assessment or profile evidence is labeled as not recorded/not enough data where the analytics page presents it. Existing preparation/readiness handling is retained for the ML workflow; no values were injected into its feature mapping by this change.

The placement ML model, feature schema, synthetic dataset, threshold, model version, and metrics were not modified or retrained. The model version remains `arya-synthetic-demo-2026.10-v1`. **The placement ML model uses synthetic demonstration data and its metrics are not evidence of real-world placement prediction accuracy.**

## Validation performed

- `npm run lint` — passed (`tsc --noEmit`).
- `npm run build` — passed. Vite emitted existing configuration and large-chunk advisories.
- `npm run ml:validate` — passed read-only validation: 10,000 training rows, 2,500 test rows, 12 columns, no duplicate rows, compatible schemas, no validation errors. No training or dataset generation was run.
- `node --import tsx --test backend/src/guidanceEngine.test.ts backend/src/profileValidation.test.ts src/services/readinessService.test.ts` — 7 tests passed.
- `python -m py_compile ml/predict.py ml/train.py ml/validate_dataset.py ml/tests/test_predict.py` — passed.
- `python -m unittest ml.tests.test_predict` — 3 tests passed.
- Local API integration checks — passed for sparse semester save, duplicate/invalid semester rejection (422), readiness response retaining the current model version, authenticated file upload/download, and invalid PDF signature rejection (422).

## Limitations

- There is no resume text/PDF/DOCX parser in this prototype. PDF storage was checked using a small PDF-signature fixture; content extraction was not claimed or tested.
- The JSON datastore remains local prototype storage. Resume files are subject to the same local persistence/backup limitations.
- Some registration-created profiles contain default-valued fields while marked incomplete. The completion indicator uses evidence rules, but the underlying schema does not record field provenance (student-entered versus registration default) for every legacy field. A zero value can therefore be ambiguous outside the specific missing-data presentation paths.
- Existing projects/certifications/internships are not normalized into richer records by this work; current profile fields may not capture all desired dates, issuers, durations, and links.
- Build and API checks do not constitute a full interactive browser test of every role or the end-to-end placement application flow. Those workflows and auth/tenant logic were not intentionally changed.

# Resume Text Extraction and Structured Parsing

## Neha end-to-end integration follow-up (2026-10-08)

- **Root cause found:** local extraction and review mapping both work. The Neha row from the reported browser upload contained only resume metadata and no `ResumeParsingStatus`, although the checked-in handler sets and returns it. This places the observed failure at the live backend response/persistence boundary; a legacy/stale backend instance is the strongest explanation, but the authenticated response could not be captured to prove its exact payload. The Node service on port 4000 was restarted to load the current source. An authenticated browser upload could not be repeated here because no Neha session cookie is available.
- **Current source response contract:** HTTP 201 returns `{ success: true, status, resume: { ResumeUploaded, ResumeFileName, ResumeUploadedAt, ResumeStorageKey, ResumeParsingStatus, ResumeLastParsedAt }, extracted: ParsedResume, warnings }`. The front-end normalizer preserves this `extracted` object and normalizes legacy metadata layouts before review.
- **Stored-file parser check:** the actual stored `Neha_Joshi_Demo_Resume_Similar.pdf` was text extracted locally (1,396 characters) and parsed as `PARSED`. Explicit values found: CGPA 8.6, attendance 91, backlogs 0, graduation year 2027, 150 total coding problems, 90 LeetCode, aptitude 78, communication 8/10; skills include Python, SQL, Pandas, Power BI, Excel, and Scikit-learn. No semester grades were present. The parser also found two project titles, two 2026 certifications, and the DataWorks Solutions internship with its stated two-month duration.
- **Review/apply check:** `buildResumeReview` produced selected-capable rows for those fields. Applying selected rows locally produced the corresponding `StudentRecord` fields, preserved account ID/email, and did not add semester rows. The backend `PUT /api/students/:id` merges the submitted profile fields while preserving the authenticated tenant and canonical student ID.
- **Changes in this follow-up:** added explicit LeetCode/CodeChef rating extraction and review mapping; removed skill category prefixes from extracted skill names; grouped project descriptions with their explicit titles; and added parser/mapping tests. The prior resume response normalizer and shared student cache refresh fix remain in place.
- **Actual API response limitation:** the live upload endpoint was queried without credentials and correctly returned HTTP 401, so no successful live JSON payload was captured. The successful response shape above is confirmed from the current backend handler source, while extracted values above came from the actual stored PDF. A browser upload/review/apply/refresh with Neha remains required to verify the authenticated path end-to-end.
- **Validation:** `npm run lint`, `npm run build`, all 23 backend/frontend TypeScript tests, `python -m unittest discover -s ml/tests -p 'test_*.py'` (3 passed), and `npm run ml:validate` (valid) passed. No training was run. The authenticated Neha profile save and browser refresh were not claimed as tested.

## Previous behavior

Resume upload stored a file and filename/date, but did not parse PDF, DOCX, or TXT. A separate browser heuristic parser worked only with pasted text and could fill unsupported/default values (including an inferred target role). It has been removed from the active workflow.

## New local parsing flow

1. An authenticated student uploads a PDF, DOCX, or TXT file (maximum 5 MB).
2. The backend validates the extension, MIME type, basic file signature, and document structure; it extracts text locally.
3. A deterministic parser recognizes explicitly stated fields. The original file is stored in the tenant's local resume folder and parsing status/timestamp are saved on the student record.
4. The API returns structured extracted values and warnings, not the raw document text.
5. The student reviews editable values and selects which supported fields to apply. No profile field is applied during upload.

Supported statuses are `PARSED`, `PARTIALLY_PARSED`, and `FAILED`. `PARSED` means supported values were detected in at least three information categories; fewer categories produce `PARTIALLY_PARSED`. A text-based document with no supported field patterns is partial and leaves the profile unchanged. A document with no readable text is stored with `FAILED` status and a clear message. Malformed/unsupported documents are rejected before replacing the stored file.

## Extracted fields

- Contact: name, email, and phone when explicitly present. Name/email are displayed as preview-only because changing them here could desynchronize the account identity; phone can be selected into the student profile.
- Academic: degree, institution, department/branch, graduation year, CGPA, attendance, backlog count, and explicitly labeled semester/SGPA rows.
- Skills: entries in an explicit Skills section.
- Projects, certifications, internships/experience: text entries under corresponding headings; explicit role/company/duration phrasing is retained as a single internship entry where recognized.
- Coding and assessments: explicitly labeled total/LeetCode/CodeChef problems solved, aptitude score, and communication/soft-skills score.

The current profile schema stores projects, certificates, and internships as strings. Degree and institution are shown as preview-only because the profile has no corresponding fields and a resume must not change institutional tenant affiliation. No parser-generated role, skill proficiency, readiness, salary, CGPA, attendance, or semester history is created.

## Review, overwrite, and provenance rules

- Every supported value starts unchecked. The student must explicitly select it to apply.
- A selected scalar can replace an existing value only after the student has reviewed and selected the resume value. Existing values are shown alongside extracted values.
- Selected list entries are merged with existing values using case-insensitive duplicate removal. Existing list entries are retained.
- Semester rows merge by semester; an existing same-semester row changes only when the student selects the reviewed resume row. Missing semester rows remain missing.
- Applied fields record `ResumeFieldSources[field] = "resume"`. This is provenance of the data source, not verification. Manual-origin provenance is not yet maintained per field by the existing profile editor.
- Uploading a resume alone does not mark unrelated profile sections complete or trigger ML inference.

## Security and processing limits

- Parsing and storage are server-side and local; there is no OCR, Gemini, OpenAI, or external parsing service.
- Upload and download remain tied to the authenticated student's own student ID and tenant. The filesystem storage key is server-generated; filesystem paths and raw document text are not returned.
- Uploaded files are treated as untrusted data and are never executed. Text is sanitized and capped at 100,000 characters. PDF extraction is limited to the first 30 pages. DOCX archive entries and total expanded size are bounded before extraction.
- Parser errors return generic API errors without stack traces. Oversized requests return a JSON 413 response.

## Testing and Priya demo smoke test

- Unit coverage checks PDF, DOCX, and TXT extraction; field parsing; duplicate skill removal; missing CGPA/attendance/semester behavior; malformed and oversized input; and overwrite/merge review behavior.
- The stored `Priya_Deshmukh_Demo_Resume.pdf` for `STU-2026-005` was parsed locally and through the authenticated upload API. API smoke returned HTTP 201 and `PARSED`. It detected the expected demo identity/contact, department, graduation year, 6 skills, 4 project entries, 2 certifications, one internship entry, 120 coding problems, aptitude 78, and communication 8. CGPA and attendance remained null; semester rows remained empty.
- In a controlled temporary API test, selected mapped values were saved through the existing student profile endpoint (HTTP 200), then readiness was requested (HTTP 200 with a placement estimate and model version `arya-synthetic-demo-2026.10-v1`). The test confirmed absent CGPA/attendance/semester data remained unchanged and the parsed internship was a single entry. The JSON database and original resume bytes were restored after the test. A live browser interaction was not automated.

## Limitations

- This is local deterministic text extraction and structured parsing, not AI resume parsing. It supports common text-based layouts and labeled values; it cannot reliably understand every resume format, columns, tables, or scanned/image-only PDFs. Scanned PDFs receive no OCR and no guessed values.
- Internship/project/certification details are stored using the existing string-list fields, so issuer, date, employer, duration, and technologies are not normalized into separate profile columns.
- Full name/email, degree, and institution can be previewed but are not written to the existing profile through this workflow. Identity synchronization and richer academic records require existing schema/API decisions outside this focused change.
- Extraction is not verification. Students remain responsible for reviewing and confirming the values they apply.

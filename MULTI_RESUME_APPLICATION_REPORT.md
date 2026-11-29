# Role-Specific Resume Selection for Applications

## Previous limitation

Students had a single flat `Resume*` metadata set. A new upload replaced the previous stored file, while application creation did not require a resume ID and only copied the student's current filename. This could not represent role-specific resumes or preserve which file accompanied an older application.

## Resume library and compatibility

- Student records now support `Resumes[]` entries with stable resume ID, filename, tenant-local storage key, upload/parse metadata, label, optional target role, and default flag.
- Existing records with only the legacy flat fields are normalized at read time into one legacy library item. No additional files or resume records are fabricated.
- Upload still uses the existing PDF/DOCX/TXT extraction and review workflow. Upload appends to the collection and never applies extracted profile values by itself. Label and target role are optional.
- Legacy flat fields continue to describe the default resume for existing integrations. Profile edits cannot forge resume storage metadata or replace the server-owned resume collection.

## Application selection and snapshots

- `Apply` opens a resume selection dialog. An exact target-role match is suggested first; otherwise the default is suggested. With multiple resumes and no match/default, the student must select one. A single resume is preselected but must still be confirmed.
- With no resumes, the dialog blocks submission and opens the existing upload-and-review flow.
- The backend requires a `resumeId`, resolves it from the authenticated student's own tenant-scoped library, and stores immutable label, target role, filename, and storage-key snapshots with the application. It does not accept a client-supplied storage key.
- Duplicate application prevention, drive deadline, and eligibility checks remain server-side and unchanged in meaning.

## T&P, recruiter, and file access

- Student, T&P, and recruiter application views show the submitted resume snapshot, rather than the student's current default resume.
- Secure file routes require the existing session and tenant/student authorization. T&P/recruiter application downloads must pass `canSeeStudent`; student download access is restricted to their own record.
- A resume referenced by an application cannot be deleted. Unused resumes can be deleted; deleting the default selects another remaining default. Deleting the last resume is supported.
- Application APIs omit the internal storage key. No public file URL is created.

## Files changed

- `backend/src/server.ts`
- `src/types/index.ts`
- `src/services/apiClient.ts`
- `src/services/resumeLibrary.ts` and tests
- `src/services/placementService.ts`
- `src/components/student/StudentResumeUploadModal.tsx`
- `src/components/student/StudentProfile.tsx`
- `src/components/student/StudentPlacements.tsx`
- `src/components/student/StudentApplyModal.tsx`
- `src/components/student/StudentApplications.tsx`
- `src/components/tnp/TnpPortal.tsx`
- `src/components/recruiter/RecruiterPortal.tsx`
- `src/App.tsx`

## Validation and limitations

- TypeScript tests cover legacy resume normalization, role-match/default selection, profile legacy-field synchronization, parser review, and overwrite protection.
- Browser/manual multi-resume upload, drive application, T&P download, recruiter display, and cross-tenant access were not run in this environment. Use a second real resume file before testing a second-resume scenario; no test resume or upload success has been fabricated.
- Existing legacy applications without a resume ID continue displaying any stored filename but do not offer a historical file download because they lack a file snapshot.
- The current model remains `arya-synthetic-demo-2026.10-v1`; its dataset, threshold, metrics, and inference path are unchanged.

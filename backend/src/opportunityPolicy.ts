export const OPPORTUNITY_TYPES = ['Full-time Job', 'Internship', 'Internship with PPO', 'Pre-Placement Offer (PPO)', 'Apprenticeship', 'Other'] as const;
export const DOCUMENT_CLASSIFICATIONS = ['T&P Only', 'T&P Review / Publishable Information'] as const;
export const OPPORTUNITY_DOCUMENT_TYPES = ['Job Description', 'Compensation Details', 'Company Policy', 'Supporting Document'] as const;

const STUDENT_PUBLIC_FIELDS = new Set(['title','companyName','opportunityType','jobRole','department','jobDescription','requiredSkills','openings','employmentType','workLocation','workMode','companyWebsite','eligibleDepartments','graduationYears','minCGPA','maxActiveBacklogs','minAttendance','otherConditions','salaryMin','salaryMax','salaryUnit','currency','ppoAvailable','ppoConditions','benefits','driveDate','registrationDeadline','prePlacementTalkDate','onlineTestDate','interviewDates','reportingTime','venue','selectionRounds','officialTestLink','applicationLink','tnpApprovedInstructions','joiningDate']);
const FACULTY_PUBLIC_FIELDS = new Set(['title','companyName','opportunityType','jobRole','eligibleDepartments','graduationYears','driveDate','registrationStart','registrationDeadline','prePlacementTalkDate','onlineTestDate','interviewDates','reportingTime','venue','selectionRounds','officialTestLink','applicationLink','tnpApprovedInstructions']);
const REQUIRED_PUBLIC_FIELDS = ['title','companyName','eligibleDepartments','graduationYears'];
const transitions: Record<string,Record<string,string>> = {
  Submitted: { start_review: 'Under Review', request_changes: 'Changes Requested', reject: 'Rejected' },
  Resubmitted: { start_review: 'Under Review', request_changes: 'Changes Requested', reject: 'Rejected' },
  'Under Review': { request_changes: 'Changes Requested', reject: 'Rejected', approve: 'Approved' },
  Approved: { close: 'Closed' },
  Published: { close: 'Closed' }
};

export function resolveOpportunityTransition(status: string, action: string, reason: string): { status?: string; error?: string } {
  const next = transitions[status]?.[action];
  if (!next) return { error: 'This status transition is not allowed.' };
  if (['Changes Requested','Rejected'].includes(next) && !reason.trim()) return { error: 'A reason is required for rejection or requested changes.' };
  return { status: next };
}

export function buildPublicProjection(opportunity: any, audience: 'student' | 'faculty', selected: unknown, publishedAt = new Date().toISOString()) {
  const allowed = audience === 'student' ? STUDENT_PUBLIC_FIELDS : FACULTY_PUBLIC_FIELDS;
  const fields = new Set(Array.isArray(selected) ? selected.map(String).filter(key => allowed.has(key)) : []);
  if (REQUIRED_PUBLIC_FIELDS.some(field => !fields.has(field))) return { error: `Select ${REQUIRED_PUBLIC_FIELDS.find(field => !fields.has(field))} before publishing this audience.` };
  const projection: Record<string, any> = { id: opportunity.id, audience, publishedAt };
  for (const field of fields) {
    if (field === 'selectionRounds') projection.selectionRounds = (opportunity.selectionRounds || []).map((round: any) => ({ name: round.name }));
    else projection[field] = opportunity[field];
  }
  return { projection };
}

export function isCompletePdf(buffer: Buffer): boolean {
  return buffer.length >= 10 && buffer.subarray(0, 5).toString() === '%PDF-' && buffer.subarray(Math.max(0, buffer.length - 2048)).toString('latin1').includes('%%EOF');
}

export function normalizeOpportunityUrl(value: unknown): string {
  const input = String(value ?? '').trim();
  if (!input || /^[a-z][a-z\d+.-]*:\/\//i.test(input)) return input;
  return /^(?:www\.)?[a-z\d](?:[a-z\d-]*[a-z\d])?(?:\.[a-z\d](?:[a-z\d-]*[a-z\d])?)+(?:[/:?#].*)?$/i.test(input)
    ? `https://${input}`
    : input;
}

export function validateOpportunityUrl(value: unknown): boolean {
  const input = normalizeOpportunityUrl(value);
  if (!input) return true;
  try { const url = new URL(input); return ['http:', 'https:'].includes(url.protocol) && Boolean(url.hostname.includes('.')); }
  catch { return false; }
}

export function opportunityUrlFieldErrors(opportunity: any): Record<string, string> {
  const errors: Record<string, string> = {};
  const fields: Array<[string,string]> = [['companyWebsite','Company Website'],['officialTestLink','Official Coding Test Link'],['applicationLink','Official Application Link']];
  for (const [field,label] of fields) if (!validateOpportunityUrl(opportunity[field])) errors[field] = `${label} must be a valid HTTP or HTTPS URL.`;
  (opportunity.selectionRounds || []).forEach((round: any,index: number) => { if (!validateOpportunityUrl(round.officialLink)) errors[`selectionRounds.${index}.officialLink`] = `Round ${index+1} test / meeting link must be a valid HTTP or HTTPS URL.`; });
  if (opportunity.venue && /^(?:[a-z][a-z\d+.-]*:\/\/|www\.|[\w-]+\.[a-z]{2,})/i.test(opportunity.venue) && !validateOpportunityUrl(opportunity.venue)) errors.venue = 'Venue / Meeting Link must be a valid HTTP or HTTPS URL.';
  return errors;
}

export function updateDocumentClassification<T extends { classification: string }>(document: T, classification: string): T | undefined {
  if (!(DOCUMENT_CLASSIFICATIONS as readonly string[]).includes(classification)) return undefined;
  return { ...document, classification };
}

export function canAccessOpportunityDocument(user: { id: string; tenantId: string; role: string }, opportunity: { id: string; tenantId: string; recruiterId: string }, document: { opportunityId: string; tenantId: string; recruiterId: string }): boolean {
  if (document.opportunityId !== opportunity.id || document.tenantId !== opportunity.tenantId || user.tenantId !== opportunity.tenantId) return false;
  if (user.role === 'recruiter') return opportunity.recruiterId === user.id && document.recruiterId === user.id;
  return user.role === 'tnp';
}

import { ExtractedResumeData, StudentRecord } from '../types';

export type ResumeUploadResult = {
  success: true;
  status: 'PARSED' | 'PARTIALLY_PARSED' | 'FAILED';
  resume: { ResumeUploaded: true; ResumeFileName: string } & Pick<StudentRecord, 'ResumeUploadedAt' | 'ResumeStorageKey' | 'ResumeParsingStatus' | 'ResumeLastParsedAt'>;
  extracted: ExtractedResumeData;
  warnings: string[];
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Normalize current nested responses and older flat student responses at the HTTP boundary. */
export function normalizeResumeUploadResponse(value: unknown): ResumeUploadResult {
  if (!isRecord(value) || value.success === false) {
    throw new Error('Resume upload succeeded, but the API returned an invalid response. Please refresh your profile before retrying.');
  }

  const metadata = isRecord(value.resume)
    ? value.resume
    : isRecord(value.student)
      ? value.student
      : value;
  const status = value.status ?? metadata.ResumeParsingStatus;
  if (status !== 'PARSED' && status !== 'PARTIALLY_PARSED' && status !== 'FAILED') {
    throw new Error('Resume upload succeeded, but the API did not return a valid parsing status. Please refresh your profile.');
  }

  // The current backend sends `resume`; student/flat branches normalize older
  // successful backend responses without letting UI code depend on their shape.
  const fileName = metadata.ResumeFileName;
  if (typeof fileName !== 'string' || !fileName.trim()) {
    throw new Error('Resume upload succeeded, but the API did not confirm the stored filename. Refresh your profile to check the upload status.');
  }

  if (!isRecord(value.extracted)) {
    throw new Error('Resume upload succeeded, but extracted review data was missing. Refresh your profile before retrying.');
  }

  return {
    success: true,
    status,
    resume: {
      ResumeUploaded: true,
      ResumeFileName: fileName,
      ResumeUploadedAt: typeof metadata.ResumeUploadedAt === 'string' ? metadata.ResumeUploadedAt : undefined,
      ResumeStorageKey: typeof metadata.ResumeStorageKey === 'string' ? metadata.ResumeStorageKey : undefined,
      ResumeParsingStatus: status,
      ResumeLastParsedAt: typeof metadata.ResumeLastParsedAt === 'string' ? metadata.ResumeLastParsedAt : undefined
    },
    extracted: value.extracted as unknown as ExtractedResumeData,
    warnings: Array.isArray(value.warnings) ? value.warnings.filter((warning): warning is string => typeof warning === 'string') : []
  };
}

import { StudentRecord, StudentResume } from '../types';

export function getStudentResumes(student: StudentRecord): StudentResume[] {
  if (student.Resumes?.length) return student.Resumes;
  if (!student.ResumeUploaded || !student.ResumeFileName || !student.ResumeStorageKey) return [];
  return [{
    resumeId: `legacy-${student.ResumeStorageKey}`,
    fileName: student.ResumeFileName,
    storageKey: student.ResumeStorageKey,
    uploadedAt: student.ResumeUploadedAt || '',
    parsingStatus: student.ResumeParsingStatus || 'NOT_PARSED',
    lastParsedAt: student.ResumeLastParsedAt,
    label: student.ResumeFileName.replace(/\.[^.]+$/, ''),
    isDefault: true
  }];
}

export function getDefaultResumeForRole(resumes: StudentResume[], role: string): StudentResume | undefined {
  const normalizedRole = role.trim().toLocaleLowerCase();
  const matching = resumes.find(resume => resume.targetRole?.trim().toLocaleLowerCase() === normalizedRole);
  return matching || resumes.find(resume => resume.isDefault);
}

export function withResumeLibrary(student: StudentRecord, resumes: StudentResume[]): StudentRecord {
  const current = resumes.find(resume => resume.isDefault) || resumes[0];
  if (!current) return { ...student, Resumes: [], ResumeUploaded: false, ResumeFileName: undefined, ResumeUploadedAt: undefined, ResumeStorageKey: undefined, ResumeParsingStatus: undefined, ResumeLastParsedAt: undefined };
  return { ...student, Resumes: resumes, ResumeUploaded: true, ResumeFileName: current.fileName, ResumeUploadedAt: current.uploadedAt, ResumeStorageKey: current.storageKey, ResumeParsingStatus: current.parsingStatus, ResumeLastParsedAt: current.lastParsedAt };
}

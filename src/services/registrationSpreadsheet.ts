import { PlacementDrive, RegistrationQuestion } from '../types';

export interface RegistrationSpreadsheetColumn {
  key: string;
  label: string;
  standard?: 'studentId' | 'studentName' | 'email' | 'phone' | 'department' | 'graduationYear' | 'cgpa' | 'backlogs' | 'attendance' | 'company' | 'role' | 'registrationStatus' | 'applicationStatus' | 'submittedAt' | 'resume';
  questionId?: string;
}

const standardColumns: RegistrationSpreadsheetColumn[] = [
  { key: 'studentId', label: 'Student ID', standard: 'studentId' },
  { key: 'studentName', label: 'Student Name', standard: 'studentName' },
  { key: 'email', label: 'Email', standard: 'email' },
  { key: 'phone', label: 'Phone', standard: 'phone' },
  { key: 'department', label: 'Department / Branch', standard: 'department' },
  { key: 'graduationYear', label: 'Graduation Year', standard: 'graduationYear' },
  { key: 'cgpa', label: 'CGPA', standard: 'cgpa' },
  { key: 'backlogs', label: 'Backlogs', standard: 'backlogs' },
  { key: 'attendance', label: 'Attendance', standard: 'attendance' },
  { key: 'company', label: 'Company', standard: 'company' },
  { key: 'role', label: 'Job Role', standard: 'role' },
  { key: 'registrationStatus', label: 'Registration Status', standard: 'registrationStatus' },
  { key: 'applicationStatus', label: 'Application Status', standard: 'applicationStatus' },
  { key: 'submittedAt', label: 'Submitted At', standard: 'submittedAt' },
  { key: 'resume', label: 'Resume Reference', standard: 'resume' },
];

const aliases: Record<string, RegistrationSpreadsheetColumn['standard']> = {
  studentid: 'studentId', id: 'studentId', studentname: 'studentName', fullname: 'studentName', name: 'studentName',
  email: 'email', emailaddress: 'email', phone: 'phone', phonenumber: 'phone', mobilenumber: 'phone', contactnumber: 'phone',
  department: 'department', branch: 'department', departmentbranch: 'department', graduationyear: 'graduationYear',
  cgpa: 'cgpa', backlogs: 'backlogs', attendance: 'attendance', attendancepercentage: 'attendance',
  company: 'company', companyname: 'company', jobrole: 'role', role: 'role', registrationstatus: 'registrationStatus',
  applicationstatus: 'applicationStatus', submittedat: 'submittedAt', resumereference: 'resume', resume: 'resume',
};

function normalizeLabel(label: string): string { return label.toLocaleLowerCase().replace(/[^a-z0-9]/g, ''); }

export function registrationSpreadsheetColumns(drive: Pick<PlacementDrive, 'registrationQuestions'>): RegistrationSpreadsheetColumn[] {
  const questions = (drive.registrationQuestions || []) as RegistrationQuestion[];
  const matched = new Map<RegistrationSpreadsheetColumn['standard'], RegistrationQuestion>();
  const extra: RegistrationSpreadsheetColumn[] = [];
  const seenQuestionIds = new Set<string>();
  for (const question of questions) {
    if (seenQuestionIds.has(question.id)) continue;
    seenQuestionIds.add(question.id);
    const standard = aliases[normalizeLabel(question.label)];
    if (standard && !matched.has(standard)) matched.set(standard, question);
    else extra.push({ key: `question:${question.id}`, label: standard ? `Additional form response: ${question.label}` : question.label, questionId: question.id });
  }
  return [
    ...standardColumns.map(column => ({ ...column, questionId: matched.get(column.standard!)?.id })),
    ...extra,
  ];
}

export function formatRegistrationAnswer(value: unknown): string {
  if (value === null || value === undefined || value === '') return '';
  if (value === true) return 'Yes';
  if (value === false) return 'No';
  if (Array.isArray(value)) return value.map(item => String(item)).join('; ');
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

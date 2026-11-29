export interface LocalModelResult {
  placement_probability?: number;
  prediction?: number;
  threshold?: number;
  model_version?: string;
  selected_model?: string;
  dataset_type?: string;
}

export type GuidancePriority = 'Critical' | 'High' | 'Medium' | 'Low';
export type GuidanceStatus = 'completed' | 'needs_attention' | 'not_recorded';
export interface GuidanceItem {
  id: string; title: string; description: string; priority: GuidancePriority;
  action: string; category: string; status: GuidanceStatus;
}
interface StudentProfile {
  isProfileCompleted?: boolean;
  CGPA?: number; Attendance_Percentage?: number; Backlogs?: number;
  Aptitude_Score?: number; Communication_Score?: number;
  Technical_Skills?: string[]; Projects?: string[]; Internships?: string[]; Certifications?: string[];
  Coding_Activity?: { problemsSolved?: number };
  Target_Role?: string;
}

function numeric(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}
function recommendation(id: string, title: string, description: string, priority: GuidancePriority,
  action: string, category: string, status: GuidanceStatus = 'needs_attention'): GuidanceItem {
  return { id, title, description, priority, action, category, status };
}

/** Deterministic profile-based actions; the synthetic model estimate is presented separately. */
export function generateLocalGuidance(student: StudentProfile, model: LocalModelResult): {
  summary: string; guidance: GuidanceItem[];
} {
  // Registration initializes numeric fields and lists to zero/empty. Until the profile
  // completion flag is set, those are placeholders rather than assessed values.
  const profile: StudentProfile = student.isProfileCompleted === false
    ? { isProfileCompleted: false, Target_Role: student.Target_Role }
    : student;
  const guidance: GuidanceItem[] = [];
  const backlogs = numeric(profile.Backlogs);
  const cgpa = numeric(profile.CGPA);
  const attendance = numeric(profile.Attendance_Percentage);
  const aptitude = numeric(profile.Aptitude_Score);
  const communication = numeric(profile.Communication_Score);
  const coding = numeric(profile.Coding_Activity?.problemsSolved);
  const role = profile.Target_Role?.trim();

  if (backlogs === undefined) guidance.push(recommendation('backlogs-unrecorded','Backlog status not recorded','The profile has no usable backlog value.','Medium','Update the academic profile with the current backlog count.','Academics','not_recorded'));
  else if (backlogs > 0) guidance.push(recommendation('backlogs','Prioritize clearing active backlogs',`${backlogs} active backlog(s) are recorded.`, 'Critical','Plan the next available assessments and ask an academic mentor for a clearance plan.','Academics'));
  if (cgpa === undefined) guidance.push(recommendation('cgpa-unrecorded','CGPA not recorded','The profile does not contain a usable CGPA value.','Medium','Update the academic profile so readiness can be assessed.','Academics','not_recorded'));
  else if (cgpa < 6.5) guidance.push(recommendation('cgpa','Strengthen academic performance',`Recorded CGPA is ${cgpa.toFixed(2)} / 10.`, 'High','Identify the courses that need support and agree on a study plan with faculty.','Academics'));
  if (attendance === undefined) guidance.push(recommendation('attendance-unrecorded','Attendance not recorded','The profile does not contain a usable attendance value.','Low','Update the academic profile if attendance data is available.','Academics','not_recorded'));
  else if (attendance < 75) guidance.push(recommendation('attendance','Improve attendance consistency',`Recorded attendance is ${attendance}%, below the 75% guidance benchmark.`, attendance < 60 ? 'High' : 'Medium','Attend classes consistently and coordinate with faculty about missed coursework.','Academics'));
  if (coding === undefined) guidance.push(recommendation('coding-unrecorded','Coding activity not recorded','No usable solved-problem total is recorded.','Medium','Record coding practice activity in the profile when available.','Coding','not_recorded'));
  else if (coding < 50) guidance.push(recommendation('coding','Build regular coding practice',`${coding} solved problem(s) are recorded.`,coding < 20 ? 'High' : 'Medium','Practice coding problems regularly and review patterns that are still difficult.','Coding'));
  if (aptitude === undefined) guidance.push(recommendation('aptitude-unrecorded','Aptitude assessment not recorded','No aptitude assessment score is recorded.','Low','Complete and record an aptitude assessment before interpreting this dimension.','Aptitude','not_recorded'));
  else if (aptitude < 50) guidance.push(recommendation('aptitude','Practice aptitude assessments',`Recorded aptitude score is ${aptitude}/100.`,'Medium','Practice quantitative reasoning and timed assessment questions.','Aptitude'));
  if (communication === undefined) guidance.push(recommendation('communication-unrecorded','Communication assessment not recorded','No communication assessment score is recorded.','Low','Complete and record a communication assessment before interpreting this dimension.','Communication','not_recorded'));
  else if (communication < 6) guidance.push(recommendation('communication','Practice clear interview communication',`Recorded communication score is ${communication}/10.`,'Medium','Practice explaining a project and answering common interview questions aloud.','Communication'));

  if (!Array.isArray(profile.Technical_Skills)) guidance.push(recommendation('skills-unrecorded','Technical skills not recorded','The profile does not contain a technical skills list.','Medium','Add skills you can substantiate with coursework or project experience.','Technical Skills','not_recorded'));
  else if (profile.Technical_Skills.length === 0) guidance.push(recommendation('skills','Record relevant technical skills','No technical skills are recorded in the profile.','Medium','Add the technologies you have actually practiced and can discuss.','Technical Skills','not_recorded'));
  if (!Array.isArray(profile.Projects)) guidance.push(recommendation('projects-unrecorded','Projects not recorded','The profile does not contain a project list.','Medium','Record completed projects with your specific contribution.','Projects','not_recorded'));
  else if (profile.Projects.length === 0) guidance.push(recommendation('projects','Build a project portfolio','No projects are recorded in the profile.','High',role ? `Build and document a practical project related to your recorded target role (${role}).` : 'Build and document a practical project in an area you want to pursue.','Projects','not_recorded'));
  if (!Array.isArray(profile.Internships)) guidance.push(recommendation('internships-unrecorded','Practical experience not recorded','The profile does not contain an internship list.','Low','Record relevant practical experience if available.','Experience','not_recorded'));
  else if (profile.Internships.length === 0) guidance.push(recommendation('internships','Explore practical experience','No internships are recorded in the profile.','Medium','Explore internships or practical projects; do not list experience until it has been completed.','Experience','not_recorded'));
  if (!Array.isArray(profile.Certifications)) guidance.push(recommendation('certifications-unrecorded','Certification information not recorded','The profile does not contain a certification list.','Low','Record relevant certifications if you have completed any.','Certifications','not_recorded'));
  else if (profile.Certifications.length === 0) guidance.push(recommendation('certifications','Consider role-relevant learning','No certifications are recorded. This is optional, not a placement requirement.','Low','If useful for your goals, complete one relevant course and record it after completion.','Certifications','not_recorded'));

  const order: Record<GuidancePriority,number>={Critical:0,High:1,Medium:2,Low:3};
  guidance.sort((a,b)=>order[a.priority]-order[b.priority]||a.id.localeCompare(b.id));
  const p=numeric(model.placement_probability);
  const estimate=p===undefined?'The synthetic prototype estimate is unavailable.':p >= (model.threshold ?? 0.5)
    ? 'The synthetic demo model returns a higher readiness estimate for this profile.'
    : 'The synthetic demo model returns a lower readiness estimate for this profile.';
  return {
    summary:`${estimate} This model was trained on synthetic demonstration data, not verified placement outcomes; it is not a guarantee. Recommendations below use recorded profile fields.`,
    guidance:guidance.slice(0,7)
  };
}

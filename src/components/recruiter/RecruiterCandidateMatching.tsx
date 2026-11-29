import React, { useEffect, useMemo, useState } from 'react';
import { User, PlacementDrive } from '../../types';
import { studentService } from '../../services/studentService';
import { placementService } from '../../services/placementService';
import { apiClient } from '../../services/apiClient';
import { loadWorkspaceData } from '../../services/workspaceData';
import { useDataVersion } from '../../services/dataEvents';
import { branchKey } from '../../services/branch';
import { Filter, CheckCircle2, XCircle, Star, Users, FileText, RefreshCw } from 'lucide-react';

interface Props {
  currentUser: User;
}

const panel = 'bg-white dark:bg-[#142024] p-6 rounded-2xl border border-[#E4ECEA] dark:border-[#1F333A] shadow-xs transition-colors';
const inputCls = 'w-full px-3 py-2 bg-[#F7FBFB] dark:bg-[#0E171A] border border-[#E4ECEA] dark:border-[#1F333A] rounded-lg font-mono font-bold text-[#263238] dark:text-[#F1F5F9] focus:outline-none focus:border-[#58BDB2]';

/**
 * Recruiter workspace: assigned drives and eligible student views are restricted server-side;
 * only the recruiter's own profile and shortlist can be updated.
 */
export const RecruiterCandidateMatching: React.FC<Props> = ({ currentUser }) => {
  const version = useDataVersion();
  const drives: PlacementDrive[] = useMemo(() => placementService.getAllDrives(), [version]);
  const allStudents = studentService.getAllStudents();

  const [driveId, setDriveId] = useState('');
  const [minCgpa, setMinCgpa] = useState(0);
  const [maxBacklogs, setMaxBacklogs] = useState(0);
  const [selectedBranch, setSelectedBranch] = useState('all');
  const [skillInput, setSkillInput] = useState('');
  const [shortlist, setShortlist] = useState<any[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // Pick the first assigned drive automatically.
  useEffect(() => {
    if (!drives.find((d) => d.id === driveId)) setDriveId(drives[0]?.id || '');
  }, [drives, driveId]);

  const drive = drives.find((d) => d.id === driveId) || null;

  // When the drive changes, start from that drive's own cut-offs and required skills.
  useEffect(() => {
    if (!drive) return;
    setMinCgpa(Number(drive.eligibility?.minCGPA ?? 0));
    setMaxBacklogs(Number(drive.eligibility?.maxBacklogs ?? 0));
    setSelectedBranch('all');
    setSkillInput((drive.requiredSkills || []).join(', '));
  }, [drive?.id]);

  useEffect(() => {
    apiClient.myShortlist().then(setShortlist).catch((e) => setError(e.message || 'Could not load your shortlist.'));
  }, []);

  const requiredSkills = skillInput.split(',').map((s) => s.trim()).filter(Boolean);

  // Stage 0 (server-enforced as well): only students eligible for THIS drive.
  const eligiblePool = useMemo(
    () => (drive ? allStudents.filter((s) => placementService.checkEligibility(s, drive).eligible) : []),
    [allStudents, drive]
  );
  const branchOptions = useMemo(() => {
    const seen = new Map<string, string>();
    eligiblePool.forEach((s) => { if (s.Branch && !seen.has(branchKey(s.Branch))) seen.set(branchKey(s.Branch), s.Branch); });
    return Array.from(seen.values());
  }, [eligiblePool]);

  const matched = placementService.matchCandidatesForRole(eligiblePool, {
    minCGPA: minCgpa,
    maxBacklogs,
    branches: selectedBranch === 'all' ? [] : [selectedBranch],
    requiredSkills
  }).sort((a, b) => Number(b.stage1Passed) - Number(a.stage1Passed) || b.stage2FitScore - a.stage2FitScore);

  const isShortlisted = (studentId: string) =>
    !!drive && shortlist.some((x) => x.driveId === drive.id && String(x.studentId).toUpperCase() === studentId.toUpperCase());
  const shortlistedHere = drive ? shortlist.filter((x) => x.driveId === drive.id).length : 0;

  const toggleShortlist = async (studentId: string) => {
    if (!drive) return;
    setBusyId(studentId);
    setError(null);
    try {
      setShortlist(await apiClient.setShortlist(studentId, drive.id, !isShortlisted(studentId)));
    } catch (e: any) {
      setError(e.message || 'Could not update the shortlist.');
    } finally {
      setBusyId(null);
    }
  };

  const refresh = async () => {
    setRefreshing(true);
    try { await loadWorkspaceData(); setShortlist(await apiClient.myShortlist()); } catch (e: any) { setError(e.message); } finally { setRefreshing(false); }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto px-4 py-6 transition-colors">
      <div className={`${panel} flex flex-col md:flex-row items-start md:items-center justify-between gap-4`}>
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold text-[#263238] dark:text-[#F1F5F9]">Recruiter Candidate Matching</h1>
            <span className="text-[11px] font-semibold bg-[#EAF7F8] dark:bg-[#122D29] text-[#2EA396] dark:text-[#58BDB2] px-2.5 py-0.5 rounded-full border border-[#58BDB2]/30 dark:border-[#27665E]">
              {currentUser.organization || 'Recruiter'}
            </span>
          </div>
          <p className="text-xs text-[#687572] dark:text-[#94A3B8] mt-1">
            Signed in as <strong className="text-[#263238] dark:text-[#F1F5F9]">{currentUser.name}</strong> · Read-only access to the drives your institution's T&P office assigned to you.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button onClick={refresh} disabled={refreshing} className="px-3 py-2 border border-[#E4ECEA] dark:border-[#1F333A] text-[#687572] dark:text-[#94A3B8] rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer">
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} /><span>Refresh</span>
          </button>
          <div className="flex items-center gap-2 bg-[#F7FBFB] dark:bg-[#0E171A] px-4 py-2 rounded-xl border border-[#E4ECEA] dark:border-[#1F333A] text-xs">
            <Star className="w-4 h-4 text-amber-500 fill-amber-400" />
            <span className="text-[#687572] dark:text-[#94A3B8]">Shortlisted (this drive):</span>
            <strong className="text-[#263238] dark:text-[#F1F5F9] font-mono">{shortlistedHere}</strong>
          </div>
        </div>
      </div>

      {error && <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800/60 text-xs text-red-700 dark:text-red-300">{error}</div>}

      {drives.length === 0 ? (
        <div className={`${panel} text-center space-y-1`}>
          <div className="text-sm font-bold text-[#263238] dark:text-[#F1F5F9]">No drives assigned to your account yet.</div>
          <p className="text-xs text-[#687572] dark:text-[#94A3B8]">Ask the institution's T&P office to assign a published drive to your recruiter account. Candidates appear here once a drive is assigned.</p>
        </div>
      ) : (
        <>
          <div className={`${panel} space-y-4`}>
            <div className="flex flex-wrap items-end gap-3 border-b border-[#E4ECEA] dark:border-[#1F333A] pb-3">
              <div className="min-w-[16rem] flex-1">
                <label className="text-xs text-[#687572] dark:text-[#94A3B8] font-medium block mb-1">Drive</label>
                <select value={driveId} onChange={(e) => setDriveId(e.target.value)} className={`${inputCls} font-sans`}>
                  {drives.map((d) => (<option key={d.id} value={d.id}>{d.companyName} · {d.role}</option>))}
                </select>
              </div>
              {drive && (
                <div className="text-xs text-[#687572] dark:text-[#94A3B8] pb-2">
                  Eligibility set by T&P: CGPA ≥ {drive.eligibility.minCGPA} · backlogs ≤ {drive.eligibility.maxBacklogs}
                  {drive.eligibility.graduationYear ? ` · batch ${drive.eligibility.graduationYear}` : ''} · {drive.applicationDeadline ? `apply by ${drive.applicationDeadline}` : 'no deadline'}
                </div>
              )}
            </div>

            <h3 className="text-sm font-bold text-[#263238] dark:text-[#F1F5F9] flex items-center gap-2">
              <Filter className="w-4 h-4 text-[#58BDB2]" /><span>Narrow the eligible pool (Stage 1) and rank by skill fit (Stage 2)</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 text-xs">
              <div>
                <label className="text-[#687572] dark:text-[#94A3B8] font-medium block mb-1">Minimum CGPA</label>
                <input type="number" step="0.1" min="0" max="10" value={minCgpa} onChange={(e) => setMinCgpa(parseFloat(e.target.value) || 0)} className={inputCls} />
              </div>
              <div>
                <label className="text-[#687572] dark:text-[#94A3B8] font-medium block mb-1">Max backlogs</label>
                <input type="number" min="0" value={maxBacklogs} onChange={(e) => setMaxBacklogs(parseInt(e.target.value, 10) || 0)} className={inputCls} />
              </div>
              <div>
                <label className="text-[#687572] dark:text-[#94A3B8] font-medium block mb-1">Branch</label>
                <select value={selectedBranch} onChange={(e) => setSelectedBranch(e.target.value)} className={`${inputCls} font-sans`}>
                  <option value="all">All eligible branches</option>
                  {branchOptions.map((b) => (<option key={b} value={b}>{b}</option>))}
                </select>
              </div>
              <div>
                <label className="text-[#687572] dark:text-[#94A3B8] font-medium block mb-1">Target skills (comma separated)</label>
                <input type="text" value={skillInput} onChange={(e) => setSkillInput(e.target.value)} placeholder="e.g. Java, SQL" className={`${inputCls} font-sans`} />
              </div>
            </div>
          </div>

          <div className={`${panel} space-y-4`}>
            <div className="flex items-center justify-between border-b border-[#E4ECEA] dark:border-[#1F333A] pb-3">
              <h3 className="text-base font-bold text-[#263238] dark:text-[#F1F5F9] flex items-center gap-2">
                <Users className="w-5 h-5 text-[#58BDB2]" /><span>Eligible Candidates ({matched.length})</span>
              </h3>
              <span className="text-xs text-[#687572] dark:text-[#94A3B8]">Passing your filters: {matched.filter((c) => c.stage1Passed).length}</span>
            </div>

            {matched.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#687572] dark:text-[#94A3B8]">
                No student is currently eligible for this drive. This list updates automatically as students register or upload their profiles.
              </div>
            ) : (
              <div className="space-y-4">
                {matched.map((item, idx) => {
                  const sid = item.student.Student_ID;
                  const short = isShortlisted(sid);
                  const application = drive ? placementService.getApplicationsByStudent(sid).find((a) => a.driveId === drive.id) : undefined;
                  const hasResume = !!(application && (application.resumeFileNameSnapshot || application.resumeFileName));
                  return (
                    <div key={sid} className={`p-5 rounded-2xl border transition-all ${!item.stage1Passed ? 'bg-neutral-50/70 dark:bg-[#12191C]/70 border-neutral-200 dark:border-neutral-800 opacity-60' : short ? 'bg-[#EAF7F8]/40 dark:bg-[#122D29]/40 border-[#58BDB2]' : 'bg-white dark:bg-[#142024] border-[#E4ECEA] dark:border-[#1F333A] hover:border-[#58BDB2]/60'}`}>
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-[#E4ECEA] dark:border-[#1F333A] pb-3 mb-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-mono font-bold text-[#58BDB2]">#{idx + 1}</span>
                            <h4 className="text-base font-bold text-[#263238] dark:text-[#F1F5F9]">{item.student.Full_Name}</h4>
                            <span className="text-xs font-mono text-[#687572] dark:text-[#94A3B8]">({sid})</span>
                            {item.stage1Passed ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800/60"><CheckCircle2 className="w-3 h-3" />Eligible</span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-red-800 dark:text-red-300 bg-red-50 dark:bg-red-950/40 px-2 py-0.5 rounded-full border border-red-200 dark:border-red-800/60"><XCircle className="w-3 h-3" />Outside your filters: {item.stage1FailReasons.join(', ')}</span>
                            )}
                            {application && (
                              <span className="text-[10px] font-bold text-[#2EA396] dark:text-[#58BDB2] bg-[#EAF7F8] dark:bg-[#122D29] px-2 py-0.5 rounded-full border border-[#58BDB2]/30">Applied</span>
                            )}
                          </div>
                          <div className="text-xs text-[#687572] dark:text-[#94A3B8]">
                            {item.student.Branch} · CGPA <strong className="text-[#263238] dark:text-[#F1F5F9]">{item.student.CGPA.toFixed(2)}</strong> · {item.student.Backlogs} backlogs · {item.student.Attendance_Percentage}% attendance
                          </div>
                        </div>
                        <div className="flex items-center gap-4">
                          <div className="text-right">
                            <div className="text-2xl font-extrabold font-mono text-[#2EA396] dark:text-[#58BDB2]">{item.stage2FitScore}%</div>
                            <div className="text-[10px] text-[#687572] dark:text-[#94A3B8]">Skill-fit score</div>
                          </div>
                          <button
                            onClick={() => toggleShortlist(sid)}
                            disabled={!item.stage1Passed || busyId === sid}
                            className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer disabled:cursor-not-allowed ${!item.stage1Passed ? 'bg-neutral-200 dark:bg-neutral-800 text-neutral-400' : short ? 'bg-emerald-600 text-white shadow-xs' : 'bg-white dark:bg-[#16272C] border border-[#58BDB2] text-[#2EA396] dark:text-[#58BDB2] hover:bg-[#EAF7F8] dark:hover:bg-[#1E3B37]'}`}
                          >
                            {busyId === sid ? 'Saving…' : short ? '✓ Shortlisted' : '+ Shortlist'}
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        <div>
                          <span className="text-[#687572] dark:text-[#94A3B8] font-semibold text-[11px] block mb-1">
                            Matched skills ({item.matchingSkills.length} of {requiredSkills.length}):
                          </span>
                          <div className="flex flex-wrap gap-1">
                            {item.matchingSkills.length > 0 ? item.matchingSkills.map((s) => (
                              <span key={s} className="px-2 py-0.5 bg-[#EAF7F8] dark:bg-[#122D29] text-[#2EA396] dark:text-[#58BDB2] rounded font-medium text-[11px] border border-[#58BDB2]/20">{s}</span>
                            )) : <span className="text-[#687572] dark:text-[#94A3B8] italic text-[11px]">No direct keyword overlap</span>}
                          </div>
                        </div>
                        <div>
                          <span className="text-[#687572] dark:text-[#94A3B8] font-semibold text-[11px] block mb-1">Portfolio highlight</span>
                          <div className="text-[#263238] dark:text-[#F1F5F9] text-[11px] truncate">{item.student.Projects[0] || 'No project listed'}</div>
                          {application && hasResume && (
                            <a
                              href={apiClient.applicationResumeUrl(application.id)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-[#2EA396] dark:text-[#58BDB2] hover:underline"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              <span>Open submitted resume ({application.resumeFileNameSnapshot || application.resumeFileName})</span>
                            </a>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};

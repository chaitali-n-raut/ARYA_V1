import React, { useCallback, useEffect, useState } from 'react';
import { PlacementDrive, StudentRecord, User } from '../../types';
import { apiClient } from '../../services/apiClient';
import { ConfirmState } from '../common/ConfirmDialog';
import { Building, CheckCircle2, Copy, KeyRound, Star, Trash2, UserPlus, XCircle } from 'lucide-react';

interface Props {
  drives: PlacementDrive[];
  students: StudentRecord[];
  showToast: (message: string) => void;
  confirm: (state: ConfirmState) => void;
}

const card = 'bg-white dark:bg-[#142024] rounded-2xl border border-[#E4ECEA] dark:border-[#1F333A] shadow-xs transition-colors';
const input = 'w-full px-3 py-2 bg-[#F7FBFB] dark:bg-[#0E171A] border border-[#E4ECEA] dark:border-[#1F333A] text-[#263238] dark:text-[#F1F5F9] rounded-xl focus:outline-none focus:border-[#58BDB2]';

function randomPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const bytes = new Uint32Array(10);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

/**
 * T&P-only panel. The institution manages recruiter access, assigned drives and account status.
 */
export const RecruiterAccessPanel: React.FC<Props> = ({ drives, students, showToast, confirm }) => {
  const [recruiters, setRecruiters] = useState<User[]>([]);
  const [shortlists, setShortlists] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [organization, setOrganization] = useState('');
  const [password, setPassword] = useState('');
  const [driveIds, setDriveIds] = useState<string[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [issued, setIssued] = useState<{ email: string; password: string } | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [r, s] = await Promise.all([apiClient.recruiters(), apiClient.shortlists()]);
      setRecruiters(r);
      setShortlists(s);
      setLoadError(null);
    } catch (e: any) {
      setLoadError(e.message || 'Could not load recruiter accounts.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const driveLabel = (id: string) => {
    const d = drives.find((x) => x.id === id);
    return d ? `${d.companyName} · ${d.role}` : 'Deleted drive';
  };
  const toggleId = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!name.trim() || !email.trim() || !organization.trim()) return setFormError('Name, e-mail and company are required.');
    if (password.length < 8) return setFormError('Temporary password must be at least 8 characters.');
    setBusy(true);
    try {
      await apiClient.createRecruiter({ name: name.trim(), email: email.trim(), organization: organization.trim(), password, driveIds });
      setIssued({ email: email.trim().toLowerCase(), password });
      setName(''); setEmail(''); setOrganization(''); setPassword(''); setDriveIds([]);
      showToast('Recruiter account created. Share the credentials with the recruiter.');
      await refresh();
    } catch (err: any) {
      setFormError(err.message || 'Could not create the recruiter account.');
    } finally {
      setBusy(false);
    }
  };

  const patch = async (r: User, body: any, okMessage: string) => {
    try {
      await apiClient.updateRecruiter(r.id, body);
      showToast(okMessage);
      await refresh();
    } catch (err: any) {
      showToast(err.message || 'Update failed.');
    }
  };

  const handleResetPassword = (r: User) => {
    const next = randomPassword();
    confirm({
      title: `Reset password for ${r.name}?`,
      message: `A new temporary password will be generated and ${r.name} will be signed out everywhere. The new password is shown once after you confirm.`,
      confirmLabel: 'Reset Password',
      danger: true,
      onConfirm: async () => {
        await patch(r, { password: next }, 'Password reset.');
        setIssued({ email: r.email, password: next });
      }
    });
  };

  const handleDelete = (r: User) => {
    confirm({
      title: `Delete recruiter ${r.name}?`,
      message: `This permanently removes the account and its saved shortlists. ${r.name} will no longer be able to sign in. This action cannot be undone.`,
      confirmLabel: 'Delete Recruiter',
      danger: true,
      onConfirm: async () => {
        try {
          await apiClient.deleteRecruiter(r.id);
          showToast('Recruiter account deleted.');
          await refresh();
        } catch (err: any) {
          showToast(err.message || 'Delete failed.');
        }
      }
    });
  };

  const studentName = (id: string) => students.find((s) => s.Student_ID.toUpperCase() === id.toUpperCase())?.Full_Name || id;

  return (
    <div className="space-y-5">
      <div className={`${card} p-5 space-y-1`}>
        <h3 className="text-sm font-bold text-[#263238] dark:text-[#F1F5F9] flex items-center gap-2">
          <Building className="w-4 h-4 text-[#58BDB2]" />
          <span>Recruiter Access</span>
        </h3>
        <p className="text-xs text-[#687572] dark:text-[#94A3B8]">
          Recruiters may register with this institution’s College Code. You can review each account, manage access and assign drives. Recruiters see only eligible candidates for assigned drives, without contact details.
        </p>
      </div>

      {issued && (
        <div className="p-4 rounded-2xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/30 text-xs space-y-2">
          <div className="flex items-center gap-2 font-bold text-emerald-800 dark:text-emerald-300">
            <CheckCircle2 className="w-4 h-4" />
            <span>Credentials issued - shown only once. Share them securely with the recruiter.</span>
          </div>
          <div className="font-mono text-[#263238] dark:text-[#F1F5F9]">E-mail: {issued.email}</div>
          <div className="font-mono text-[#263238] dark:text-[#F1F5F9]">Temporary password: {issued.password}</div>
          <div className="flex gap-2">
            <button
              onClick={() => { void navigator.clipboard?.writeText(`E-mail: ${issued.email}\nTemporary password: ${issued.password}`); showToast('Credentials copied.'); }}
              className="px-3 py-1.5 bg-[#58BDB2] hover:bg-[#48a99f] text-white rounded-lg font-semibold flex items-center gap-1 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" /><span>Copy</span>
            </button>
            <button onClick={() => setIssued(null)} className="px-3 py-1.5 border border-[#E4ECEA] dark:border-[#1F333A] text-[#687572] dark:text-[#94A3B8] rounded-lg font-medium cursor-pointer">
              I have saved them
            </button>
          </div>
        </div>
      )}

      <form onSubmit={handleCreate} className={`${card} p-5 space-y-4 text-xs`}>
        <h4 className="text-sm font-bold text-[#263238] dark:text-[#F1F5F9] flex items-center gap-2">
          <UserPlus className="w-4 h-4 text-[#58BDB2]" /><span>Issue a Recruiter Account</span>
        </h4>
        {formError && <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800/60 text-red-700 dark:text-red-300">{formError}</div>}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div><label className="block text-[#687572] dark:text-[#94A3B8] font-semibold mb-1">Recruiter name</label><input className={input} value={name} onChange={(e) => setName(e.target.value)} placeholder="Full name" /></div>
          <div><label className="block text-[#687572] dark:text-[#94A3B8] font-semibold mb-1">Work e-mail</label><input className={input} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@company.com" /></div>
          <div><label className="block text-[#687572] dark:text-[#94A3B8] font-semibold mb-1">Company</label><input className={input} value={organization} onChange={(e) => setOrganization(e.target.value)} placeholder="Company name" /></div>
          <div>
            <label className="block text-[#687572] dark:text-[#94A3B8] font-semibold mb-1">Temporary password (min 8)</label>
            <div className="flex gap-2">
              <input className={`${input} font-mono`} type="password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 8 characters" />
              <button type="button" onClick={() => setPassword(randomPassword())} className="px-3 py-2 border border-[#58BDB2] text-[#2EA396] dark:text-[#58BDB2] rounded-xl font-semibold whitespace-nowrap cursor-pointer flex items-center gap-1">
                <KeyRound className="w-3.5 h-3.5" /><span>Generate</span>
              </button>
            </div>
          </div>
        </div>
        <div>
          <label className="block text-[#687572] dark:text-[#94A3B8] font-semibold mb-1">Drives this recruiter may access</label>
          {drives.length === 0 ? (
            <p className="text-[#687572] dark:text-[#94A3B8]">No drives yet. Create a drive first, or assign drives later.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-40 overflow-y-auto">
              {drives.map((d) => (
                <label key={d.id} className="flex items-center gap-2 p-2 rounded-lg border border-[#E4ECEA] dark:border-[#1F333A] cursor-pointer">
                  <input type="checkbox" className="accent-[#58BDB2]" checked={driveIds.includes(d.id)} onChange={() => setDriveIds(toggleId(driveIds, d.id))} />
                  <span className="text-[#263238] dark:text-[#F1F5F9]">{d.companyName} · {d.role}{!d.published && <em className="text-amber-600"> (draft - not visible until published)</em>}</span>
                </label>
              ))}
            </div>
          )}
        </div>
        <button disabled={busy} className="px-4 py-2.5 bg-[#58BDB2] hover:bg-[#48a99f] disabled:opacity-60 text-white rounded-xl font-bold cursor-pointer">
          {busy ? 'Creating…' : 'Create Recruiter Account'}
        </button>
      </form>

      <div className={`${card} overflow-hidden`}>
        <div className="p-4 border-b border-[#E4ECEA] dark:border-[#1F333A] text-sm font-bold text-[#263238] dark:text-[#F1F5F9]">
          Issued Recruiter Accounts ({recruiters.length})
        </div>
        {loading ? (
          <div className="p-6 text-xs text-[#687572] dark:text-[#94A3B8]">Loading…</div>
        ) : loadError ? (
          <div className="p-6 text-xs text-red-600 dark:text-red-400">{loadError}</div>
        ) : recruiters.length === 0 ? (
          <div className="p-6 text-xs text-[#687572] dark:text-[#94A3B8]">No recruiter accounts yet.</div>
        ) : (
          <div className="divide-y divide-[#E4ECEA] dark:divide-[#1F333A]">
            {recruiters.map((r) => {
              const mine = shortlists.filter((s) => s.recruiterId === r.id);
              const isOpen = expanded === r.id;
              const disabled = r.active === false;
              return (
                <div key={r.id} className="p-4 text-xs space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-[#263238] dark:text-[#F1F5F9] text-sm">{r.name}</span>
                        {disabled ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800/60 font-bold text-[10px]"><XCircle className="w-3 h-3" />Disabled</span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60 font-bold text-[10px]"><CheckCircle2 className="w-3 h-3" />Active</span>
                        )}
                      </div>
                      <div className="text-[#687572] dark:text-[#94A3B8]">{r.email} · {r.phone || 'Phone not recorded'}</div>
                      <div className="text-[#687572] dark:text-[#94A3B8]">{r.organization}{r.designation ? ` · ${r.designation}` : ''}{r.industry ? ` · ${r.industry}` : ''}</div>
                      <div className="mt-1 flex flex-wrap gap-3 text-[10px] text-[#687572] dark:text-[#94A3B8]">
                        {r.companyWebsite && <a href={r.companyWebsite} target="_blank" rel="noreferrer" className="text-[#2EA396] underline">Company website</a>}
                        {r.createdAt && <span>Registered {new Date(r.createdAt).toLocaleDateString()}</span>}
                        {r.registrationSource && <span>{r.registrationSource === 'self-service' ? 'Self registered' : 'Provisioned by T&P'}</span>}
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {(r.driveIds || []).length === 0 ? <span className="text-amber-600">No drives assigned - sees nothing yet</span> : (r.driveIds || []).map((id) => (
                          <span key={id} className="px-2 py-0.5 rounded bg-[#EAF7F8] dark:bg-[#122D29] text-[#2EA396] dark:text-[#58BDB2] border border-[#58BDB2]/20">{driveLabel(id)}</span>
                        ))}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button onClick={() => setExpanded(isOpen ? null : r.id)} className="px-3 py-1.5 border border-[#E4ECEA] dark:border-[#1F333A] text-[#687572] dark:text-[#94A3B8] rounded-lg font-semibold cursor-pointer flex items-center gap-1">
                        <Star className="w-3.5 h-3.5" /><span>Drives & Shortlist ({mine.length})</span>
                      </button>
                      <button onClick={() => patch(r, { active: disabled }, disabled ? 'Account enabled.' : 'Account disabled. The recruiter was signed out.')} className="px-3 py-1.5 border border-amber-200 dark:border-amber-800/60 text-amber-700 dark:text-amber-300 rounded-lg font-semibold cursor-pointer">
                        {disabled ? 'Enable' : 'Disable'}
                      </button>
                      <button onClick={() => handleResetPassword(r)} className="px-3 py-1.5 border border-[#E4ECEA] dark:border-[#1F333A] text-[#687572] dark:text-[#94A3B8] rounded-lg font-semibold cursor-pointer">Reset password</button>
                      <button onClick={() => handleDelete(r)} className="px-3 py-1.5 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800/60 text-red-700 dark:text-red-300 rounded-lg font-semibold cursor-pointer flex items-center gap-1">
                        <Trash2 className="w-3.5 h-3.5" /><span>Delete</span>
                      </button>
                    </div>
                  </div>

                  {isOpen && (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-3 border-t border-[#E4ECEA] dark:border-[#1F333A]">
                      <div className="space-y-1.5">
                        <div className="font-semibold text-[#687572] dark:text-[#94A3B8]">Assigned drives (changes apply immediately)</div>
                        {drives.length === 0 ? <div className="text-[#687572] dark:text-[#94A3B8]">No drives available.</div> : drives.map((d) => (
                          <label key={d.id} className="flex items-center gap-2 cursor-pointer">
                            <input type="checkbox" className="accent-[#58BDB2]" checked={(r.driveIds || []).includes(d.id)} onChange={() => patch(r, { driveIds: toggleId(r.driveIds || [], d.id) }, 'Drive access updated.')} />
                            <span className="text-[#263238] dark:text-[#F1F5F9]">{d.companyName} · {d.role}</span>
                          </label>
                        ))}
                      </div>
                      <div className="space-y-1.5">
                        <div className="font-semibold text-[#687572] dark:text-[#94A3B8]">Candidates shortlisted by this recruiter</div>
                        {mine.length === 0 ? <div className="text-[#687572] dark:text-[#94A3B8]">No candidates shortlisted yet.</div> : mine.map((s) => (
                          <div key={s.id} className="flex items-center justify-between gap-2">
                            <span className="text-[#263238] dark:text-[#F1F5F9]">{studentName(s.studentId)} <span className="font-mono text-[10px] text-[#687572] dark:text-[#94A3B8]">({s.studentId})</span></span>
                            <span className="text-[#687572] dark:text-[#94A3B8]">{driveLabel(s.driveId)}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

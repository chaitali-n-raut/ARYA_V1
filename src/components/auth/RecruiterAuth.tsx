import React, { useState } from 'react';
import { AlertCircle, BriefcaseBusiness, CheckCircle2 } from 'lucide-react';
import { User } from '../../types';
import { authService } from '../../services/authService';

interface Props {
  onClose: () => void;
  onSuccess: (role: User['role']) => void;
}

type Tab = 'signin' | 'register';
type FormData = {
  name: string; email: string; password: string; confirmPassword: string; phone: string;
  organization: string; designation: string; industry: string; companyWebsite: string; collegeCode: string;
};

const emptyForm: FormData = { name: '', email: '', password: '', confirmPassword: '', phone: '', organization: '', designation: '', industry: '', companyWebsite: '', collegeCode: '' };
const input = 'w-full rounded-lg border border-[#DDE8E5] dark:border-[#294047] bg-[#F7FBFB] dark:bg-[#0E171A] px-3 py-2.5 text-sm text-[#263238] dark:text-white outline-none focus:border-[#58BDB2]';

export const RecruiterAuth: React.FC<Props> = ({ onClose, onSuccess }) => {
  const [tab, setTab] = useState<Tab>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [form, setForm] = useState<FormData>(emptyForm);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const setField = (key: keyof FormData, value: string) => setForm(current => ({ ...current, [key]: value }));

  const switchTab = (next: Tab) => { setTab(next); setError(''); setSuccess(''); };
  const signIn = async (event: React.FormEvent) => {
    event.preventDefault(); setError(''); setSuccess('');
    if (!email.trim() || !password) return setError('Enter your registered email and password.');
    setBusy(true);
    try {
      const result = await authService.loginWithCredentials(email, password, 'recruiter');
      if (!result.success) return setError(result.error || 'Invalid email or password.');
      if (result.user?.role !== 'recruiter') return setError('This account is not registered as a recruiter.');
      onSuccess('recruiter'); onClose();
    } finally { setBusy(false); }
  };

  const register = async (event: React.FormEvent) => {
    event.preventDefault(); setError(''); setSuccess('');
    if (Object.entries(form).some(([key, value]) => key !== 'companyWebsite' && !value.trim())) return setError('Complete all required fields.');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email.trim())) return setError('Enter a valid email address.');
    if (form.password.length < 8) return setError('Password must be at least 8 characters.');
    if (form.password !== form.confirmPassword) return setError('Password and confirmation do not match.');
    if (!/^[+()\d.\-\s]{7,24}$/.test(form.phone.trim())) return setError('Enter a valid phone number.');
    if (form.companyWebsite.trim()) {
      try { const website = new URL(form.companyWebsite); if (!['http:', 'https:'].includes(website.protocol)) throw new Error(); }
      catch { return setError('Enter a valid company website URL, including https://.'); }
    }
    setBusy(true);
    try {
      const result = await authService.registerRecruiter({
        name: form.name.trim(), email: form.email.trim(), password: form.password, phone: form.phone.trim(),
        organization: form.organization.trim(), designation: form.designation.trim(), industry: form.industry.trim(),
        companyWebsite: form.companyWebsite.trim(), collegeCode: form.collegeCode.trim()
      });
      if (!result.success) return setError(result.error || 'Recruiter registration failed.');
      setEmail(form.email.trim().toLowerCase()); setPassword(''); setForm(emptyForm);
      setTab('signin'); setSuccess('Registration complete. Sign in with your new recruiter account.');
    } finally { setBusy(false); }
  };

  const field = (label: string, key: keyof FormData, type = 'text', required = true, autoComplete?: string) => (
    <label className="block text-xs font-semibold text-[#394A46] dark:text-[#D5E2DF]">
      {label}{required ? ' *' : ''}
      <input className={`${input} mt-1.5`} type={type} value={form[key]} onChange={e => setField(key, e.target.value)} required={required} maxLength={key === 'password' || key === 'confirmPassword' ? 128 : 255} autoComplete={autoComplete} />
    </label>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-xs" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="recruiter-auth-title" className="w-full max-w-xl overflow-hidden rounded-2xl border border-[#E4ECEA] bg-white shadow-2xl dark:border-[#1F333A] dark:bg-[#142024]">
        <header className="flex items-center gap-3 border-b border-[#E4ECEA] bg-[#F7FBFB] px-5 py-4 dark:border-[#1F333A] dark:bg-[#0E171A]">
          <div className="rounded-xl bg-[#EAF7F8] p-2 text-[#2EA396]"><BriefcaseBusiness className="h-5 w-5" /></div>
          <div><h2 id="recruiter-auth-title" className="font-bold text-[#263238] dark:text-white">Recruiter access</h2><p className="mt-0.5 text-xs text-[#687572] dark:text-[#94A3B8]">Sign in or create a recruiter account linked to your institution.</p></div>
          <button type="button" onClick={onClose} aria-label="Close recruiter access" className="ml-auto rounded-lg px-2 py-1 text-xl text-[#687572] hover:bg-white dark:hover:bg-[#1B2B30]">×</button>
        </header>
        <div className="max-h-[82vh] overflow-y-auto p-5">
          <div role="tablist" aria-label="Recruiter authentication" className="mb-5 grid grid-cols-2 gap-1 rounded-xl border border-[#E4ECEA] bg-[#F7FBFB] p-1 dark:border-[#1F333A] dark:bg-[#0E171A]">
            {(['signin', 'register'] as const).map(value => <button key={value} type="button" role="tab" aria-selected={tab === value} onClick={() => switchTab(value)} className={`rounded-lg py-2.5 text-sm font-semibold ${tab === value ? 'bg-white text-[#263238] shadow-sm dark:bg-[#1B2B30] dark:text-white' : 'text-[#687572] dark:text-[#94A3B8]'}`}>{value === 'signin' ? 'Sign In' : 'Register'}</button>)}
          </div>
          {success && <div role="status" className="mb-4 flex gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/30 dark:text-emerald-300"><CheckCircle2 className="h-4 w-4 shrink-0" />{success}</div>}
          {error && <div role="alert" className="mb-4 flex gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700 dark:border-red-800/60 dark:bg-red-950/30 dark:text-red-300"><AlertCircle className="h-4 w-4 shrink-0" />{error}</div>}
          {tab === 'signin' ? (
            <form onSubmit={signIn} className="space-y-4">
              <label className="block text-xs font-semibold text-[#394A46] dark:text-[#D5E2DF]">Email Address<input className={`${input} mt-1.5`} type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} /></label>
              <label className="block text-xs font-semibold text-[#394A46] dark:text-[#D5E2DF]">Password<input className={`${input} mt-1.5`} type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} /></label>
              <button disabled={busy} className="w-full rounded-xl bg-[#58BDB2] px-4 py-3 text-sm font-bold text-white hover:bg-[#48a99f] disabled:cursor-wait disabled:opacity-60">{busy ? 'Signing in…' : 'Sign In'}</button>
            </form>
          ) : (
            <form onSubmit={register} className="space-y-5">
              <fieldset className="space-y-3"><legend className="mb-2 text-sm font-bold text-[#263238] dark:text-white">Personal details</legend><div className="grid gap-3 sm:grid-cols-2">{field('Full Name', 'name', 'text', true, 'name')}{field('Email Address', 'email', 'email', true, 'email')}{field('Password (minimum 8 characters)', 'password', 'password', true, 'new-password')}{field('Confirm Password', 'confirmPassword', 'password', true, 'new-password')}{field('Phone Number', 'phone', 'tel', true, 'tel')}</div></fieldset>
              <fieldset className="space-y-3"><legend className="mb-2 text-sm font-bold text-[#263238] dark:text-white">Professional details</legend><div className="grid gap-3 sm:grid-cols-2">{field('Company Name', 'organization')}{field('Designation', 'designation')}{field('Industry', 'industry')}{field('Company Website', 'companyWebsite', 'url', false, 'url')}</div></fieldset>
              <fieldset><legend className="mb-2 text-sm font-bold text-[#263238] dark:text-white">Institution association</legend>{field('College Code', 'collegeCode', 'text', true)}<p className="mt-1.5 text-[11px] text-[#687572] dark:text-[#94A3B8]">Enter the code issued by your institution’s T&amp;P office. Registration does not create a new institution.</p></fieldset>
              <button disabled={busy} className="w-full rounded-xl bg-[#58BDB2] px-4 py-3 text-sm font-bold text-white hover:bg-[#48a99f] disabled:cursor-wait disabled:opacity-60">{busy ? 'Creating account…' : 'Create Recruiter Account'}</button>
            </form>
          )}
        </div>
      </section>
    </div>
  );
};

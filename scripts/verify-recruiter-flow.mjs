// End-to-end check of: T&P-issued recruiter accounts, access scoping, eligible-student matching,
// persistent shortlists, disabled accounts and login throttling.
// Usage: start the backend (npm run backend) then:  node scripts/verify-recruiter-flow.mjs [http://localhost:4000]
const BASE = process.argv[2] || 'http://localhost:4000';
let passed = 0, failed = 0;
const check = (name, ok, extra = '') => { ok ? passed++ : failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  -> ' + extra}`); };

function client() {
  let cookie = '';
  return async (method, path, body, headers = {}) => {
    const res = await fetch(BASE + path, { method, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...headers }, body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)) });
    const sc = res.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    let data = null; try { data = await res.json(); } catch { /* empty */ }
    return { status: res.status, data };
  };
}
const stamp = Date.now().toString(36);
const anon = client(), tnp = client(), stu = client(), stu2 = client(), rec = client(), rec2 = client();

// --- institution + T&P
let r = await anon('POST', '/api/institutions/register', { collegeName: `Verify College ${stamp}`, name: 'T&P Lead', email: `tnp-${stamp}@v.test`, password: 'pass1234' });
check('T&P institution registers', r.status === 201, JSON.stringify(r.data));
const code = r.data.collegeCode;
r = await tnp('POST', '/api/auth/login', { email: `tnp-${stamp}@v.test`, password: 'pass1234' });
check('T&P can sign in', r.status === 200 && r.data.user.role === 'tnp');

// --- two students: one eligible (registered with "and"), one below the CGPA cut-off
const reg = (c, n, id, cgpa) => c('POST', '/api/auth/register', { name: n, email: `${id.toLowerCase()}-${stamp}@v.test`, password: 'pass1234', role: 'student', studentId: id, collegeName: `Verify College ${stamp}`, collegeCode: code, department: 'Computer Science and Engineering', initialCgpa: cgpa, initialAttendance: 90, initialBacklogs: 0 });
check('Eligible-profile student registers', (await reg(stu, 'Asha Eligible', `E${stamp}`, 8.4)).status === 201);
check('Low-CGPA student registers', (await reg(stu2, 'Ravi Low', `L${stamp}`, 5.1)).status === 201);
r = await stu('GET', '/api/analytics/overview');
check('Student cannot view institution-wide analytics', r.status === 403, String(r.status));
r = await stu2('GET', `/api/ai/runs/E${stamp}`);
check('Student cannot view another student\'s coaching history', r.status === 404, String(r.status));
r = await stu('GET', `/api/students/E${stamp}`);
r = await stu('PUT', `/api/students/E${stamp}`, { ...r.data, Mentor: 'Unauthorized Change', Mentorship_Notes: ['Unauthorized note'] });
check('Student profile updates cannot alter staff-only mentoring fields', r.status === 200 && !r.data.Mentor && !(r.data.Mentorship_Notes || []).includes('Unauthorized note'));
r = await tnp('POST', '/api/notifications', { title: 'Read-state check', message: 'Per-user read state.', type: 'alert' });
const globalNotification = r.data;
const list = await stu('GET', '/api/notifications');
check('Student receives the institution-wide notification as unread', list.status === 200 && list.data.some(n => n.id === globalNotification.id && !n.read));
r = await stu('PATCH', `/api/notifications/${globalNotification.id}`, { read: true });
check('Student can mark their notification read', r.status === 200 && r.data.read);
const secondStudentNotifications = await stu2('GET', '/api/notifications');
check('Notification read state is isolated between students', secondStudentNotifications.data.some(n => n.id === globalNotification.id && !n.read));

// --- drives: published (assigned), published (NOT assigned), draft (assigned)
const driveBody = (company, published) => ({ companyName: company, role: 'SDE', packageLPA: '10 LPA', applicationDeadline: '2099-01-01', status: 'Active', published, eligibility: { minCGPA: 7, maxBacklogs: 0, allowedBranches: ['Computer Science & Engineering'], graduationYear: 2026 } });
const d1 = (await tnp('POST', '/api/drives', driveBody('Acme', true))).data;
const d2 = (await tnp('POST', '/api/drives', driveBody('Globex', true))).data;
const d3 = (await tnp('POST', '/api/drives', driveBody('Draftco', false))).data;
check('T&P created 3 drives', !!(d1?.id && d2?.id && d3?.id));

// --- branch matching bug: "and" vs "&" must NOT block eligibility
r = await stu('GET', '/api/drives');
check('Student sees published drives only (no draft)', r.data.length === 2 && !r.data.some(d => d.id === d3.id), JSON.stringify(r.data?.map(d => d.companyName)));

// --- recruiter accounts are issued by T&P only
r = await anon('POST', '/api/recruiters', { name: 'X', email: 'x@y.z', organization: 'X', password: 'secret1' });
check('Anonymous cannot create recruiter (401)', r.status === 401);
r = await stu('POST', '/api/recruiters', { name: 'X', email: 'x@y.z', organization: 'X', password: 'secret1' });
check('Student cannot create recruiter (403)', r.status === 403);
r = await anon('POST', '/api/auth/register', { name: 'Self', email: `self-${stamp}@v.test`, password: 'pass1234', role: 'recruiter', collegeName: `Verify College ${stamp}`, collegeCode: code });
check('Recruiter self-registration is refused', r.status === 403);
r = await tnp('POST', '/api/recruiters', { name: 'Rita Recruiter', email: `rita-${stamp}@acme.test`, organization: 'Acme', password: 'recruiter1', driveIds: [d1.id, d3.id] });
check('T&P creates recruiter', r.status === 201 && r.data.role === 'recruiter', JSON.stringify(r.data));
const recruiterId = r.data.id;
r = await tnp('POST', '/api/recruiters', { name: 'Dup', email: `rita-${stamp}@acme.test`, organization: 'Acme', password: 'recruiter1' });
check('Duplicate recruiter e-mail rejected (409)', r.status === 409);
r = await tnp('POST', '/api/recruiters', { name: 'Weak', email: `weak-${stamp}@acme.test`, organization: 'Acme', password: '123' });
check('Weak recruiter password rejected (400)', r.status === 400);

// --- sign-in rules
r = await rec('POST', '/api/auth/login', { email: `rita-${stamp}@acme.test`, password: 'wrong' });
check('Wrong password refused (401)', r.status === 401);
r = await rec('POST', '/api/auth/login', { email: `rita-${stamp}@acme.test`, password: 'recruiter1' });
check('Recruiter signs in with issued credentials', r.status === 200 && r.data.user.role === 'recruiter');

// --- recruiter data scope
r = await rec('GET', '/api/drives');
check('Recruiter sees ONLY assigned + published drive', r.status === 200 && r.data.length === 1 && r.data[0].id === d1.id, JSON.stringify(r.data?.map(d => d.companyName)));
r = await rec('GET', '/api/students');
const ids = (r.data || []).map(s => s.Student_ID);
check('Recruiter sees the eligible student ("and" vs "&" branch matches)', ids.includes(`E${stamp}`.toUpperCase()), JSON.stringify(ids));
check('Recruiter does NOT see the ineligible student', !ids.includes(`L${stamp}`.toUpperCase()));
const view = (r.data || [])[0] || {};
check('Recruiter view hides email/phone/mentor data', !('Email' in view) && !('Phone' in view) && !('Mentor' in view) && !('Mentorship_Notes' in view), Object.keys(view).join(','));
r = await rec('GET', `/api/students/L${stamp}`);
check('Recruiter cannot open an ineligible student (404)', r.status === 404);

// --- recruiter is read-only
for (const [m, p, b] of [['POST', '/api/drives', driveBody('Hack', true)], ['PUT', `/api/students/E${stamp}`, { CGPA: 10 }], ['GET', '/api/analytics/overview'], ['POST', '/api/ai/readiness', { studentId: `E${stamp}` }], ['POST', '/api/tnp/clean-slate'], ['GET', '/api/users']]) {
  const x = await rec(m, p, b); check(`Recruiter blocked: ${m} ${p}`, x.status === 403, String(x.status));
}

// --- persistent shortlist
r = await rec('POST', '/api/recruiter/shortlist', { studentId: `E${stamp}`, driveId: d1.id, shortlisted: true });
check('Recruiter shortlists eligible student', r.status === 200 && r.data.length === 1, JSON.stringify(r.data));
r = await rec('POST', '/api/recruiter/shortlist', { studentId: `L${stamp}`, driveId: d1.id, shortlisted: true });
check('Cannot shortlist an ineligible student', r.status === 404);
r = await rec('POST', '/api/recruiter/shortlist', { studentId: `E${stamp}`, driveId: d2.id, shortlisted: true });
check('Cannot shortlist on an unassigned drive (403)', r.status === 403);
r = await rec('GET', '/api/recruiter/shortlist');
check('Shortlist is stored on the server', r.data.length === 1);
r = await tnp('GET', '/api/shortlists');
check('T&P can see recruiter shortlists', r.status === 200 && r.data.length === 1 && r.data[0].organization === 'Acme');
r = await tnp('GET', '/api/recruiters');
check('T&P recruiter list shows shortlist count', r.data.find(x => x.id === recruiterId)?.shortlistCount === 1);

// --- revoke access
r = await tnp('PATCH', `/api/recruiters/${recruiterId}`, { active: false });
check('T&P disables recruiter', r.status === 200 && r.data.active === false);
r = await rec('GET', '/api/drives');
check('Disabled recruiter\'s existing session stops working (401)', r.status === 401, String(r.status));
r = await rec2('POST', '/api/auth/login', { email: `rita-${stamp}@acme.test`, password: 'recruiter1' });
check('Disabled recruiter cannot sign in (403)', r.status === 403, String(r.status));
r = await tnp('PATCH', `/api/recruiters/${recruiterId}`, { active: true, driveIds: [d2.id] });
r = await rec2('POST', '/api/auth/login', { email: `rita-${stamp}@acme.test`, password: 'recruiter1' });
check('Re-enabled recruiter signs in again', r.status === 200);
r = await rec2('GET', '/api/drives');
check('Changed assignment takes effect immediately', r.data.length === 1 && r.data[0].id === d2.id);

// --- unauthenticated access
for (const p of ['/api/students', '/api/drives', '/api/applications', '/api/recruiters', '/api/shortlists']) {
  const x = await anon('GET', p); check(`Anonymous refused: GET ${p}`, x.status === 401, String(x.status));
}
r = await anon('GET', '/api/health');
check('Health endpoint exposes no record counts', r.status === 200 && !('counts' in r.data));

// --- login throttle
let last;
for (let i = 0; i < 6; i++) last = await anon('POST', '/api/auth/login', { email: `brute-${stamp}@v.test`, password: `bad${i}` });
check('Repeated wrong passwords are throttled (429)', last.status === 429, String(last.status));

// --- delete recruiter
r = await tnp('DELETE', `/api/recruiters/${recruiterId}`);
check('T&P deletes recruiter', r.status === 200);
r = await rec2('POST', '/api/auth/login', { email: `rita-${stamp}@acme.test`, password: 'recruiter1' });
check('Deleted recruiter cannot sign in', r.status === 401);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

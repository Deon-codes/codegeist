import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react';
import { Icon, type IconName } from '../components/icons';
import { messageOf, request, useAuth } from './auth';

export function Logo({ className = 'size-6' }: { className?: string }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round"><path d="M12 2l9 5v10l-9 5-9-5V7zM3 7l18 10M21 7L3 17" /></svg>;
}

const POINTS: { icon: IconName; text: string }[] = [
  { icon: 'message', text: 'Promises from meetings become tasks with an owner and a date' },
  { icon: 'clock', text: 'Daily progress shows early when a deadline will slip' },
  { icon: 'drift', text: 'Work is checked against what the client approved' },
];
function Page({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className="grid min-h-dvh bg-backdrop lg:p-3">
      <div className="grid overflow-hidden bg-frame lg:grid-cols-2 lg:rounded-[28px]">
        <section className="flex flex-col gap-8 bg-[#0a2472] px-6 py-8 text-white sm:px-12 lg:m-2 lg:justify-between lg:rounded-[22px] lg:py-12">
          <p className="flex items-center gap-2.5 text-[15px] font-semibold"><Logo />ChronoSync</p>
          <p className="max-w-md text-[32px] leading-[1.1] font-light tracking-tight text-balance sm:text-5xl">Meetings end. Commitments don’t.</p>
          <ul className="grid gap-3.5 text-[#c9dcff] max-lg:hidden">
            {POINTS.map((p) => <li key={p.icon} className="flex items-center gap-3"><Icon name={p.icon} />{p.text}</li>)}
          </ul>
        </section>
        <main className="grid content-center justify-items-center px-6 py-10">
          <div className="w-full max-w-sm">
            <h1 className="text-[28px] leading-tight font-semibold tracking-tight">{title}</h1>
            <p className="mt-1.5 text-muted">{subtitle}</p>
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}

function PasswordField({ label, value, onChange, error, isNew }: { label: string; value: string; onChange(value: string): void; error?: string; isNew?: boolean }) {
  const [shown, setShown] = useState(false);
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[13px] font-medium">{label}</label>
      <div className="relative">
        <input id={id} type={shown ? 'text' : 'password'} autoComplete={isNew ? 'new-password' : 'current-password'} value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-error` : undefined} className="field w-full py-2.5 pr-16 text-sm" />
        <button type="button" onClick={() => setShown(!shown)} aria-label={shown ? 'Hide password' : 'Show password'} className="absolute inset-y-1 right-1 rounded-lg px-2.5 text-[13px] font-medium text-muted hover:bg-hover hover:text-ink">{shown ? 'Hide' : 'Show'}</button>
      </div>
      {error && <p id={`${id}-error`} className="mt-1.5 text-[13px] text-bad-text">{error}</p>}
    </div>
  );
}
const Submit = ({ busy, children }: { busy: boolean; children: ReactNode }) => (
  <button disabled={busy} className="btn btn-primary w-full justify-center py-2.5 text-sm">{busy ? 'One moment…' : children}</button>
);
const Problem = ({ children }: { children: ReactNode }) => <p role="alert" className="rounded-xl bg-bad-soft px-3.5 py-2.5 text-[13px] text-bad-text">{children}</p>;

export function LoginPage({ ended }: { ended: boolean }) {
  const { refresh } = useAuth();
  const emailId = useId();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  // Google sends people back here with a reason when it could not sign them in.
  const [problem, setProblem] = useState(() => new URLSearchParams(location.hash.split('?')[1]).get('error'));
  const [busy, setBusy] = useState(false);
  const [google, setGoogle] = useState(false);
  useEffect(() => { request<{ google: boolean }>('auth/config').then((c) => setGoogle(c.google), () => {}); }, []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const found = {
      ...(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) && { email: 'Enter your work email, such as name@company.com.' }),
      ...(!password && { password: 'Enter your password.' }),
    };
    setErrors(found);
    setProblem(null);
    if (Object.keys(found).length) return;
    setBusy(true);
    try {
      await request('auth/login', 'POST', { email, password });
      await refresh();
    } catch (reason) {
      setProblem(messageOf(reason));
      setPassword('');
      setBusy(false);
    }
  };
  return (
    <Page title="Sign in" subtitle="Use the account your team set up for you.">
      <form noValidate onSubmit={submit} className="mt-8 grid gap-4">
        {ended && !problem && <p role="status" className="rounded-xl bg-sunken px-3.5 py-2.5 text-[13px]">Your session ended. Sign in again to continue.</p>}
        {problem && <Problem>{problem}</Problem>}
        <div>
          <label htmlFor={emailId} className="mb-1.5 block text-[13px] font-medium">Work email</label>
          <input id={emailId} type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={Boolean(errors.email)} aria-describedby={errors.email ? `${emailId}-error` : undefined} className="field w-full py-2.5 text-sm" />
          {errors.email && <p id={`${emailId}-error`} className="mt-1.5 text-[13px] text-bad-text">{errors.email}</p>}
        </div>
        <PasswordField label="Password" value={password} onChange={setPassword} error={errors.password} />
        <Submit busy={busy}>Sign in</Submit>
      </form>
      {google && (
        <>
          <p className="my-4 flex items-center gap-3 text-xs text-muted before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">or</p>
          <a href="/api/auth/google" className="btn w-full justify-center py-2.5 text-sm">
            <svg aria-hidden="true" viewBox="0 0 48 48" className="size-[18px]">
              <path fill="#EA4335" d="M24 9.500c3.540 0 6.710 1.220 9.210 3.600l6.850-6.850C35.900 2.380 30.470 0 24 0 14.620 0 6.510 5.380 2.560 13.220l7.980 6.190C12.430 13.720 17.740 9.500 24 9.500z" />
              <path fill="#4285F4" d="M46.980 24.550c0-1.570-.150-3.090-.380-4.550H24v9.020h12.940c-.580 2.960-2.260 5.480-4.780 7.180l7.730 6c4.510-4.180 7.090-10.360 7.090-17.650z" />
              <path fill="#FBBC05" d="M10.530 28.590c-.480-1.450-.760-2.990-.760-4.590s.270-3.140.760-4.590l-7.980-6.190C.920 16.460 0 20.120 0 24c0 3.880.920 7.540 2.560 10.780l7.970-6.190z" />
              <path fill="#34A853" d="M24 48c6.480 0 11.930-2.130 15.890-5.810l-7.730-6c-2.150 1.450-4.920 2.300-8.160 2.300-6.260 0-11.570-4.220-13.470-9.910l-7.980 6.190C6.510 42.620 14.620 48 24 48z" />
            </svg>
            Continue with Google
          </a>
        </>
      )}
      <p className="mt-6 text-[13px] text-muted">Forgot your password, or new here? Ask your workspace administrator for a sign-in link.</p>
    </Page>
  );
}

/** Opened from a one-time link. The link decides who the person is and what they may do. */
export function InvitationPage({ token }: { token: string }) {
  const { refresh } = useAuth();
  const [invitation, setInvitation] = useState<{ email: string; name: string; role: string; reset: boolean } | null>(null);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string>();
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { request<NonNullable<typeof invitation>>('auth/invitation', 'POST', { token }).then(setInvitation, (reason) => setProblem(messageOf(reason))); }, [token]);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (password.length < 12) { setError('Use at least 12 characters.'); return; }
    setError(undefined);
    setBusy(true);
    try {
      await request('auth/invitation/accept', 'POST', { token, password });
      // The used link leaves the address bar and the history entry.
      history.replaceState(null, '', '#/login');
      await refresh();
    } catch (reason) { setProblem(messageOf(reason)); setBusy(false); }
  };
  if (!invitation) {
    return <Page title={problem ? 'This link does not work' : 'Checking your link…'} subtitle={problem ?? ''}>{problem && <a className="btn mt-6" href="#/login">Go to sign in</a>}</Page>;
  }
  return (
    <Page title={invitation.reset ? 'Choose a new password' : `Welcome, ${invitation.name.split(' ')[0]}`} subtitle={invitation.reset ? `For ${invitation.email}. This signs you out everywhere else.` : `Choose a password for ${invitation.email}.`}>
      <form noValidate onSubmit={submit} className="mt-8 grid gap-4">
        {problem && <Problem>{problem}</Problem>}
        <input type="email" autoComplete="username" value={invitation.email} readOnly hidden />
        <PasswordField label="New password, at least 12 characters" value={password} onChange={setPassword} error={error} isNew />
        <Submit busy={busy}>{invitation.reset ? 'Save and sign in' : 'Create my account'}</Submit>
      </form>
    </Page>
  );
}

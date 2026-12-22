import { useState, type FormEvent, type ReactNode } from 'react';
import { messageOf } from './auth';

export const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <label className="grid gap-1.5 content-start text-[13px] font-medium [&>.field]:min-w-0 [&>.field]:font-normal">{label}{children}</label>
);
/** A management form. It shows the server's answer, because the server decides whether the change is allowed. */
export function ActionForm({ submit, onSubmit, onCancel, children }: { submit: string; onSubmit(values: Record<string, string>): Promise<unknown>; onCancel?: () => void; children: ReactNode }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setError(null);
    try {
      await onSubmit(Object.fromEntries([...new FormData(form)].map(([key, value]) => [key, String(value).trim()])));
      form.reset();
    } catch (reason) { setError(messageOf(reason)); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={send} className="grid grid-cols-[repeat(auto-fit,minmax(min(150px,100%),1fr))] gap-3">
      {children}
      <div className="col-span-full flex flex-wrap items-center gap-2">
        <button disabled={busy} className="btn btn-primary">{busy ? 'Saving…' : submit}</button>
        {onCancel && <button type="button" className="btn" onClick={onCancel}>Cancel</button>}
        {error && <p role="alert" className="text-[13px] text-bad-text">{error}</p>}
      </div>
    </form>
  );
}
export const PriorityOptions = () => <>{['critical', 'high', 'medium', 'low'].map((p) => <option key={p} value={p}>{p[0]!.toUpperCase() + p.slice(1)}</option>)}</>;

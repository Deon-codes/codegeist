import type { ReactNode } from 'react';
import { Icon, type IconName } from './icons';
import type { ProjectSnapshot } from '../types/project';
import type { RiskLevel, SourceRef } from '../types/shared';

const TONES = {
  good: { dot: 'bg-good', text: 'text-good-text' },
  warning: { dot: 'bg-warn', text: 'text-warn-text' },
  bad: { dot: 'bg-bad', text: 'text-bad-text' },
  critical: { dot: 'bg-critical', text: 'text-critical-text' },
  neutral: { dot: 'bg-idle', text: 'text-muted' },
};
export type Tone = keyof typeof TONES;

export function Status({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1.5 text-[13px] font-medium whitespace-nowrap ${TONES[tone].text}`}>
      <span aria-hidden="true" className={`size-[7px] shrink-0 rounded-full ${TONES[tone].dot}`} />{children}
    </span>
  );
}

export const RISK: Record<RiskLevel, { label: string; tone: Tone }> = {
  low: { label: 'Low', tone: 'good' },
  medium: { label: 'Medium', tone: 'warning' },
  high: { label: 'High', tone: 'bad' },
  critical: { label: 'Critical', tone: 'critical' },
  unknown: { label: 'No forecast', tone: 'neutral' },
};
export const RiskBadge = ({ level }: { level: RiskLevel }) => <Status tone={RISK[level].tone}>{RISK[level].label}</Status>;

export function PageHeader({ title, subtitle, children }: { title: ReactNode; subtitle: ReactNode; children?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-3 pt-6 pb-4">
      <div>
        <h1 className="text-[28px] leading-tight font-semibold tracking-tight">{title}</h1>
        <p className="mt-1 text-[13px] text-muted">{subtitle}</p>
      </div>
      {children}
    </header>
  );
}

interface CardProps {
  title?: string; icon?: IconName; hint?: string; action?: ReactNode; id?: string; children: ReactNode;
  /** Makes the card foldable. Use it for detail most people do not need first. */
  fold?: 'open' | 'closed';
}
export function Card({ title, icon, hint, action, id, fold, children }: CardProps) {
  const heading = (
    <div className="flex items-center gap-2.5">
      {fold ? <Icon name="chevron" className="size-4 text-muted group-open:rotate-90" /> : icon && <Icon name={icon} />}
      <div>
        <h3 className="text-[15px] font-semibold">{title}</h3>
        {hint && <p className="mt-0.5 text-[13px] text-muted">{hint}</p>}
      </div>
    </div>
  );
  if (fold) {
    return (
      <details id={id} open={fold === 'open'} className="card group">
        <summary className="cursor-pointer list-none px-5 py-3.5 [&::-webkit-details-marker]:hidden">{heading}</summary>
        <div className="border-t border-line p-5">{children}</div>
      </details>
    );
  }
  return (
    <section id={id} className="card">
      {title && <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 pt-4">{heading}{action}</div>}
      <div className="px-5 pt-4 pb-5">{children}</div>
    </section>
  );
}

const STAT_LOOKS = {
  plain: { card: 'card', soft: 'text-muted', icon: 'bg-sunken' },
  brand: { card: 'card !bg-brand text-on-brand', soft: '', icon: 'bg-white/20' },
  inverse: { card: 'card !bg-inverse text-on-inverse', soft: 'text-inverse-muted', icon: 'bg-current/15' },
};
export function Stat({ icon, label, value, note, look = 'plain' }: { icon: IconName; label: string; value: ReactNode; note: ReactNode; look?: keyof typeof STAT_LOOKS }) {
  const { card, soft, icon: iconLook } = STAT_LOOKS[look];
  return (
    <div className={`${card} p-5`}>
      <div className="flex items-start justify-between gap-3">
        <p className="text-[13px] font-medium">{label}</p>
        <span className={`grid size-8 shrink-0 place-items-center rounded-full ${iconLook}`}><Icon name={icon} className="size-4" /></span>
      </div>
      <div className="figure mt-3 text-[30px] leading-tight">{value}</div>
      <div className={`mt-1 text-[13px] ${soft}`}>{note}</div>
    </div>
  );
}

export function Progress({ percent, label, on }: { percent: number; label: string; on?: 'brand' }) {
  return (
    <span role="img" aria-label={`${label}: ${Math.round(percent)}%`} className={`block h-1.5 w-full min-w-16 overflow-hidden rounded-full ${on ? 'bg-white/30' : 'bg-track'}`}>
      <span className={`block h-full rounded-full ${on ? 'bg-white' : 'bg-brand'}`} style={{ width: `${percent}%` }} />
    </span>
  );
}

export function Sources({ sources }: { sources: SourceRef[] }) {
  const unique = [...new Map(sources.map((s) => [s.evidenceId, s])).values()];
  if (!unique.length) return null;
  return (
    <ul className="flex flex-wrap gap-x-3 gap-y-1 text-[13px]">
      {unique.map((s) => (
        <li key={s.evidenceId}>
          {/^https?:\/\//.test(s.url)
            ? <a className="link" href={s.url} target="_blank" rel="noreferrer">{s.title}</a>
            : s.title}
        </li>
      ))}
    </ul>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-xl bg-sunken px-4 py-8 text-center">
      <p className="font-medium">{title}</p>
      {children && <div className="mx-auto mt-1 max-w-prose text-[13px] text-muted">{children}</div>}
    </div>
  );
}

export function Legend({ items }: { items: { label: string; color: string; dashed?: boolean }[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5">
          <span aria-hidden="true" className="w-4 border-t-[3px]" style={{ borderColor: i.color, borderStyle: i.dashed ? 'dashed' : 'solid' }} />
          {i.label}
        </li>
      ))}
    </ul>
  );
}

export const personName = (snapshot: ProjectSnapshot, id: string) => snapshot.people.find((p) => p.personId === id)?.name ?? id;
export const namesOf = (snapshot: ProjectSnapshot, ids: string[]) => ids.map((id) => personName(snapshot, id)).join(', ') || 'Unassigned';
export const oneDecimal = (n: number) => String(Number(n.toFixed(1)));

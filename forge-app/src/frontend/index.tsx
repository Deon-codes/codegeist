import React, { useCallback, useEffect, useState } from 'react';
import ForgeReconciler, {
  Box, Button, Heading, Inline, Link, Lozenge, SectionMessage, Select, Stack, Strong, Tab, TabList, TabPanel, Tabs, Text, Textfield, TextArea,
} from '@forge/react';
import { invoke } from '@forge/bridge';

type Project = { key: string; name: string };
type Boot = { role: string; accountId: string; modules: string[]; projects: Project[] };

const call = (fn: string, payload?: Record<string, unknown>) => invoke(fn, payload) as Promise<any>;
const msg = (e: unknown) => (e instanceof Error ? e.message : typeof e === 'string' ? e : JSON.stringify(e));
const today = () => new Date().toISOString().slice(0, 10);

/** Loads from the backend, with a visible loading and error state. */
function useLoad<T>(fn: string, payload: Record<string, unknown>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const reload = useCallback(() => {
    setLoading(true); setError(null);
    call(fn, payload).then((r) => setData(r as T)).catch((e) => setError(msg(e))).finally(() => setLoading(false));
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(reload, [reload]);
  return { data, error, loading, reload };
}

const Status = ({ error, loading }: { error: string | null; loading: boolean }) =>
  error ? <SectionMessage appearance="error" title="Something went wrong"><Text>{error}</Text></SectionMessage>
    : loading ? <Text>Loading…</Text> : null;

function useAction(after: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const run = async (fn: string, payload: Record<string, unknown>, ok?: (r: any) => string) => {
    setBusy(true); setError(null); setNote(null);
    try { const r = await call(fn, payload); if (ok) setNote(ok(r)); after(); } catch (e) { setError(msg(e)); } finally { setBusy(false); }
  };
  const feedback = (
    <>
      {error ? <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage> : null}
      {note ? <SectionMessage appearance="success"><Text>{note}</Text></SectionMessage> : null}
    </>
  );
  return { run, busy, feedback };
}

const list = (items: { text: string }[] | undefined) => (items ?? []).map((i, n) => <Text key={n}>• {i.text}</Text>);

/* ------------------------------------------------------------ My Work (Member 1) */
function MyWork({ boot, project }: { boot: Boot; project: string }) {
  const { data, error, loading, reload } = useLoad<any[]>('getCommitments', {}, []);
  const act = useAction(reload);
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(today());
  const [transcript, setTranscript] = useState('');
  const canAdd = boot.role !== 'employee';
  return (
    <Stack space="space.200">
      {canAdd ? (
        <Stack space="space.100">
          <Heading size="small">Add a meeting</Heading>
          <Text>Paste the transcript or notes. ChronoSync finds who committed to what. Nothing is written to Jira until you confirm and sync.</Text>
          <Textfield placeholder="Meeting title" value={title} onChange={(e) => setTitle(e.target.value)} />
          <Textfield placeholder="Date, e.g. 2026-12-22" value={date} onChange={(e) => setDate(e.target.value)} />
          <TextArea placeholder={'Summary: ...\nAction: Review checklist | assignee: Dev One | due: 2026-12-24 | priority: high'} value={transcript} onChange={(e) => setTranscript(e.target.value)} />
          <Inline><Button appearance="primary" isDisabled={act.busy || !project}
            onClick={() => act.run('addMeeting', { title, date, projectId: project, transcript }, (r) => `Found ${r.found} commitment(s).`)}>Find commitments</Button></Inline>
          {!project ? <Text>Choose a project above first.</Text> : null}
        </Stack>
      ) : null}
      {act.feedback}
      <Status error={error} loading={loading} />
      {data && data.length === 0 ? <Text>No commitments yet. Add a meeting to create the first ones.</Text> : null}
      {(data ?? []).map((c) => (
        <Box key={c.commitmentId} padding="space.100">
          <Stack space="space.050">
            <Inline space="space.100" alignBlock="center">
              <Strong>{c.title}</Strong>
              <Lozenge appearance={c.confirmationStatus === 'confirmed' ? 'success' : 'inprogress'}>{c.confirmationStatus}</Lozenge>
              {c.status === 'completed' ? <Lozenge appearance="success">done</Lozenge> : null}
              {c.jiraIssueKey ? <Lozenge appearance="new">{c.jiraIssueKey}</Lozenge> : null}
            </Inline>
            <Text>{[c.assigneeName ?? c.assigneeId ?? 'unassigned', c.dueDate ? `due ${c.dueDate}` : 'no due date', c.priority ?? 'no priority'].join(' · ')}</Text>
            {c.sourceExcerpt ? <Text>“{c.sourceExcerpt}”</Text> : null}
            {(c.conflictFlags ?? []).map((f: string) => <Text key={f}>⚠ {f}</Text>)}
            <Inline space="space.100">
              {c.confirmationStatus !== 'confirmed' ? (
                <Button isDisabled={act.busy} onClick={() => act.run('confirmCommitment', { commitmentId: c.commitmentId, assigneeId: c.assigneeId ?? boot.accountId, dueDate: c.dueDate, priority: c.priority, projectId: c.projectId ?? project })}>Confirm</Button>
              ) : null}
              {c.confirmationStatus === 'confirmed' && !c.jiraIssueKey ? (
                <Button isDisabled={act.busy} onClick={() => act.run('syncCommitment', { commitmentId: c.commitmentId }, (r) => `Created ${r.jiraIssueKey} in Jira.`)}>Sync to Jira</Button>
              ) : null}
              {c.status !== 'completed' ? <Button appearance="subtle" isDisabled={act.busy} onClick={() => act.run('completeCommitment', { commitmentId: c.commitmentId })}>Mark done</Button> : null}
            </Inline>
          </Stack>
        </Box>
      ))}
    </Stack>
  );
}

/* ------------------------------------------------------- Daily Brief (Member 2) */
function DailyBrief({ project }: { project: string }) {
  const { data: d, error, loading } = useLoad<any>('getDaily', { projectKey: project, days: 7 }, [project]);
  if (error || loading || !d) return <Status error={error} loading={loading} />;
  const warn = (d.snapshotWarnings ?? []) as { message: string }[];
  return (
    <Stack space="space.200">
      <Inline space="space.100" alignBlock="center">
        <Lozenge appearance={d.isDemoData ? 'moved' : 'success'}>{d.source.label}</Lozenge>
        <Lozenge appearance={d.overview.pulse === 'at_risk' ? 'removed' : d.overview.pulse === 'needs_attention' ? 'inprogress' : 'success'}>{String(d.overview.pulse).replace('_', ' ')}</Lozenge>
        <Text>{d.range.label}</Text>
      </Inline>
      <Text>{d.overview.pulseExplanation}</Text>
      <Text>{`${d.overview.totalCompleted} completed · ${d.overview.inProgressWork} in progress · ${d.overview.pendingWork} pending · ${d.overview.activeBlockers} blocker(s)`}</Text>
      <Heading size="small">Achieved</Heading>{list(d.brief.achieved)}{d.brief.achieved.length === 0 ? <Text>Nothing completed in this period.</Text> : null}
      <Heading size="small">Blocked</Heading>{list(d.brief.blocked)}{d.brief.blocked.length === 0 ? <Text>No blockers.</Text> : null}
      <Heading size="small">Needs attention</Heading>{list(d.brief.needsAttention)}
      <Heading size="small">Functional outcomes</Heading>
      {d.outcomes.length === 0 ? <Text>No epics found. Group work under an epic to see outcomes.</Text> : null}
      {d.outcomes.map((o: any) => (
        <Text key={o.id}><Strong>{o.title}</Strong>{` — ${o.progress.completed}/${o.progress.total} done`}{o.unmetCriteria.length ? `. Still open: ${o.unmetCriteria.join('; ')}` : ''}</Text>
      ))}
      {d.brief.inferredRisks.length ? <><Heading size="small">Inferred risks</Heading>{d.brief.inferredRisks.map((r: string) => <Text key={r}>• {r}</Text>)}</> : null}
      {warn.length ? <SectionMessage appearance="warning" title="Data gaps">{warn.map((w, i) => <Text key={i}>{w.message}</Text>)}</SectionMessage> : null}
    </Stack>
  );
}

/* ------------------------------------------------------- Deadlines (Member 3) */
function Deadlines({ project }: { project: string }) {
  const { data, error, loading, reload } = useLoad<any[]>('getForecast', { projectKey: project }, [project]);
  const act = useAction(reload);
  const [client, setClient] = useState('');
  const [date, setDate] = useState('');
  const [reason, setReason] = useState('');
  const risk = (r: string) => (r === 'critical' || r === 'high' ? 'removed' : r === 'medium' ? 'inprogress' : r === 'low' ? 'success' : 'default');
  return (
    <Stack space="space.200">
      <Status error={error} loading={loading} />
      {data && data.length === 0 ? <SectionMessage appearance="discovery" title="No forecast yet"><Text>A forecast needs a client-approved deadline. Set one below.</Text></SectionMessage> : null}
      {(data ?? []).map((f) => (
        <Stack key={f.forecastId} space="space.100">
          <Inline space="space.100" alignBlock="center">
            <Heading size="small">{f.projectId}</Heading>
            <Lozenge appearance={risk(f.riskLevel)}>{f.riskLevel} risk</Lozenge>
          </Inline>
          <Text>{`Approved deadline ${f.approvedDeadline} · predicted ${f.predictedCompletionDate ?? 'unknown'} · ${f.predictedDelayDays == null ? 'delay unknown' : f.predictedDelayDays === 0 ? 'on time' : `${f.predictedDelayDays} working day(s) late`}`}</Text>
          {f.criticalPath.length ? <Text>Critical path: {f.criticalPath.join(' → ')}</Text> : null}
          {f.blockedTasks.length ? <Text>Blocked: {f.blockedTasks.join(', ')}</Text> : null}
          {f.rootCauses.map((c: string, i: number) => <Text key={`c${i}`}>Cause: {c}</Text>)}
          {f.recommendations.map((c: string, i: number) => <Text key={`r${i}`}>Recommendation: {c}</Text>)}
        </Stack>
      ))}
      <Heading size="small">Client-approved deadline</Heading>
      <Textfield placeholder="Client name" value={client} onChange={(e) => setClient(e.target.value)} />
      <Textfield placeholder="Deadline, e.g. 2027-01-31" value={date} onChange={(e) => setDate(e.target.value)} />
      <Textfield placeholder="Reason or source (optional)" value={reason} onChange={(e) => setReason(e.target.value)} />
      <Inline><Button isDisabled={act.busy || !project} onClick={() => act.run('setDeadline', { projectKey: project, client, date, reason }, () => 'Deadline recorded.')}>Save deadline</Button></Inline>
      {act.feedback}
    </Stack>
  );
}

/* ------------------------------------------------------------ Drift (Member 4) */
const verdictColor = (v: string) => (v === 'Met' ? 'success' : v === 'Partial' ? 'inprogress' : v === 'Approved change' ? 'moved' : v === 'Unverified' ? 'default' : 'removed');
function Drift({ project }: { project: string }) {
  const { data, error, loading, reload } = useLoad<any>('getDrift', { projectKey: project }, [project]);
  const act = useAction(reload);
  const [title, setTitle] = useState('Client requirements');
  const [text, setText] = useState('');
  if (error || loading || !data) return <Status error={error} loading={loading} />;
  const { state, result } = data;
  const report = result.report;
  return (
    <Stack space="space.200">
      <Text>{state.baselineVersion ? `Baseline version ${state.baselineVersion} · ${state.criteriaCount} approved criteria` : 'No approved baseline yet.'}</Text>
      {state.drafts.length ? (
        <Stack space="space.100">
          <Heading size="small">Proposed requirements — review, then approve</Heading>
          {state.drafts.map((d: any) => (
            <Stack key={d.requirementId} space="space.050"><Strong>{d.title}</Strong>{d.criteria.map((c: any) => <Text key={c.id}>• {c.text}</Text>)}</Stack>
          ))}
          <Inline><Button appearance="primary" isDisabled={act.busy} onClick={() => act.run('approveBaseline', { projectKey: project }, () => 'Baseline approved.')}>Approve as baseline</Button></Inline>
        </Stack>
      ) : null}
      {!state.drafts.length ? (
        <Stack space="space.100">
          <Heading size="small">{state.baselineVersion ? 'Replace requirements' : 'Add the client requirements'}</Heading>
          <Text>Use numbered headings with bullets, e.g. “2.1 Secure sign-in” then “- Users can log in with email”.</Text>
          <Textfield placeholder="Document title" value={title} onChange={(e) => setTitle(e.target.value)} />
          <TextArea placeholder={'2.1 Secure sign-in\n- Users can log in with email and password\n- Users can reset a password by email'} value={text} onChange={(e) => setText(e.target.value)} />
          <Inline><Button isDisabled={act.busy || !project} onClick={() => act.run('proposeBaseline', { projectKey: project, title, text }, () => 'Review the proposed requirements, then approve.')}>Propose requirements</Button></Inline>
        </Stack>
      ) : null}
      {act.feedback}
      {report ? (
        <Stack space="space.150">
          <Heading size="small">Delivery audit</Heading>
          <Text>{`Evidence from: ${result.evidenceSources.join(', ')}. Not connected: ${result.notConnected.join(', ')}.`}</Text>
          {report.findings.map((f: any) => (
            <Stack key={f.id} space="space.050">
              <Inline space="space.100" alignBlock="center"><Lozenge appearance={verdictColor(f.verdict)}>{f.verdict}</Lozenge><Strong>{f.criterionText}</Strong></Inline>
              <Text>{f.rationale}</Text>
              {f.origin ? <Text>Earliest origin: {f.origin.summary} ({String(f.origin.recordedAt).slice(0, 10)})</Text> : null}
              <Inline space="space.100">{f.sources.map((s: any) => <Link key={s.evidenceId} href={s.url} openNewTab>{s.title}</Link>)}</Inline>
            </Stack>
          ))}
          {report.unrequestedFeatures.length ? <Heading size="small">Delivered but not requested</Heading> : null}
          {report.unrequestedFeatures.map((u: any) => <Text key={u.id}>• {u.title}</Text>)}
        </Stack>
      ) : null}
    </Stack>
  );
}

/* ------------------------------------------------------------------- Setup (admin) */
function Setup({ project }: { project: string }) {
  const act = useAction(() => undefined);
  const estimate = useAction(() => undefined);
  const [armed, setArmed] = useState(false);
  return (
    <Stack space="space.150">
      <Heading size="small">Create test data in Jira</Heading>
      <Text>Adds one epic and four linked tasks (one done, one in progress, a blocking chain) to the selected project, plus an approved deadline in two weeks. This writes to Jira.</Text>
      {!project ? <Text>Choose a project above first.</Text> : null}
      {armed ? <SectionMessage appearance="warning"><Text>{`This will create 5 issues in ${project}. Click again to confirm.`}</Text></SectionMessage> : null}
      <Inline space="space.100">
        <Button appearance={armed ? 'danger' : 'default'} isDisabled={act.busy || !project}
          onClick={() => { if (!armed) { setArmed(true); return; } setArmed(false); act.run('seedDemoProject', { projectKey: project }, (r) => `Created ${r.tasks.length + (r.epicKey ? 1 : 0)} issues: ${[r.epicKey, ...r.tasks.map((t: any) => t.key)].filter(Boolean).join(', ')}.`); }}>
          {armed ? 'Yes, create the issues' : 'Create test data'}
        </Button>
        {armed ? <Button appearance="subtle" onClick={() => setArmed(false)}>Cancel</Button> : null}
      </Inline>
      {act.feedback}
      <Heading size="small">Add default estimates</Heading>
      <Text>The forecast needs an estimate on every open task. This gives each open task without one a 1 day estimate in Jira. It writes to Jira.</Text>
      <Inline><Button isDisabled={estimate.busy || !project} onClick={() => estimate.run('estimateOpenTasks', { projectKey: project, days: 1 }, (r) => `Estimated ${r.estimated.length} task(s)${r.skipped ? `, ${r.skipped} could not be updated` : ''}.`)}>Estimate open tasks</Button></Inline>
      {estimate.feedback}
    </Stack>
  );
}

const TITLES: Record<string, string> = { 'personal-execution': 'My Work', 'daily-contribution': 'Daily Brief', 'deadline-impact': 'Deadlines', 'project-drift': 'Drift' };

function App() {
  const [boot, setBoot] = useState<Boot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [project, setProject] = useState('');
  useEffect(() => {
    call('getBootstrap').then((b: Boot) => { setBoot(b); setProject(b.projects[0]?.key ?? ''); }).catch((e) => setError(msg(e)));
  }, []);
  if (error) return <SectionMessage appearance="error" title="Could not start"><Text>{error}</Text></SectionMessage>;
  if (!boot) return <Text>Loading…</Text>;
  const tabs = [...boot.modules, ...(boot.role === 'admin' ? ['setup'] : [])];
  return (
    <Stack space="space.200">
      <Inline space="space.200" alignBlock="center">
        <Text>Role: {boot.role}</Text>
        {boot.projects.length ? (
          <Select placeholder="Project" options={boot.projects.map((p) => ({ label: `${p.name} (${p.key})`, value: p.key }))}
            defaultValue={{ label: `${boot.projects[0]?.name} (${boot.projects[0]?.key})`, value: boot.projects[0]?.key }}
            onChange={(o: any) => setProject(o?.value ?? '')} />
        ) : null}
      </Inline>
      {boot.projects.length === 0 ? <SectionMessage appearance="discovery" title="No Jira projects yet"><Text>Create a project in Jira (Projects → Create project), then reload this page.</Text></SectionMessage> : null}
      <Tabs id="chronosync-tabs">
        <TabList>{tabs.map((m) => <Tab key={m}>{TITLES[m] ?? 'Setup'}</Tab>)}</TabList>
        {tabs.map((m) => (
          <TabPanel key={m}>
            {m === 'personal-execution' ? <MyWork boot={boot} project={project} />
              : m === 'daily-contribution' ? <DailyBrief project={project} />
              : m === 'deadline-impact' ? <Deadlines project={project} />
              : m === 'project-drift' ? <Drift project={project} />
              : <Setup project={project} />}
          </TabPanel>
        ))}
      </Tabs>
    </Stack>
  );
}

ForgeReconciler.render(<React.StrictMode><App /></React.StrictMode>);

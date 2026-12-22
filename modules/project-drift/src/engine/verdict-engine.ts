import type { ApprovalRecord } from '../contracts/approval';
import type { BaselineEntry, ChangeRequest } from '../contracts/baseline';
import type { EvidenceItem } from '../contracts/evidence';
import type { DriftFinding, DriftOrigin, DriftReport, UnrequestedFeature } from '../contracts/finding';
import type { EvidenceMatcher, MatchMethod } from '../contracts/matching';
import type { IsoTimestamp, SourceRef } from '../contracts/source';
import type { Verdict } from '../contracts/verdict';
import {
  evidenceLinksExplicitly,
  keyTerms,
  SEMANTIC_LINK_THRESHOLD,
  semanticOverlap,
  sentenceLinksExplicitly,
  splitSentences,
  tokenize,
} from '../matching/lexical';
import { localMatcher } from '../matching/local-matcher';

export interface ChangeRequestStatus {
  status: 'approved' | 'rejected' | 'pending';
  approval: ApprovalRecord | null;
}

/** Check whether a change request has a valid approving record. */
export function changeRequestStatus(
  change: ChangeRequest,
  approvals: readonly ApprovalRecord[],
): ChangeRequestStatus {
  if (change.approvalId === null) return { status: 'pending', approval: null };
  const record = approvals.find((a) => a.id === change.approvalId);
  if (!record || record.targetType !== 'change' || record.targetId !== change.id) {
    return { status: 'pending', approval: null };
  }
  if (record.decision === 'approved') return { status: 'approved', approval: record };
  return { status: 'rejected', approval: record };
}

interface RemovalMatch {
  removal: boolean;
  restore: boolean;
  ambiguous: boolean;
}

const RESTORE_PHRASES = [
  'no longer postponed',
  'no longer dropped',
  'no longer deferred',
  'no longer removed',
  'no longer cancelled',
  'no longer canceled',
  'no longer descoped',
  're-added to scope',
  're-added',
  'back in scope',
  'back in the scope',
  'removal reversed',
  'un-deferred',
];

const RESTORE_WORDS = ['restored', 'reinstated'];
const RESTORE_NEGATIONS = ['not restored', 'not reinstated', 'not back in scope'];

const SAFE_POSITIVE = ['no longer fails', 'no longer broken', 'no longer an issue', 'passes now'];
const SAFE_NEGATIVE = [
  'not removed',
  'not dropped',
  'not cancelled',
  'not canceled',
  'not postponed',
  'not deferred',
  'not descoped',
  'still in scope',
  'remains in scope',
  'remain in scope',
  'stays in scope',
  'stays as planned',
  'still planned',
  'not only',
];

const REMOVAL_PATTERNS: RegExp[] = [
  /\b(dropped|removed|descoped|descope|cancelled|canceled|postponed|deferred|defer)\b/i,
  /\bwon't do\b|\bwont do\b|\bwill not do\b|\bnot doing\b|\bno longer\b/i,
  /\bnot in scope\b|\bout of [a-z ]*scope\b|\bmoved to phase 2\b|\bmove to phase 2\b/i,
  /\bcut from\b|\bnot part of\b|\bexcluded from\b/i,
];

const UNCERTAIN = [
  'may', 'might', 'could', 'possibly', 'perhaps', 'consider', 'considers',
  'propose', 'proposes', 'proposed', 'asks', 'ask', 'asked', 'suggest',
  'suggests', 'suggested', 'discuss', 'discussed', 'plan', 'plans', 'planned',
];
const NEGATORS = ['not', 'never', 'no', 'isnt', 'wasnt', 'arent', 'werent', 'didnt', 'doesnt', 'dont'];

function includesPhrase(haystack: string, phrase: string): boolean {
  return new RegExp(`(^|[^a-z0-9])${phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`).test(
    haystack,
  );
}

/**
 * Read removal and restore statements in ONE sentence that has an explicit link
 * to the criterion. Negated or unclear wording is reported as ambiguous, never
 * as a removal.
 */
export function detectRemoval(
  sentence: string,
  criterionId: string,
  criterionText: string,
): RemovalMatch {
  if (!sentenceLinksExplicitly(sentence, criterionId, criterionText)) {
    return { removal: false, restore: false, ambiguous: false };
  }
  let lower = sentence.toLowerCase().replace(/\s+/g, ' ').trim();

  // Restore first: "no longer postponed" must not be read as a removal.
  for (const neg of RESTORE_NEGATIONS) {
    if (includesPhrase(lower, neg)) {
      return { removal: false, restore: false, ambiguous: false };
    }
  }
  for (const phrase of RESTORE_PHRASES) {
    if (includesPhrase(lower, phrase)) return { removal: false, restore: true, ambiguous: false };
  }
  if (RESTORE_WORDS.some((word) => includesPhrase(lower, word))) {
    return { removal: false, restore: true, ambiguous: false };
  }

  // Positive and negative phrases that contain a removal word but are not removals.
  for (const phrase of [...SAFE_POSITIVE, ...SAFE_NEGATIVE]) {
    if (lower.includes(phrase)) {
      lower = lower.split(phrase).join(' ');
    }
  }

  let hasMarker = REMOVAL_PATTERNS.some((pattern) => pattern.test(lower));
  let onlyMarker = false;

  if (!hasMarker && includesPhrase(lower, 'only')) {
    const criterionTerms = keyTerms(criterionText);
    const hasChoice = /\b(and|or)\b/i.test(criterionText);
    if (hasChoice && criterionTerms.length > 1) {
      const tokens = new Set(tokenize(lower));
      const present = criterionTerms.filter((term) => tokens.has(term));
      if (present.length > 0 && present.length < criterionTerms.length) {
        hasMarker = true;
        onlyMarker = true;
      }
    }
  }

  if (!hasMarker) return { removal: false, restore: false, ambiguous: false };

  const words = tokenize(lower);
  if (!onlyMarker && UNCERTAIN.some((word) => words.includes(word))) {
    return { removal: false, restore: false, ambiguous: true };
  }

  // A negator directly before a marker that was not in the safe list is unclear.
  if (!onlyMarker) {
    const markerRegex =
      /\b(dropped|removed|descoped|descope|cancelled|canceled|postponed|deferred|defer|no longer|out of|moved|move|cut|excluded|not in scope|not part of)\b/i;
    const match = markerRegex.exec(lower);
    if (match && match.index > 0) {
      const before = tokenize(lower.slice(0, match.index));
      const tail = before.slice(Math.max(0, before.length - 2));
      if (tail.some((token) => NEGATORS.includes(token))) {
        return { removal: false, restore: false, ambiguous: true };
      }
    }
  }

  return { removal: true, restore: false, ambiguous: false };
}

interface EvalRecord {
  evidence: EvidenceItem;
  explicit: boolean;
  semantic: boolean;
  removal: boolean;
  restore: boolean;
  passed: boolean;
  failed: boolean;
  merged: boolean;
  weak: boolean;
  notDone: boolean;
  ambiguous: boolean;
  ignored: boolean;
  sameTimeConflict: boolean;
  removalSentence: string | null;
}

const DONE_STATUSES = new Set(['done', 'closed', 'released', 'complete', 'completed']);
const OPEN_STATUSES = new Set(['to do', 'in progress', 'in review', 'open', 'backlog']);
const STRONG_CLAIM = /\b(implemented|delivered|shipped|verified|deployed|complete|completed|ready)\b/i;
const NOT_DONE_PHRASE =
  /\b(not started|no implementation merged|awaiting review|awaiting code review|started|in progress|not yet)\b/i;
const MERGED_TEXT = /\bmerged into main\b/i;

function statusOf(evidence: EvidenceItem): string {
  return evidence.metadata?.status?.trim().toLowerCase() ?? '';
}

function refOf(evidence: EvidenceItem): SourceRef {
  return {
    evidenceId: evidence.id,
    source: evidence.source,
    sourceId: evidence.sourceId,
    title: evidence.title,
    url: evidence.url,
    recordedAt: evidence.recordedAt,
  };
}

function originOf(evidence: EvidenceItem, summary: string, excerptText?: string | null): DriftOrigin {
  const firstSentence = excerptText ?? splitSentences(evidence.text)[0] ?? evidence.text;
  const excerpt = firstSentence.length > 160 ? `${firstSentence.slice(0, 157)}...` : firstSentence;
  return {
    evidenceId: evidence.id,
    source: evidence.source,
    sourceId: evidence.sourceId,
    url: evidence.url,
    recordedAt: evidence.recordedAt,
    excerpt,
    summary,
  };
}

function originFromSource(source: SourceRef, summary: string, excerpt: string): DriftOrigin {
  return {
    evidenceId: source.evidenceId,
    source: source.source,
    sourceId: source.sourceId,
    url: source.url,
    recordedAt: source.recordedAt,
    excerpt: excerpt.length > 160 ? `${excerpt.slice(0, 157)}...` : excerpt,
    summary,
  };
}

function sortedByTime(records: EvalRecord[]): EvalRecord[] {
  return [...records].sort((a, b) =>
    a.evidence.recordedAt === b.evidence.recordedAt
      ? a.evidence.id.localeCompare(b.evidence.id)
      : a.evidence.recordedAt.localeCompare(b.evidence.recordedAt),
  );
}

function textMatches(evidence: EvidenceItem, text: string): boolean {
  const terms = keyTerms(text);
  if (terms.length === 0) return false;
  const tokens = new Set([...tokenize(evidence.title), ...tokenize(evidence.text)]);
  return terms.every((term) => tokens.has(term));
}

export interface JudgeContext {
  entry: BaselineEntry;
  projectId: string;
  baselineVersion: number;
  evidence: readonly EvidenceItem[];
  linkMethods: ReadonlyMap<string, MatchMethod>;
  changeRequests: readonly ChangeRequest[];
  approvals: readonly ApprovalRecord[];
}

function sortedLinkedEvidence(ctx: JudgeContext): EvalRecord[] {
  const { entry, evidence, linkMethods } = ctx;
  const records: EvalRecord[] = [];
  for (const item of evidence) {
    const method = linkMethods.get(item.id);
    if (!method) continue;
    const explicit = method === 'explicit-id';
    records.push({
      evidence: item,
      explicit,
      semantic: method === 'semantic',
      removal: false,
      restore: false,
      passed: false,
      failed: false,
      merged: false,
      weak: false,
      notDone: false,
      ambiguous: false,
      ignored: false,
      sameTimeConflict: false,
      removalSentence: null,
    });
  }
  return sortedByTime(records);
}

/** Compute every signal for one criterion from linked evidence. */
function classify(ctx: JudgeContext): {
  records: EvalRecord[];
  testConflict: boolean;
} {
  const { entry } = ctx;
  const records = sortedLinkedEvidence(ctx);

  // 1. Test results: keep only the newest result per test (sourceId).
  const testGroups = new Map<string, EvalRecord[]>();
  for (const record of records) {
    if (
      record.explicit &&
      record.evidence.source === 'test' &&
      (record.evidence.metadata?.testOutcome === 'passed' ||
        record.evidence.metadata?.testOutcome === 'failed')
    ) {
      const list = testGroups.get(record.evidence.sourceId) ?? [];
      list.push(record);
      testGroups.set(record.evidence.sourceId, list);
    }
  }
  let testConflict = false;
  for (const group of testGroups.values()) {
    const newestTime = group.reduce(
      (max, r) => (r.evidence.recordedAt > max ? r.evidence.recordedAt : max),
      group[0]?.evidence.recordedAt ?? '',
    );
    const newest = group.filter((r) => r.evidence.recordedAt === newestTime);
    const older = group.filter((r) => r.evidence.recordedAt !== newestTime);
    for (const r of older) r.ignored = true;
    const outcomes = new Set(newest.map((r) => r.evidence.metadata?.testOutcome));
    if (outcomes.size > 1) {
      testConflict = true;
      for (const r of newest) r.sameTimeConflict = true;
      continue;
    }
    const winner = newest[0];
    if (winner?.evidence.metadata?.testOutcome === 'passed') winner.passed = true;
    if (winner?.evidence.metadata?.testOutcome === 'failed') winner.failed = true;
  }

  // 2. Other signals.
  for (const record of records) {
    if (record.ignored || record.sameTimeConflict) continue;
    const { evidence } = record;
    if (evidence.source === 'test') {
      if (record.passed || record.failed) continue;
      // A test item that is only semantically linked, or has no result, is weak.
      record.ambiguous = true;
      continue;
    }
    if (!record.explicit) {
      // Related evidence with no explicit link cannot support or remove. If it
      // contains removal-like wording, it still stays ambiguous.
      record.ambiguous = true;
      continue;
    }

    const sentences = splitSentences(evidence.text);
    for (const sentence of sentences) {
      const match = detectRemoval(sentence, entry.criterionId, entry.text);
      if (match.removal) {
        record.removal = true;
        if (record.removalSentence === null) record.removalSentence = sentence;
      }
      if (match.restore) record.restore = true;
      if (match.ambiguous) record.ambiguous = true;
    }

    const status = statusOf(evidence);
    if ((evidence.source === 'bitbucket' && status === 'merged') || MERGED_TEXT.test(evidence.text)) {
      record.merged = true;
    }
    if (
      DONE_STATUSES.has(status) ||
      STRONG_CLAIM.test(evidence.text) ||
      SAFE_POSITIVE.some((phrase) => evidence.text.toLowerCase().includes(phrase))
    ) {
      record.weak = true;
    }
    if (OPEN_STATUSES.has(status) || NOT_DONE_PHRASE.test(evidence.text)) {
      record.notDone = true;
    }
    if (
      !record.removal &&
      !record.restore &&
      !record.merged &&
      !record.weak &&
      !record.notDone &&
      !record.ambiguous
    ) {
      record.ambiguous = true;
    }
  }

  return { records, testConflict };
}

interface RemovalTimeline {
  active: boolean;
  /** First removal since the last restore, for the active period. */
  currentStart: EvalRecord | null;
  /** First removal of the last completed removal period. Used for approved changes. */
  lastPeriodStart: EvalRecord | null;
  /** Latest removal event when removal is active. */
  activeRemoval: EvalRecord | null;
  anyRemoval: boolean;
}

function removalTimeline(records: EvalRecord[]): RemovalTimeline {
  type Event = { type: 'R' | 'RS' | 'P'; record: EvalRecord };
  const events: Event[] = [];
  for (const record of records) {
    if (record.ignored || record.sameTimeConflict) continue;
    if (record.removal) events.push({ type: 'R', record });
    if (record.restore) events.push({ type: 'RS', record });
    if (record.passed) events.push({ type: 'P', record });
  }
  events.sort((a, b) =>
    a.record.evidence.recordedAt === b.record.evidence.recordedAt
      ? a.record.evidence.id.localeCompare(b.record.evidence.id) ||
        a.type.localeCompare(b.type)
      : a.record.evidence.recordedAt.localeCompare(b.record.evidence.recordedAt),
  );

  let currentStart: EvalRecord | null = null;
  let lastPeriodStart: EvalRecord | null = null;
  let lastType: 'R' | 'RS' | 'P' | null = null;
  let activeRemoval: EvalRecord | null = null;
  let anyRemoval = false;

  for (const event of events) {
    if (event.type === 'R') {
      anyRemoval = true;
      if (currentStart === null) currentStart = event.record;
      lastType = 'R';
      activeRemoval = event.record;
    } else {
      if (currentStart !== null) lastPeriodStart = currentStart;
      currentStart = null;
      activeRemoval = null;
      lastType = event.type;
    }
  }

  return {
    active: lastType === 'R',
    currentStart: lastType === 'R' ? currentStart : null,
    lastPeriodStart,
    activeRemoval: lastType === 'R' ? activeRemoval : null,
    anyRemoval,
  };
}

/**
 * Deterministic verdict for one baseline criterion.
 *
 * Rule order (first match wins): R1 Approved change, R2 Drift, R3 conflict
 * Unverified, R4 Met, R5 weak Unverified, R6 Missing. See README for the full
 * table.
 */
export function judgeCriterion(ctx: JudgeContext): DriftFinding {
  const { entry } = ctx;
  const { records, testConflict } = classify(ctx);
  const used = records.filter((r) => !r.ignored);
  const timeline = removalTimeline(records);

  const passed = used.filter((r) => r.passed);
  const failed = used.filter((r) => r.failed);
  const merged = used.filter((r) => r.merged);
  const weak = used.filter((r) => r.weak);
  const notDone = used.filter((r) => r.notDone);
  const ambiguous = used.filter((r) => r.ambiguous);
  const restoration = used.filter((r) => r.restore);
  const removalRecords = used.filter((r) => r.removal);

  const criterionChanges = ctx.changeRequests
    .filter((c) => c.criterionId === entry.criterionId)
    .sort((a, b) => (a.requestedAt === b.requestedAt ? a.id.localeCompare(b.id) : a.requestedAt.localeCompare(b.requestedAt)));
  const latestChange = criterionChanges.length > 0 ? criterionChanges[criterionChanges.length - 1] : undefined;
  const latestStatus = latestChange ? changeRequestStatus(latestChange, ctx.approvals) : undefined;
  const approvedChange = latestChange && latestStatus?.status === 'approved' ? latestChange : undefined;

  const changeNotes: string[] = [];
  for (const change of criterionChanges) {
    if (change === approvedChange) continue;
    const status = changeRequestStatus(change, ctx.approvals);
    changeNotes.push(
      status.status === 'rejected'
        ? `Change request ${change.id} is rejected, so it is not an approved change.`
        : `Change request ${change.id} is pending, so it is not an approved change.`,
    );
  }
  const note = changeNotes.length > 0 ? ` ${changeNotes.join(' ')}` : '';

  const originFrom = (record: EvalRecord | null, summary: string): DriftOrigin | null =>
    record ? originOf(record.evidence, summary, record.removalSentence) : null;

  const base = {
    id: `FND-v${ctx.baselineVersion}-${entry.criterionId}`,
    projectId: ctx.projectId,
    baselineVersion: ctx.baselineVersion,
    criterionId: entry.criterionId,
    requirementId: entry.requirementId,
    criterionText: entry.text,
  };

  const finish = (
    verdict: Verdict,
    ruleId: string,
    rationale: string,
    origin: DriftOrigin | null,
    changeRequestId: string | null,
    sourceRecords: EvalRecord[],
  ): DriftFinding => {
    const seen = new Set<string>();
    const evidenceIds: string[] = [];
    const sources: SourceRef[] = [];
    for (const record of sourceRecords) {
      if (seen.has(record.evidence.id)) continue;
      seen.add(record.evidence.id);
      evidenceIds.push(record.evidence.id);
      sources.push(refOf(record.evidence));
    }
    return {
      ...base,
      verdict,
      ruleId,
      rationale,
      evidenceIds,
      sources,
      origin,
      changeRequestId,
    };
  };

  const withOriginSource = (
    finding: DriftFinding,
    origin: DriftOrigin,
  ): DriftFinding => {
    if (finding.sources.some((s) => s.evidenceId === origin.evidenceId)) return finding;
    const source: SourceRef = {
      evidenceId: origin.evidenceId,
      source: origin.source,
      sourceId: origin.sourceId,
      title: origin.summary,
      url: origin.url,
      recordedAt: origin.recordedAt,
    };
    return {
      ...finding,
      evidenceIds: [...finding.evidenceIds, origin.evidenceId],
      sources: [...finding.sources, source],
    };
  };

  // R1 — Approved change
  if (approvedChange) {
    const approver = latestStatus?.approval?.approver.displayName ?? 'a person';
    if (approvedChange.kind === 'remove' || approvedChange.kind === 'defer') {
      const originRecord =
        timeline.currentStart ?? timeline.lastPeriodStart ?? (timeline.anyRemoval ? removalRecords[0] ?? null : null);
      const origin = originRecord
        ? originFrom(originRecord, `Removal first recorded for approved change ${approvedChange.id}.`)
        : originFromSource(
            approvedChange.source,
            `Approved change ${approvedChange.id} (${approvedChange.kind}).`,
            approvedChange.description,
          );
      const finding = finish(
        'Approved change',
        'R1-APPROVED-REMOVE-DEFER',
        `Approved change: change request ${approvedChange.id} (${approvedChange.kind}) was approved by ${approver}.`,
        origin,
        approvedChange.id,
        originRecord ? removalRecords : [],
      );
      if (finding.sources.length === 0 && origin) {
        return withOriginSource(finding, origin);
      }
      return finding;
    }

    // Approved modify: evidence after the approval must show the new text.
    const proposedText = approvedChange.proposedText ?? entry.text;
    const approvalTime = latestStatus?.approval?.decidedAt ?? approvedChange.requestedAt;
    const newBehaviour = used.filter(
      (r) =>
        (r.passed || r.merged) &&
        r.evidence.recordedAt >= approvalTime &&
        textMatches(r.evidence, proposedText),
    );
    if (newBehaviour.length > 0) {
      const first = newBehaviour[0];
      const origin = originFromSource(
        approvedChange.source,
        `Approved change ${approvedChange.id} (modify).`,
        approvedChange.proposedText ?? approvedChange.description,
      );
      return finish(
        'Approved change',
        'R1-APPROVED-MODIFY',
        `Approved change: change request ${approvedChange.id} (modify) was approved by ${approver}, and evidence shows the new behaviour.`,
        origin,
        approvedChange.id,
        newBehaviour,
      );
    }
    const oldDelivery = used.filter((r) => r.passed || r.merged);
    if (oldDelivery.length > 0) {
      const first = oldDelivery[0];
      return finish(
        'Drift',
        'R1-MODIFY-OLD-ONLY',
        `Drift: change request ${approvedChange.id} (modify) was approved, but evidence still shows only the old behaviour.${note}`,
        first ? originOf(first.evidence, `Old behaviour still recorded after approved modify ${approvedChange.id}.`) : null,
        null,
        oldDelivery,
      );
    }
    return finish(
      'Unverified',
      'R1-MODIFY-NO-EVIDENCE',
      `Unverified: change request ${approvedChange.id} (modify) was approved, but no evidence shows the new behaviour.`,
      null,
      null,
      [],
    );
  }

  // R2 — Drift: active removal
  if (timeline.active) {
    const mergedAfter =
      timeline.activeRemoval !== null &&
      used.some(
        (r) =>
          r.merged &&
          r.evidence.recordedAt > (timeline.activeRemoval?.evidence.recordedAt ?? ''),
      );
    if (mergedAfter) {
      return finish(
        'Unverified',
        'R3-REMOVAL-MERGE-CONFLICT',
        `Unverified: removal evidence is followed by merged code, with no restore decision or passing test.${note}`,
        null,
        null,
        [...removalRecords, ...merged],
      );
    }
    return finish(
      'Drift',
      'R2-REMOVAL-WITHOUT-APPROVAL',
      `Drift: removal was recorded without an approved change. First removal since the last restore: ${
        timeline.currentStart?.evidence.id ?? 'unknown'
      }.${note}`,
      originFrom(timeline.currentStart, 'First removal since the last restore.'),
      null,
      removalRecords,
    );
  }

  // R3 — Unverified: conflicts
  if (testConflict) {
    return finish(
      'Unverified',
      'R3-TEST-CONFLICT',
      `Unverified: conflicting test results for the same test at the same time.${note}`,
      null,
      null,
      used.filter((r) => r.sameTimeConflict),
    );
  }
  if (failed.length > 0 && (passed.length > 0 || merged.length > 0 || weak.length > 0)) {
    return finish(
      'Unverified',
      'R3-CONFLICT',
      `Unverified: test failing conflicts with other delivery evidence (Done status, passing test or merged code).${note}`,
      null,
      null,
      [...failed, ...passed, ...merged, ...weak],
    );
  }

  // R4 — Met: passing test (latest for its test) or merged code
  if (failed.length === 0 && (passed.length > 0 || merged.length > 0)) {
    const proof =
      passed.length > 0
        ? `the latest result of test ${passed[0]?.evidence.sourceId ?? ''} is passed`
        : 'merged code is recorded';
    return finish('Met', 'R4-MET', `Met: ${proof}. No removal or failing test is active.`, null, null, [
      ...passed,
      ...merged,
    ]);
  }

  // R5 — Unverified: weak or unclear evidence
  if (failed.length > 0) {
    return finish(
      'Unverified',
      'R5-TEST-FAILING',
      `Unverified: test failing — the latest result of the test is failed, and no passing test or merged code supports the criterion.${note}`,
      null,
      null,
      failed,
    );
  }
  if (weak.length > 0) {
    return finish(
      'Unverified',
      'R5-WEAK-SUPPORT',
      `Unverified: completion is claimed (for example a Done status), but there is no passing test or merged code.${note}`,
      null,
      null,
      weak,
    );
  }
  if (restoration.length > 0) {
    return finish(
      'Unverified',
      'R5-RESTORE-ONLY',
      `Unverified: the removal was restored, but there is no passing test or merged code to prove delivery.${note}`,
      null,
      null,
      restoration,
    );
  }
  // R6 — Missing (no evidence at all, or only not-done evidence)
  if (used.length === 0) {
    return finish(
      'Missing',
      'R6-NO-EVIDENCE',
      `Missing: no evidence is linked to this criterion, and no removal is recorded.${note}`,
      null,
      null,
      [],
    );
  }
  if (notDone.length > 0) {
    return finish(
      'Missing',
      'R6-NOT-DONE',
      `Missing: evidence shows the work is not done, and no removal is recorded.${note}`,
      null,
      null,
      notDone,
    );
  }

  // R5 — Unverified: ambiguous evidence only
  if (ambiguous.length > 0) {
    return finish(
      'Unverified',
      'R5-AMBIGUOUS',
      `Unverified: related evidence exists, but it is too weak or unclear to decide (for example a semantic-only link, unclear removal wording, or negated removal).${note}`,
      null,
      null,
      ambiguous,
    );
  }

  return finish(
    'Missing',
    'R6-NO-EVIDENCE',
    `Missing: no evidence is linked to this criterion, and no removal is recorded.${note}`,
    null,
    null,
    [],
  );
}

export interface EvaluateReportInput {
  projectId: string;
  baselineVersion: number;
  entries: readonly BaselineEntry[];
  evidence: readonly EvidenceItem[];
  changeRequests: readonly ChangeRequest[];
  approvals: readonly ApprovalRecord[];
  evaluatedAt: IsoTimestamp;
}

function isCompleteEvidence(evidence: EvidenceItem): boolean {
  if (evidence.source === 'test' && evidence.metadata?.testOutcome === 'passed') return true;
  const status = statusOf(evidence);
  if (DONE_STATUSES.has(status)) return true;
  if (evidence.source === 'bitbucket' && status === 'merged') return true;
  return MERGED_TEXT.test(evidence.text);
}

/**
 * Evaluate every criterion in a baseline snapshot with the deterministic rule
 * engine. The matcher only supplies links; verdicts come from the rules.
 */
export function evaluateBaselineReport(
  input: EvaluateReportInput,
  matcher: EvidenceMatcher = localMatcher,
): DriftReport {
  const evidence = input.evidence.filter((item) => item.projectId === input.projectId);
  const queries = input.entries.map((entry) => ({
    criterionId: entry.criterionId,
    requirementId: entry.requirementId,
    text: entry.text,
  }));
  const links = matcher.match({ queries, evidence });

  const findings: DriftFinding[] = input.entries.map((entry) => {
    const linkMethods = new Map<string, MatchMethod>();
    for (const link of links) {
      if (link.criterionId === entry.criterionId) linkMethods.set(link.evidenceId, link.method);
    }
    const finding = judgeCriterion({
      entry,
      projectId: input.projectId,
      baselineVersion: input.baselineVersion,
      evidence,
      linkMethods,
      changeRequests: input.changeRequests,
      approvals: input.approvals,
    });
    return {
      ...finding,
      id: `FND-v${input.baselineVersion}-${entry.criterionId}`,
      projectId: input.projectId,
      baselineVersion: input.baselineVersion,
    };
  });

  // Unrequested features: complete evidence that explicitly links to no baseline criterion.
  const baselineIds = new Set(input.entries.map((e) => e.criterionId));
  const explicitLinks = links.filter((link) => link.method === 'explicit-id');
  const unrequestedFeatures: UnrequestedFeature[] = [];
  for (const item of evidence) {
    if (!isCompleteEvidence(item)) continue;
    const linkedToAny = explicitLinks.some(
      (link) => link.evidenceId === item.id && baselineIds.has(link.criterionId),
    );
    if (linkedToAny) continue;
    // Evidence with a semantic link to a criterion is weak, not unrequested.
    const semanticLink = links.some((link) => link.evidenceId === item.id);
    if (semanticLink) continue;
    unrequestedFeatures.push({
      id: `UNR-${item.id}`,
      projectId: input.projectId,
      title: item.title,
      summary: item.text,
      evidenceIds: [item.id],
      sources: [refOf(item)],
      firstSeenAt: item.recordedAt,
    });
  }
  unrequestedFeatures.sort((a, b) => a.firstSeenAt.localeCompare(b.firstSeenAt));

  return {
    projectId: input.projectId,
    baselineVersion: input.baselineVersion,
    generatedAt: input.evaluatedAt,
    findings,
    unrequestedFeatures,
  };
}

export { evidenceLinksExplicitly, semanticOverlap, SEMANTIC_LINK_THRESHOLD };

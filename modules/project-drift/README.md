# Project Drift Detector (Member 4)

ChronoSync module that checks delivered work against approved client commitments.

Status: **Branch 2 — engine, held-out evaluation and local dashboard.**
All code lives in `modules/project-drift/`. It does not touch shared app files.

## Folder layout

```text
modules/project-drift/
  package.json               scripts: typecheck, test, eval, dashboard, dashboard:build
  tsconfig.json
  vite.config.ts             local dashboard server (127.0.0.1:5177)
  index.html                 dashboard page entry
  src/
    index.ts                 public entry point
    contracts/               shared types and interfaces (branch 1)
    mocks/                   mock Northwind project dataset (branch 1)
    extraction/              rule extractor + human approval gate
    adapters/                five mock evidence adapters (meeting, jira, confluence, bitbucket, test)
    matching/                lexical helpers + local deterministic matcher
    engine/                  verdict rule engine, requirement status, detector
    eval/                    frozen held-out cases + precision/recall runner
    dashboard/               React dashboard for drift findings only
  tests/                     mock, extraction, adapters, matcher, rules, status, evaluation
```

## Setup and commands

```bash
cd modules/project-drift
npm install
npm run typecheck
npm test
npm run eval
npm run dashboard        # local dashboard at http://127.0.0.1:5177
npm run dashboard:build  # production build of the dashboard
```

Node.js 22 or 24 is required. Dependencies: `react` and `react-dom` for the dashboard,
`vite` and `@vitejs/plugin-react` for the local dev server, `typescript` and `vitest`
for checks. The engine itself has no runtime dependency. No Forge runtime, no live
Atlassian API, no paid service and no LLM provider is used.

## What the module does

1. **Extraction with human approval gate.** `RuleRequirementExtractor` reads simple
   requirement documents (numbered headings with bullets) and transcript lines such as
   "the client asked about ...". It returns `RequirementDraft[]` only. It never creates
   an approval record. `createApprovalRecords` records a person's decision.
   `createBaselineVersion` throws if a criterion has no approving `ApprovalRecord`.
2. **Mock evidence adapters.** One adapter per source: meeting (Loom), Jira, Confluence,
   Bitbucket and test. They read `MOCK_EVIDENCE` and support `projectId`, `since` and
   `until` bounds. Every item has `isMock: true` and a working URL.
3. **Local matcher.** `LocalEvidenceMatcher` finds links only. It never gives a verdict.
   - Explicit link: the criterion ID is named, or one sentence (or the title) contains
     all key terms of the criterion. Score 1.
   - Semantic link: at least 2 key terms match (synonyms allowed) and at least 50% of the
     key terms match. Score below 1.
4. **Deterministic rule engine.** Assigns one verdict per baselined criterion, finds the
   earliest origin, lists unrequested features, and checks change approvals.
5. **Requirement status.** Computed separately from criterion verdicts. `Partial` is
   shown only at requirement level.
6. **Held-out evaluation.** Frozen cases with paraphrases and contradictions. The runner
   reports accuracy and per-verdict precision/recall. The cases were written before the
   rule engine and are not edited to make the rules pass.
7. **Local dashboard.** Shows drift findings for the mock project only. It runs with
   `npm run dashboard`, without waiting for the Forge app.

## Verdict rules

Evidence is sorted by `recordedAt`, then by `id`. A removal must have an explicit link to
the criterion (criterion ID, or all key terms in the same sentence). Semantic links are
weak evidence only.

### Signals

| Signal | Meaning | Markers |
|---|---|---|
| **R** removal | Scope removed, reduced or postponed | dropped, removed, descoped, cancelled, won't do, postponed, deferred, moved to phase 2, out of scope, no longer; status Won't Do / Cancelled / Postponed. "only"/"just" when it excludes a required option. A request or question ("asks to postpone") is not R. |
| **RS** restore | Removal reversed by an explicit decision | restored, reinstated, back in scope, re-added, removal reversed, un-deferred, no longer postponed/dropped/deferred/removed |
| **P** passing test | Latest result for that test is `passed`; also acts as a restore | `testOutcome: passed` |
| **F** failing test | Latest result for that test is `failed` | `testOutcome: failed` |
| **M** merged code | Merged code for the criterion | Bitbucket status Merged, "merged into main" |
| **W** weak support | Completion claim without test or merge | status Done/Closed, "implemented/delivered/shipped/verified/deployed/ready", semantic-only links |
| **N** not done | Work is open or unfinished | To Do, In Progress, In Review; not started, no implementation merged, awaiting review, started |
| **A** ambiguous | Linked evidence with no clear fact | unclear wording, negated removal, semantic-only evidence |

**Negation and uncertainty:** "no longer fails", "no longer broken", "passes now" are
positive, not R. "not removed/dropped/cancelled/postponed/deferred/descoped", "still in
scope", "stays as planned", "not only" are not R. "no longer postponed/dropped/deferred"
are restores. If a removal word has a negation near it, or a word such as may, might,
could, propose, asks, suggest, plan is present, the result is A (Unverified), never Drift.

**Test results:** for each test (`sourceId`), only the newest `recordedAt` result counts.
Older results for the same test are ignored. Two differing results for the same test at
the same time give Unverified.

**Valid approval:** a change request counts only when `approvalId` points at an
`ApprovalRecord` with `decision: approved`, `targetType: change` and `targetId` equal to
the change request ID.

### Verdict order (first match wins)

| # | Verdict | Exact condition |
|---|---|---|
| R1 | **Approved change** | Valid approved change request exists. **remove/defer:** Approved change even with no other evidence. Origin = first removal since the last restore, or the change request source if no removal evidence. **modify:** Approved change when evidence after approval shows the new text (P or M). No such evidence → Unverified. Only old behaviour delivered → Drift. |
| R2 | **Drift** | Removal is active: the latest event among R, RS and P is an R. No valid approved change applies. Origin = first R since the last restore (RS or P). Exception: merged code after the active R with no restore or passing test → Unverified (conflict). |
| R3 | **Unverified** (conflict) | No active removal, and: (a) a counted F exists together with P, M or W; (b) two differing results for the same test at the same time; (c) active R followed by M with no RS or P. All involved sources are shown. |
| R4 | **Met** | No active removal and no counted F. At least one P or M for the criterion, recorded after the last R if an R exists. A passing test (P) after an R counts as a restore. Origin = null. |
| R5 | **Unverified** (weak) | No active removal, no P/M/W findings above. A counted F alone ("test failing"), W only (for example a Done status alone), RS only, or A only. Origin = null. |
| R6 | **Missing** | No active removal, no P/M/W/F. Either no linked evidence at all, or only N evidence. Origin = null. |

### Missing compared with Unverified

- **Missing** means no delivery and no removal on record: no linked evidence, or evidence
  that only shows the work is not done (To Do, In Progress, In Review).
- **Unverified** means related evidence exists, but it cannot prove delivery or a removal:
  weak support (Done alone), a latest failing test with no other delivery evidence,
  semantic-only evidence, conflicting evidence, unclear or negated removal wording, or a
  restore with no delivery proof.

### Requirement-level status

| Status | Condition |
|---|---|
| **Met** | Every active criterion is Met (an approved modify counts as satisfied). |
| **Partial** | At least one active criterion is Met and at least one is not. |
| **Not met** | No active criterion is Met. Counts per verdict are shown. |
| **Approved change** | Every criterion is an approved remove/defer, so no active criterion is left. |

Approved remove/defer criteria are left out of the requirement status calculation and
listed separately. `Partial` is never a criterion verdict. Criterion text is never split
on "and": each atomic criterion gets one verdict.

### Origin, pending changes and unrequested features

- Origin is set only for Drift and Approved change. It is the first removal since the
  last restore (RS or passing test). Its excerpt quotes the removal sentence. For other
  verdicts origin is null.
- A pending change (`approvalId: null`) or a rejected change never gives Approved change.
  Real removal evidence gives Drift; only not-done evidence gives Missing; unclear
  wording gives Unverified. The rationale names the change request and its status.
- Unrequested features: complete evidence (Done, merged code, passing test) that links
  explicitly or semantically to no baseline criterion. It is listed separately and does
  not change any verdict.
- A Done ticket with a failing test gives Unverified (conflict). A Done status alone
  gives Unverified (no passing test or merged code). No evidence gives Missing.

## Result on the mock data

Baseline v2 (`AC-REPORT-2` was removed by approved CHG-01):

| Criterion | Verdict |
|---|---|
| AC-AUTH-1 Email and password login | Met (passing test EV-TEST-02) |
| AC-AUTH-2 Google login | Drift, origin EV-MTG-01 (20 Nov 09:30) |
| AC-AUTH-3 Password reset by email | Unverified (Done ticket only, no test or merge evidence) |
| AC-UPLOAD-1 Upload PDF up to 25 MB | Met (merged PR EV-BB-01 and passing test EV-TEST-01) |
| AC-UPLOAD-2 Show upload progress | Missing |
| AC-WELCOME-1 Welcome email | Missing (pending CHG-02 is named) |
| AC-REPORT-1 Weekly CSV export | Unverified (Done ticket only, no test or merge evidence) |
| AC-AUDIT-1 Audit log | Missing |

Baseline v1 adds AC-REPORT-2 = Approved change (CHG-01), origin EV-MTG-02. ONB-110 (Slack
notification) is the only unrequested feature. No mock evidence was added to turn
AC-AUTH-3 or AC-REPORT-1 into Met.

## Held-out evaluation

`src/eval/held-out-cases.ts` has 30 cases written before the rule engine. It is frozen: do
not edit it to fit the rules. Run `npm run eval` to see the current result.

- Held-out result at the end of branch 2: 30 cases, 30 passed, 0 failed, accuracy 1.0.
- Drift detection precision 1.0, recall 1.0; per-verdict precision and recall 1.0 for the
  verdicts present in the set.
- One failure appeared on the first run: case E14 (removed, restored, removed again)
  returned origin EV-E14-M1 instead of EV-E14-J1. Cause: "back in scope" was missing from
  the restore phrase list. The phrase was added to the engine restore rule; the eval case
  was not changed.
- These numbers come from a small set written by the same author as the rules. They show
  the rules match the written cases. They do not prove accuracy on real project data.

Unit tests (`npm test`) cover each rule with separate cases, including: newer test result
replaces older result, removed then restored, removed-restored-removed, Done plus failing
test, Done alone, pending and rejected changes, negated removal phrases, "only"
restriction, approved remove with no evidence, Missing with no evidence, atomic criteria
with "and", and requirement-level Partial and approved-change handling.

## How other members use the module

```ts
import {
  driftDetector,
  createDriftDetector,
  fetchMockEvidence,
  summarizeRequirements,
} from '@chronosync/project-drift';
```

- **Member 5 (architecture/storage)** calls `extractRequirements`, `createBaselineVersion`
  and `evaluateBaseline`, stores the returned objects, and wires real adapters later.
  The module never writes to Forge storage or to Atlassian products by itself.
- **Members 1, 2 and 3** read `DriftReport.findings`, `BaselineVersion` entries, and
  `RequirementSummary` values. The dashboard is only for drift findings.
- Every dependency that another member owns sits behind an interface: `EvidenceAdapter`,
  `EvidenceMatcher`, `LlmMatcher`, `RequirementExtractor`, `DriftDetector`.
- Default matcher is local and deterministic. The LLM port (`LlmMatcher`) is an interface
  only; no provider is wired. Team zero-cost rules forbid Forge LLMs and paid AI APIs.

## What is still mocked

- All five evidence sources: meetings (Loom), Jira, Confluence, Bitbucket and tests are
  local mock data (`src/mocks/`, `isMock: true`).
- The extraction is rule-based and reads the mock requirement documents (SOW and kickoff
  transcript). It is not connected to live Confluence or Loom.
- Approval records and change requests are mock data. No Forge UI writes them yet.
- The LLM port is not implemented on purpose.
- The dashboard reads the mock dataset only. It has no Forge app, no backend, no storage,
  no permissions and no network calls.
- Forge API permissions, storage limits and Forge runtime setup were not needed on this
  branch. When real adapters are wired, check current Forge docs and the team cost notes
  in `planning/technical/COST-AND-BILLING.md` first.

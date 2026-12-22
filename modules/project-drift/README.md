# Project Drift Detector (Member 4)

ChronoSync module that checks delivered work against approved client commitments.

Status: **Branch 1 — contracts only.** This branch holds the shared data models, the module interface and the mock dataset. The extraction engine, evidence adapters, matcher, rule engine, dashboard and evaluation set come on branch `feature/drift-detector`.

## Folder layout

```text
modules/project-drift/
  package.json
  tsconfig.json
  src/
    index.ts                 public entry point
    contracts/               shared types and interfaces
    mocks/                   mock Northwind project dataset
  tests/
    mocks.test.ts            checks the mock data rules
```

The module is self-contained under `modules/project-drift/`. It does not touch shared app files, so Member 5 can import it later.

## Setup

```bash
cd modules/project-drift
npm install
npm run typecheck
npm test
```

Node.js 22 or 24 is required. Only two dev dependencies are used: `typescript` and `vitest`. No runtime dependencies.

## Contracts

| File | Defines |
|---|---|
| `contracts/source.ts` | `SourceRef`, `DocumentationRef`, `EvidenceSource`, `IsoTimestamp` |
| `contracts/requirement.ts` | `Requirement`, `AcceptanceCriterion`, `RequirementDraft` |
| `contracts/approval.ts` | `ApprovalRecord` (human decision on a requirement, criterion or change) |
| `contracts/baseline.ts` | `BaselineVersion`, `BaselineEntry`, `ChangeRequest` |
| `contracts/evidence.ts` | `EvidenceItem` (with source link and `recordedAt` timestamp) |
| `contracts/verdict.ts` | `VERDICTS`, `Verdict`, `VERDICT_MEANING` |
| `contracts/finding.ts` | `DriftFinding`, `DriftOrigin`, `UnrequestedFeature`, `DriftReport` |
| `contracts/matching.ts` | `EvidenceMatcher`, `MatchLink`, `MatchQuery` |
| `contracts/llm.ts` | `LlmMatcher` port (not wired; see zero-cost note) |
| `contracts/adapters.ts` | `EvidenceAdapter`, `EvidenceAdapterRegistry`, `EvidenceQuery` |
| `contracts/extraction.ts` | `RequirementExtractor`, `RequirementDocument`, `RequirementExtractionInput` |
| `contracts/module.ts` | `DriftDetector`, `CreateBaselineInput`, `EvaluateBaselineInput` |
| `mocks/` | `MOCK_DATASET` for the mock project "Client Onboarding Portal (Northwind)" |

## Key rules built into the contracts

1. **Atomic criteria.** A requirement is split into atomic acceptance criteria (for example "Email and password login", "Google login", "Password reset by email"). Each criterion is approved by a person and judged on its own.
2. **Human approval gates the baseline.** Extraction returns drafts only. A criterion enters a `BaselineVersion` only with an approving `ApprovalRecord`. Baseline versions are append-only snapshots.
3. **Approved changes are separate from drift.** A `ChangeRequest` becomes an approved change only with an approving `ApprovalRecord`. Unapproved proposals cannot justify a deviation.
4. **Matchers never decide verdicts.** `EvidenceMatcher` returns `MatchLink` items with a relatedness score. Only the deterministic rule engine assigns a `Verdict`.
5. **No drift without a source.** Evidence needs a URL and a `recordedAt` timestamp. Findings carry their source links and the earliest recorded origin.
6. **Missing is not Unverified.** The six verdicts are `Met`, `Partial`, `Missing`, `Approved change`, `Drift`, `Unverified`. The exact rule for each verdict is defined in the rule engine on branch `feature/drift-detector`.

## How other members use the module

```ts
import type { DriftDetector, EvidenceAdapter, LlmMatcher } from '@chronosync/project-drift';
```

- Member 5 (architecture) stores the returned objects and wires the adapters. The module does not write to Forge storage by itself.
- Members 1, 2 and 3 can read `DriftReport` findings and `BaselineVersion` entries.
- Callers pass state in and receive new objects back: `extractRequirements`, `createBaselineVersion`, `evaluateBaseline`.

## What is still mocked

- Every evidence source: meetings (Loom), Jira, Confluence, Bitbucket and tests are mock data in `src/mocks/` (`isMock: true`).
- The LLM port (`LlmMatcher`) is an interface only. No provider is wired. The team zero-cost policy forbids Forge LLMs and paid AI APIs. The default matcher will be local and deterministic.
- The module interface has no runtime implementation yet on this branch.

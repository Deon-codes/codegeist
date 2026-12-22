# Member 2 — Daily Contribution Intelligence

ChronoSync module that turns Jira work records into a leadership view of **functional outcomes**, individual contributions, blockers, and a daily management brief. It reports what the organization has actually advanced and what remains, not only how many tickets were closed.

> **Status:** working React + TypeScript dashboard with Demo Data. Live Jira is **not connected** yet. The repository had no Forge app, package, or shared application code when this module was built, so the module is a self-contained Vite app with a clear provider interface for Member 5's Forge integration layer.

## Quick start

```bash
npm install
npm run dev       # http://127.0.0.1:5173
npm test          # unit tests (Vitest)
npm run typecheck # TypeScript, no emit
npm run build     # typecheck + production build to dist/
```

Requirements: Node.js 22 LTS or 24 LTS (see `planning/setup/FORGE-SETUP.md`).

## What is implemented

- **Leadership overview** — completed work in the selected period (by completion date or Done transition), functional outcomes advanced, active blockers, pending work, projects needing attention, cross-team dependencies awaiting action, cross-project attention, confirmed facts, and separately marked inferred risks. Overall pulse: On track / Needs attention / At risk.
- **Individual contribution intelligence** — employee cards with team, completed work in period, recorded progress on ongoing work, blocked or delayed tasks, functional outcomes contributed to, pending responsibilities, and evidence links. Sorted by name. Never a performance ranking.
- **Functional outcome mapping (core)** — groups work items only by Jira epic, parent-child relationship, documented/configured mapping. Work with no reliable relationship is labelled **Unmapped**; similar words in titles or labels are never used to group work.
- **Evidence-based outcome interpretation** — deterministic narrative from work-item states, blockers, and acceptance criteria. An outcome is complete only when every linked work item and acceptance criterion is satisfied and no blocker remains.
- **Daily leadership brief** — What was achieved / What remains / What is blocked / What needs attention / Overall project pulse. Every statement has evidence links and a Confirmed or Inferred label.
- **Project and department comparison** — progress by project, outcomes advanced, completed versus open/blocked work, teams involved in incomplete outcomes, blocked dependencies, workload caveats. No leaderboards or productivity scores.
- **Demo Data** — five teams (Frontend, Backend, Security, Integration, QA), ten employees, three projects, four mapped outcomes (including a fully complete one), unmapped work, blocked dependencies, and dates relative to today so date filters can be demonstrated. Always labelled **Demo Data**.
- **Data provider abstraction** — `ContributionDataProvider` with `demoDataProvider` and `createLiveJiraProvider(source?)`. Selecting "Live Jira (not connected)" shows a clear explanation and never presents Demo Data as live data.
- **States** — loading skeleton, error state with retry, empty states, data-gaps notice, responsive layout, accessible labels and focus styles.

## Architecture

```
src/
  shared/contracts/contribution.ts     Shared contracts for all ChronoSync modules
  module/daily-contribution/           Pure logic, independent of React
    dateUtils.ts                       Date keys, ranges, display formatting
    normalize.ts                       Status-as-of, blockers, evidence, contribution events
    outcomes.ts                        Relationship-only outcome grouping and interpretation
    aggregate.ts                       Employee, project, team summaries
    overview.ts                        Leadership overview, cross-project attention
    insights.ts                        Daily leadership brief (deterministic, no LLM)
    engine.ts                          buildDashboardData(snapshot, query)
    digests.ts                         Consumer digests for Members 3 and 4
    providers/mockDataProvider.ts      Create Demo Data snapshot
    providers/liveJiraProvider.ts      Live adapter contract + clear unavailable error
    __tests__/                         27 unit tests
  ui/                                  Dashboard components (presentation only)
  App.tsx                              Data loading, filters, sections, error handling
  styles.css                           Atlassian-style responsive design system
```

Data flow: **retrieval → normalization → functional outcome grouping → daily aggregation → insight generation → UI**.

### Aggregation rules

1. **Completion in a period** uses `resolvedAt` or the recorded transition into a Done status, and only when the item is Done as of the selected end date. A Done item completed before the period is not counted. A Done item with no date evidence is not counted and creates a data gap.
2. **Progress** is created only from a recorded status transition into an In Progress status or a recorded progress update (comment/worklog-like evidence). Assignment alone creates no event.
3. **State as of date** is reconstructed from status history. Items created after the selected end date are excluded.
4. **Blocked** means a recorded blocked flag/status active on or before the end date, or an "is blocked by" link to an item that is not Done as of the end date. Blocked items stay visible in an outcome when sibling items are Done.
5. **Outcome completion** requires every linked work item to be completed, every acceptance criterion to be satisfied (linked work item completed), and zero active blockers. Missing or unverifiable criteria are reported as gaps/unmet criteria, not assumed satisfied.
6. **Pulse rules** (deterministic):
   - Outcome **at risk**: incomplete, has an active blocker, and either its target date is within 3 days or an open item is overdue.
   - Outcome **needs attention**: incomplete and (has an active blocker, overdue item, or open work spanning 2+ teams with a target date within 7 days).
   - Otherwise incomplete outcomes are **on track**; complete outcomes are **on track**.
   - Overall pulse is the worst pulse among outcomes in view (`at_risk` > `needs_attention` > `on_track`).
7. **Filters**: project limits work items to a project; team limits work items to that team; employee limits work items to that employee. Outcomes are included when at least one member work item matches, and the full outcome context (including other teams' blockers) is shown. Grouping by similar words in titles or labels is never used.
8. **No LLM, Rovo, or external AI**. All statements are deterministic templates with evidence references. The Rovo/LLM integration slot is intentionally unused under the $0 policy.

### Shared contracts

All core types live in `src/shared/contracts/contribution.ts` and are re-exported from `src/module/daily-contribution/index.ts`:

- `ContributionEvent`, `ContributionEvidence`, `WorkItem`, `ContributionSnapshot`
- `FunctionalOutcomeView`, `OutcomeWorkItemView`, `AcceptanceCriterionView`
- `DailyLeadershipBrief`, `BriefItem`
- `EmployeeContributionSummary`, `ProjectContributionSummary`, `TeamContributionSummary`
- `LeadershipOverview`, `DashboardData`, `DashboardQuery`
- `IdentifiedBlocker`, `CrossTeamDependency`, `DataGap`

Every important statement keeps `ContributionEvidence` records with source system, record ID (Jira key), title, URL, event type, timestamp, and details.

## How other members can consume this module

```ts
import {
  buildDashboardData,
  createDashboardQuery,
  extractDailyProgressSummary,
  extractOutcomeEvidence,
  demoDataProvider,
} from './module/daily-contribution';
```

- **Member 1 (Personal Execution Assistant):** meeting-derived commitments can later enrich contribution context by producing `ProgressRecord`/`ContributionEvidence` records or a provider that adds context fields. No commitment or meeting logic is implemented here.
- **Member 3 (Critical Path / Deadline Impact):** use `extractDailyProgressSummary(data)` for a UI-free daily progress digest (achieved, remaining, blocked, attention, pulse, facts, inferred risks, each with evidence). It does not implement deadline forecasting.
- **Member 4 (Project Drift Detector):** use `extractOutcomeEvidence(data)` for completed-work and functional-outcome evidence (completion state, target dates, blockers, work-item keys, evidence). It does not implement drift detection.
- **Member 5 (Shared Forge architecture / Atlassian integration):**
  - Host the built `dist/` as the resource of a Forge **custom UI** `jira:globalPage` module, or port the UI components into the established frontend.
  - Implement `JiraIssueSource` (`src/module/daily-contribution/providers/liveJiraProvider.ts`) inside a Forge resolver using `@forge/api` with `asApp`/user context, then pass it to `createLiveJiraProvider(source)`.
  - Review the manifest fragment below. **No shared manifest was modified** because none exists in this repository yet.

## Jira APIs, scopes, and integration requirements

Verified against Atlassian documentation (December 2026):

- **Issue search:** Jira Cloud REST API v3 enhanced search `GET`/`POST /rest/api/3/search/jql`. Use a bounded JQL query and request fields explicitly (the default response returns issue IDs only). Pagination uses `nextPageToken` (repeat until `isLast` / no token); `startAt` is deprecated for this endpoint and the response has no `total`. Send `fields` such as `summary,status,assignee,priority,issuetype,created,updated,duedate,resolutiondate,parent,labels,components,project,issuelinks,fixVersions` plus the configured Epic Link custom field. Use `expand=changelog` where the target site returns it; verify on the development site before relying on it. Request comments/worklogs only when a configured need exists.
- **Changelogs:** Jira exposes issue changelog APIs for status transition history. Use them when search `expand=changelog` is unavailable.
- **Projects/users:** read project metadata and assignee names from the returned issue fields (`assignee.accountId`, `assignee.displayName`). Resolve the site base URL for issue links.
- **Scopes (minimal):**
  - `read:jira-work` — read project and issue data, search issues, worklogs/comments.
  - `read:jira-user` — view user profile data (names).
  - No write scopes. No Forge LLM, Forge Containers, Rovo, or paid APIs.
- **Permissions and errors:** Jira returns only issues the caller can browse. Handle `401` (not authenticated), `403` (missing scope/permission), `404`, and `429` with `Retry-After` in the resolver; surface permission failures as an explicit unavailable/error state, never as empty success. Avoid extra API calls by requesting only the required fields and caching within a resolver invocation.
- **Provider mapping:** convert each Jira issue into `WorkItem` (status history from changelog transitions, `resolvedAt` from `resolutiondate`, `blocked`/`links` from status, links, and flagged fields, team from a configured team field or component mapping). Convert projects, employees, and outcome definitions (epic keys, configured outcomes, acceptance criteria) into the snapshot. Mark `isDemoData: false` and set `sourceBaseUrl`.

### Proposed Forge manifest fragment (for Member 5 review — not applied)

```yaml
modules:
  jira:globalPage:
    - key: chronosync-daily-contribution
      resource: dailyContributionMain
      resolver:
        function: dailyContributionResolver
      title: ChronoSync — Daily Contribution Intelligence
  function:
    - key: dailyContributionResolver
      handler: index.handler   # handler path must match Member 5's resolver build
resources:
  - key: dailyContributionMain
    path: dist                 # built custom UI bundle from this module
permissions:
  scopes:
    - read:jira-work
    - read:jira-user
```

The function handler and resolver wiring belong to Member 5. This module does not create or change shared manifest, scopes, or Forge configuration.

## Integrations: mocked vs unavailable

| Integration | Status | Notes |
| :--- | :--- | :--- |
| Jira (live) | **Unavailable / adapter ready** | `createLiveJiraProvider(source?)` throws `IntegrationUnavailableError` when no source is wired. Demo Data is used by default and labelled. |
| Jira (Demo Data) | **Mocked with realistic sample records** | Anchored to today with varied completion dates. |
| Bitbucket | **Sample evidence only** | Pull request records are sample `implementationEvidence` (treated as implementation evidence, not outcome delivery). No live Bitbucket API call. |
| Teamwork Graph | **Not integrated** | Contracts allow team/department context to be added later. |
| Confluence | **Not integrated** | No documentation lookup is performed. |
| Rovo / LLMs | **Not used** | Disabled under the $0 budget. Brief is deterministic; no fabricated model calls. |

## Known limitations and data gaps

- Jira link history is not dated. Current issue links are used to derive blockers for a past "as of" date; explicit `blockedSince` gates recorded blockers. Link-derived blockers for historical dates are therefore approximate.
- Status transition names are classified with a default mapping unless Jira's status category is used; custom workflow names outside the default mapping may need a mapping table in the provider.
- Without status history or a resolution date, a Done item is not counted as completed in a period and appears in the Data limitations section.
- Acceptance criteria with no linked work item or a missing linked item are shown as unverifiable/unmet and reported as data gaps.
- Progress updates require recorded evidence; items with an In Progress status and no recorded change are shown without a progress claim.
- Demo Data links use `https://demo.atlassian.net/browse/<KEY>` as clearly labelled sample URLs.
- Cross-project attention uses open assignments in more than one project. No effort weighting is inferred.

## Tests

`npm test` runs 27 Vitest tests across:

- `src/module/daily-contribution/__tests__/aggregation.test.ts` — date-range aggregation, filter scoping, as-of state reconstruction, completed-task detection, no-progress-from-assignment.
- `src/module/daily-contribution/__tests__/outcomes-and-blockers.test.ts` — functional outcome grouping (epic, parent, configured, unmapped), completion gating, blocker identification (recorded, link-derived, delayed), blocked visibility with completed siblings.
- `src/module/daily-contribution/__tests__/brief-and-insights.test.ts` — daily brief contents, evidence on every statement, facts vs inferred risks, empty-day behavior, no leaderboard, Demo Data labelling.

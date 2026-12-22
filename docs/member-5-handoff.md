# Member 5 handoff: Members 1–4 integration

Status: PRs #1–#5 are merged through `integration/members-1-4`. All modules run on demo or mock data. No module is connected to Forge or live Atlassian data yet. No Member 5 code exists in the repository yet.

## What exists

| Member | Location | What is there | Entry points |
|---|---|---|---|
| Member 1 | `modules/personal-execution/` | Personal Execution Assistant: meeting extraction, commitment reconciliation, employee dashboard. Standalone local Node server (`server.js`, `backend.js`), local JSON storage, Atlassian OAuth 2.0 (3LO), Google Meet OAuth, local Whisper transcription. Optional opt-in Groq free-tier analysis and local Ollama option. | `src/index.js` and `src/index.d.ts` (`Commitment`, `PersonalAdapter`, `extract`, `reconcileMeeting`, `confirm`, `complete`, `reminders`, `syncJira`), `WorkspaceAdapter` in `src/data.ts`. |
| Member 2 | Repo root (`package.json`, `index.html`, `src/`) | Daily Contribution Intelligence dashboard with Demo Data, provider abstraction, outcome grouping, employee, project and team summaries, daily brief. | `src/module/daily-contribution/index.ts` (`buildDashboardData`, `createDashboardQuery`, `extractDailyProgressSummary`, `extractOutcomeEvidence`, `demoDataProvider`, `createLiveJiraProvider`, `JiraIssueSource`), contracts in `src/shared/contracts/contribution.ts`. |
| Member 3 | `modules/deadline-impact/` | Deadline Impact Engine: delivery forecast, critical path, risks, root cause, recovery simulator, recommendations. Project Lead Workspace shell with Dashboard, Deadline Intelligence and a Drift Intelligence page that embeds Member 4's dashboard. | `src/index.ts` (`createDeadlineImpactModule`, `createSnapshotSource`, `buildAlerts`, `getForecast`, `mapJiraTask`, `mapJiraDependencies`, `mapDueDateChanges`, `DeadlineIntelligence`). Ports in `src/adapters/ports.ts` (`ProjectDataPort`, `CommitmentPort`, `ContributionPort`, `AlertPort`). |
| Member 4 | `modules/project-drift/` | Project Drift Detector: contracts, rule-based requirement extraction with human approval gate, five mock evidence adapters, local matcher, deterministic verdict engine, requirement status, frozen held-out evaluation (30 cases), local React dashboard for findings. | `src/index.ts` (`DriftDetector`, `extractRequirements`, `createBaselineVersion`, `evaluateBaseline`, `summarizeRequirements`, `fetchMockEvidence`). `LlmMatcher` is an interface only. |

`AGENTS.md` records the team-approved Groq exception for Member 1 only. It is opt-in, off by default, free tier only, and must keep local analysis as the fallback.

## How to run it

Use Node.js 22 or 24. Each package has its own lockfile. Run `npm ci` in each package.

| Module | Commands (from the repo root) | URL |
|---|---|---|
| Member 2 | `npm ci`, `npm run typecheck`, `npm test`, `npm run build`, `npm run dev` | http://127.0.0.1:5173 |
| Member 1 | `cd modules/personal-execution`, `npm ci`, `npm run typecheck`, `npm test`, `npm run build`, `npm start` (server); `npm run dashboard` (dev UI) | http://127.0.0.1:5175, dev UI on 5174 |
| Member 3 | `cd modules/deadline-impact`, `npm ci`, `npm run typecheck`, `npm test`, `npm run build`, `npm run dev`. Also run `npm --prefix ../project-drift ci` for the Drift page. | http://127.0.0.1:5176 |
| Member 4 | `cd modules/project-drift`, `npm ci`, `npm run typecheck`, `npm test`, `npm run eval`, `npm run dashboard`, `npm run dashboard:build` | http://127.0.0.1:5177 |

Ports: 5173 Member 2, 5174 Member 1 dev UI, 5175 Member 1 server, 5176 Member 3, 5177 Member 4.

Optional environment variables:
- Member 1 Atlassian OAuth: `ATLASSIAN_CLIENT_ID`, `ATLASSIAN_CLIENT_SECRET`, `ATLASSIAN_REDIRECT_URI`, optional `ATLASSIAN_CLOUD_ID`. Local default callback: `http://127.0.0.1:5175/api/callback`.
- Member 1 Google Meet OAuth: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`. Local default callback: `http://127.0.0.1:5175/api/google/callback`.
- Member 1 transcription: `WHISPER_CPP_PATH`, `FFMPEG_PATH`, `WHISPER_MODEL_PATH`.
- Member 1 Groq (approved exception, off by default): `GROQ_API_KEY`, `GROQ_FREE_TIER_CONFIRMED=true`, `GROQ_MODEL` in the repo root `.env` or server environment. Set these only on the Groq free tier. Do not commit them.
- Member 1 Ollama (optional, local only): `CHRONOSYNC_OLLAMA_MODEL`. Cloud models are blocked.

## What needs connecting

1. **Forge app, storage, permissions and shared UI shell.** No Forge manifest, resolver, storage or permissions exist in the repo yet. `modules/deadline-impact/src/workspace/` is the shared app shell with sign-in and both workspaces. Member 1's Node server holds accounts, roles, permissions and the shared project record in local JSON files (see its README). Neither runs on Forge yet. Member 5 should own the final app shell, navigation, storage and permissions, and decide which local shell or backend to keep or replace.
2. **Member 4 DriftDetector.** Call `extractRequirements`, `createBaselineVersion` and `evaluateBaseline` from the shared app. Store baselines, approvals, change requests and findings in shared storage. Replace the five mock adapters with real Jira, Confluence, Bitbucket, meeting (Member 1) and test data. Keep `LlmMatcher` unused unless the team approves a provider. Member 3's DriftPage imports Member 4's dashboard `App` and `mock-report` directly; `modules/deadline-impact/src/workspace/drift.css` styles Member 4 class names, so check it after any rename.
3. **Member 3 ports.** Implement `ProjectDataPort` (tasks, links, people, milestones, approved deadlines) in the shared Jira client. Wire `CommitmentPort` to Member 1 and `ContributionPort` to Member 2 with an adapter. Open questions from Member 3's README: which custom field holds the planned start date, which statuses mean deferred, which link type means preferred order, where client-approved deadlines are stored, and whether Forge content permissions allow the inline styles used by the charts and graph. Recalculation triggers and alert delivery (`AlertPort`) need the shared Forge app.
4. **Member 2 live Jira.** Implement `JiraIssueSource` inside a Forge resolver using `@forge/api`, then pass it to `createLiveJiraProvider(source)`. Host the built `dist/` as a Custom UI resource or port the UI into the shared frontend. Minimal scopes: `read:jira-work`, `read:jira-user`. Decide how the root app fits with the shared Forge app.
5. **Member 1 storage and auth.** Implement `PersonalAdapter` / `WorkspaceAdapter` with shared Forge storage and auth, or keep the standalone server as a local reference. Today the server keeps OAuth tokens in memory, stores local data in `.data/` as JSON, and binds to loopback only. Shared encrypted storage and production session handling are still needed. Jira write actions use `read:jira-user`, `read:jira-work`, `write:jira-work`, `read:space:confluence`, `read:page:confluence`; live Jira sync has not been tested with real credentials. Keep Groq opt-in, free-tier only and off by default.
6. **Interface gaps to align.**
   - Member 3's `ContributionPort.contributions(projectId)` expects `Contribution[]` (`contributionId`, `projectId`, `employeeId`, `jiraIssueKey`, `date`, `progressPercent`, `completedWork`, `blockers`, `remainingEffortHours`, `evidenceReferences`). Member 2 exports `ContributionEvent`, `ContributionSnapshot`, `DashboardData` and the digests `extractDailyProgressSummary` / `extractOutcomeEvidence` instead. An adapter is needed.
   - Member 3's `DeliveryForecast` is described as output for Members 2 and 4, but no Member 2 or Member 4 code consumes it yet.
   - Source and evidence types are duplicated. Member 3 copies Member 4's `SourceRef` shape. Member 2's `SourceSystem` includes `teamwork-graph`, `configuration` and `demo`, but no `meeting` or `test`. Member 4's `EvidenceSource` has `meeting`, `jira`, `confluence`, `bitbucket` and `test`. Member 1 has its own `Commitment` and `Meeting` types. Member 5 owns the final shared types; unify these when wiring.
7. **Known gaps.**
   - All dashboards use demo or mock data. No live Atlassian or Google API call has been tested with real credentials. No Forge runtime test exists.
   - Member 3's Project Lead Workspace leaves Project Intelligence, Team Execution and Daily Contributions as "Soon".
   - Member 2's root app, Member 3's workspace and Member 4's dashboard are separate apps with no shared navigation.
   - No CI workflow exists. CodeRabbit passed on PR #5, skipped on PRs #3 and #4, and reported no check on PRs #1 and #2.
   - Member 2 has no hours or percent fields in its daily data, so Member 3 reads remaining effort from Jira unless a port supplies it.

## Checks run on the integration branch

| Area | Result |
|---|---|
| Member 2 root app | `npm ci`, typecheck pass, 27 tests pass, build pass |
| Member 4 project-drift | `npm ci`, typecheck pass, 75 tests pass, eval 30/30 (drift precision 1, recall 1), dashboard build pass |
| Member 3 deadline-impact | `npm ci`, typecheck pass (both configs), 72 tests pass, build pass |
| Member 1 personal-execution | `npm ci`, typecheck pass, 44 tests pass, build pass |

Total: 218 tests pass.

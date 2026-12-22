# ChronoSync: Deadline Impact Engine

Member 3's module. It forecasts when a project will finish, explains why it is late, and tests ways to recover.

**Status:** works on demo data. It is not connected to Forge or live Atlassian data, and it writes nothing to Jira.

## Run it

Needs Node.js 22 or 24. From `modules/deadline-impact/`:

```bash
npm ci
npm test
npm run typecheck
npm run build
```

## The unified workspace

`src/workspace/` is the ChronoSync app: sign-in, both workspaces and their navigation. Run it from the repository root, which also starts the server it needs. See the [root README](../../README.md#run-the-unified-workspace) for accounts.

```bash
npm run workspace  # http://127.0.0.1:5176
```

- The Deadline Impact module itself does not depend on this folder.
- **Pages.** `navigation.ts` lists the pages of each role. Employee pages are Member 1's app at `#/me`. This only decides what is drawn: the server checks every request.
- **Data.** `lead.tsx` loads the projects this person leads from the server and refreshes every five seconds. `contributions.ts` turns them into the shape Member 2's page reads. In demo mode the server gets its data from `serverSeed.ts`, which reads `src/fixtures/demo.ts` and Member 4's sample drift data.
- **Look.** `src/theme.css` has the colours for light and dark mode. `personal.css`, `contributions.css` and `drift.css` apply them to the other members' class names, so they need an update if a class is renamed.
- Only the Northwind project has drift data.

## The page

One page, **Deadline Intelligence**, for the Project Lead Workspace. Four views (Deadline overview, Schedule, Risks and causes, Recovery) hold its eight sections. Each section can be folded and shows its main result when closed:

| Section | Shows |
| :--- | :--- |
| Deadline overview | Committed and predicted dates for the project, its milestones and all other projects |
| Interactive timeline | Week and month calendar of task cards, with the original plan, actual and forecast dates |
| Critical path | The tasks that set the finish date |
| Dependency graph | Task links, blockers, and what a slip does to later work |
| Risk register | At-risk tasks, milestones and projects, with data gaps |
| Root cause analysis | Where the delay started, with evidence |
| Recovery simulator | What-if changes and the revised forecast |
| Recommendations | A recovery plan and single changes to try |

The shared app can mount this page alone. `buildAlerts` and `getForecast` give any other dashboard its deadline figures.

## How the forecast works

Every date comes from calculation. No AI service is used.

1. **Remaining effort.** The newer of Member 2's daily update and Jira's remaining estimate. If neither exists: estimate and progress, then estimate alone.
2. **Dependency graph.** Circular links are named, and no date is given until they are fixed.
3. **Critical Path Method.** Forward and backward passes give earliest dates, latest dates and slack.
4. **People.** One person does one task at a time, so CPM runs again with that order included. The result can be later than dependencies alone suggest.
5. **Delay.** `max(0, forecast finish - approved deadline)` in working days, skipping weekends and holidays.
6. **Root cause.** A task is blamed only for lateness it added, not lateness it inherited.

### Assumptions to agree as a team

| Assumption | Value | Where |
| :--- | :--- | :--- |
| Critical risk | More than 5 working days late | `riskEngine.ts` |
| High risk | 1 to 5 working days late | `riskEngine.ts` |
| Medium risk | On time with 1 day of buffer or less, or an undated blocker on critical work | `riskEngine.ts` |
| Two people on one task | 85% efficiency | `forecast.ts` |
| Hours per day, if unknown | 8 | `forecast.ts` |
| Missing estimates | Up to a third use the median task size; above that, no forecast | `forecast.ts` |
| Past velocity | Used after 3 finished tasks with logged hours, limited to 0.5x to 2x | `effort.ts` |
| Work order for one person | Manager priority, then started work, then least slack | `scheduler.ts` |

Not modelled: leave, part-time splits across projects, and one person shared between two projects.

## Use it from another module

```ts
import { createDeadlineImpactModule, createSnapshotSource } from '@chronosync/deadline-impact';

const source = createSnapshotSource({ projects, commitments, contributions });
const forecast = await createDeadlineImpactModule(source).getForecast(projectId); // DeliveryForecast | null
```

`null` means the project has no approved deadline. The page mounts with `<DeadlineIntelligence source={source} projectId={projectId} />` and `src/styles.css`. It needs no router. The build uses relative paths, intended for Forge Custom UI but not yet tested there.

## What each teammate needs to provide

| Who | What | State |
| :--- | :--- | :--- |
| Member 1 | `commitments()` | Not connected here. Their `Commitment` shape on branch `member1` fits. Project and account IDs must match across modules. |
| Member 2 | `contributions(projectId)` | Not connected here. Branch `member2` sends no `remainingEffortHours` or `progressPercent`, so Jira must hold up-to-date remaining hours. |
| Member 4 | Reads `DeliveryForecast` | Source links and the Northwind demo project match their module. |
| Member 5 | `ProjectDataPort`: tasks, links, people, milestones, approved deadlines | No branch yet. `src/adapters/jira.ts` maps Jira REST v3 issues, but has only been tested on hand-written samples. |

Open questions for Member 5:

- Which custom field holds the planned start date?
- Which Jira statuses mean "deferred"?
- Which link type means "preferred order"? Only those tasks may overlap.
- Where are client-approved deadlines stored? A due date edited in Jira is treated as a proposal, not an approval.
- Forge blocks some inline styles by default. The charts and graph use them, so check the app's content permissions.
- Recalculation triggers and alert delivery need the shared Forge app.

Rovo explanations are not included, because the repository's $0 policy blocks Rovo until the team approves it. `explainForecast` writes the brief from calculated figures instead.

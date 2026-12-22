# Member 4: Project Drift Detector

**Status (22 Dec 2026):** a working prototype on mock data, in two draft pull requests. Nothing is merged, and it is not yet connected to Forge or real Atlassian data.

This summary is based on the coding agent's reports. Test results below are as it reported them.

## Pull requests
| PR | Contents | Targets |
|---|---|---|
| [#1](https://github.com/Deon-codes/codegeist/pull/1) | Data types, interfaces, mock data | `main` |
| [#2](https://github.com/Deon-codes/codegeist/pull/2) | Rule engine, evaluation, local dashboard | `feature/drift-contracts` |

All code is in `modules/project-drift/`.

## Done
- Data types for requirements, acceptance criteria, baselines, approvals, evidence, verdicts and findings
- Rule-based requirement extraction, with human approval before baselining
- Mock adapters for meetings, Jira, Confluence, Bitbucket and tests
- Local matcher (explicit ID first, then word and synonym matching), with no paid AI
- Rule-based verdicts: Met, Missing, Drift, Unverified, Approved change (Partial is shown per requirement)
- Earliest drift origin, and a separate list of unrequested features
- Local drift dashboard with source links

## How to run
From `modules/project-drift/`:

```bash
npm install
npx tsc --noEmit
npx vitest run
npm run eval
npm run dashboard
```

## Test results
- Type check and dashboard build pass
- 75 of 75 tests pass
- Evaluation: **29/30 on the first run**, 30/30 after a fix

The failed case (E14: removed, restored, removed again) led to a rule change, so it is no longer held out. The cases and rules had the same author, so these scores do not show accuracy on real project data.

## Remaining for Member 4
- [ ] Record the first-run result in the README and PR #2
- [ ] Run new test cases written by a teammate, without changing rules first
- [ ] Get PR #1 reviewed and merged (merge commit, not squash)
- [ ] Point PR #2 at `main`, rerun checks and get it reviewed
- [ ] Replace mock adapters with real Jira, Confluence, Bitbucket and Loom data (with Member 5)
- [ ] Look into Teamwork Graph and Rovo (team approval needed for anything paid)
- [ ] Check that findings show the potential impact on the client

## Needed from others
| Who | What they need to do | What they get from Member 4 |
|---|---|---|
| Member 1 | Provide meeting decisions and commitments, with source link and time | Approved requirement baseline |
| Member 2 | Provide daily project summaries; show drift reports on the leadership dashboard | Baseline and drift findings |
| Member 3 | Provide deadline forecasts and risks | Baseline |
| Member 5 | Set up the Forge app, storage, permissions, shared APIs and navigation; integrate this module | The `DriftDetector` interface and dashboard |
| Everyone | Review the data types in PR #1 before building on them; help test | |
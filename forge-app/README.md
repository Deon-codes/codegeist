# ChronoSync Forge app (Member 5)

Shared runtime for the four modules: one Forge app, shared data models, storage, access control and navigation.

## Layout
| Path | Purpose |
|---|---|
| `manifest.yml` | Jira global page, daily trigger, scopes. App id is a placeholder until `forge register`. |
| `src/shared/models.ts` | Shared types. **Re-exported from the modules that own them** (type-only), so a module change breaks the build here instead of drifting silently. Adds only roles, module ids and `ProjectConfig`. |
| `src/shared/mock.ts` | Demo data built from each module's own fixtures. |
| `src/forge/ports.ts` | Jira-backed `ProjectDataPort` (Member 3's contract). Uses Member 3's Jira mappers. |
| `src/forge/providers.ts` | Real deadline provider: Jira -> Member 3's engine -> `DeliveryForecast`. |
| `src/forge/jira-requester.ts` | Paged Jira search and project list via `@forge/api`. |
| `src/shared/registry.ts` | **Integration point.** Each member swaps their mock provider for a real one. |
| `src/shared/storage.ts` | Forge KVS key scheme. |
| `src/shared/jira.ts` | Shared Jira search and admin check. |
| `src/shared/access.ts` | Roles: employee, manager, admin. |
| `src/resolvers/index.ts` | Backend functions called by the UI. |
| `src/triggers/daily.ts` | Daily job; each module adds its refresh here. |
| `src/frontend/index.tsx` | UI Kit shell with one tab per module. |

## Run checks (no Atlassian login needed)
```sh
npm install
npm run typecheck
npm test
```

## Not done yet (needs login or team approval)
- `forge register`, `forge deploy`, `forge install` (needs `forge login`; use Node 22 or 24; shared site needs team approval).
- Teamwork Graph and Rovo: not wired. Rovo is blocked by the $0 policy until the team approves.
- Bitbucket evidence needs a second Forge app (a Forge app cannot hold Jira and Bitbucket scopes together).
- Real providers: only Member 3's (Jira -> forecast) exists, opt-in with `live: true` in the resolver. Modules 1, 2 and 4 still return fixture data. Commitment and contribution ports default to empty until Members 1 and 2 supply adapters.
- Member 3's open questions are answered by `ProjectConfig` in KVS (client, milestones, approved deadlines, start-date field, deferred statuses), but nothing edits it yet: there is no config UI.
- The Forge bundler building the relative imports into `../modules/*` has not been tested (needs a registered app and `forge deploy`).
- Scopes in the manifest and the Jira/KVS calls are written from docs and typechecked, but not yet run against a real site.

## Workspace (Custom UI)

The page in Jira is the React workspace from `modules/deadline-impact`, built as Forge Custom UI. The workspace calls `/api/...`; `forge-entry.tsx` sends those calls to the `api` resolver, which answers the same routes as the local server (`src/api/router.ts`) from live Jira and Forge storage.

```
cd modules/deadline-impact && npm ci && (cd ../personal-execution && npm ci) && npm run build:forge   # writes forge-app/static/workspace
cd ../../forge-app && forge deploy -e development
```

`static/` is a build output and is not committed. Setup tools (create test data, propose and approve a drift baseline) are in Jira settings > Apps > ChronoSync Setup.

# ChronoSync Forge app (Member 5)

Shared runtime for the four modules: one Forge app, shared data models, storage, access control and navigation.

## Layout
| Path | Purpose |
|---|---|
| `manifest.yml` | Jira global page, daily trigger, scopes. App id is a placeholder until `forge register`. |
| `src/shared/models.ts` | Data models shared by all modules (every insight carries `sources`). |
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
- Real providers for modules 1-4 (all return mock data now).
- Scopes in the manifest and the Jira/KVS calls are written from docs and typechecked, but not yet run against a real site.

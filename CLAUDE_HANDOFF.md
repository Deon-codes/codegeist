# Claude handoff: unified ChronoSync workspace

> **Temporary file. Delete this file once the follow-up work is complete.**

Status: pushed to `main` on 2026-12-22 from branch `feat/unified-workspace`. The original PR-only instruction was replaced by the user's direct request to push this work to `main`.

## What was done

1. **Fixed Member 1's two non-UTF-8 files** (commit `a7da59a`)
   - `modules/personal-execution/src/MeetingAssistant.tsx`: replaced byte `0xB7` with UTF-8 `·` (same visible character).
   - `modules/personal-execution/groq-analysis.js`: replaced bytes `0x91`-`0x94` with UTF-8 `‘ ’ “ ”` (same visible characters).
   - Member 1 typecheck, 44 tests and build pass.

2. **Combined the UIs under Member 3's workspace shell** (`modules/deadline-impact`)
   - Added sidebar link **Daily Contributions** (was "Soon") and a new **Personal Execution** entry in Member 3's existing sidebar style.
   - Left **Project Intelligence** and **Team Execution** as "Soon".
   - Kept Member 3's Dashboard, Deadline Intelligence and Member 4's Drift page as they are.
   - New pages: `modules/deadline-impact/src/workspace/ModulePages.tsx`:
     - `#/contributions` mounts Member 2's existing root App (`src/App.tsx`) and styles.
     - `#/personal` mounts Member 1's existing App (`modules/personal-execution/src/App.tsx`) inside a `MemoryRouter`, so all its pages (Overview, My Tasks, Meeting Assistant, Calendar, My Projects, Notifications, Settings) are reachable through its own navigation.
   - Style isolation: `EmbeddedModule.tsx` renders each module in a **shadow root** and prepends `:host{display:block}`, `.embedded-module-root{all:initial;display:block}`. `scopeModuleCss` rewrites `:root`, `html`, `body` to `.embedded-module-root` so Member 1/2 keep their own base font, colours, variables and background without leaking into Member 3, and without Member 3's styles leaking in.
   - `EmbeddedModule` intercepts same-page `a[href^="#"]` clicks inside the shadow root (Member 2's "Skip to dashboard" link) so they scroll inside the module instead of changing the shell hash.

3. **Vite/dev wiring** (`modules/deadline-impact/vite.config.ts`)
   - `server.fs.allow` changed from `['..']` to `['../..']` so the workspace can read Member 2 at repo root.
   - Added `/api` proxy to `http://127.0.0.1:5175` (Member 1 backend).
   - Added `react-router-dom@7.18.8` to `modules/deadline-impact/package.json` + lockfile and to Vite `resolve.dedupe`, so the wrapper's `MemoryRouter` and Member 1 use one router copy.

4. **One-command start**
   - New `scripts/workspace.mjs` and root script `npm run workspace`.
   - It checks `node_modules` in root, `modules/personal-execution`, `modules/deadline-impact` and `modules/project-drift`, then starts Member 1's backend (`npm start` on 5175) and Member 3's Vite workspace (5176).
   - Verified from a terminal: 5175 and 5176 listen; `GET http://127.0.0.1:5176/api/session` returns 200 through the proxy.

5. **TypeScript config**
   - `modules/deadline-impact/tsconfig.workspace.json` sets `noUncheckedIndexedAccess: false` because imported Member 1/2 source files did not pass Member 3's stricter workspace pass. The base `tsconfig.json` (which excludes `src/workspace`) still uses `true`.

6. **README** updated with unified install/run steps and standalone app commands/ports.

## Checks run

| Package | Result |
|---|---|
| Root (Member 2) | `typecheck` pass, 27 tests pass, `build` pass |
| `modules/personal-execution` (Member 1) | `typecheck` pass, 44 tests pass, `build` pass |
| `modules/deadline-impact` (Member 3) | `typecheck` (both configs) pass, 72 tests pass, `build` pass |
| `modules/project-drift` (Member 4) | `typecheck` pass, 75 tests pass, eval 30/30 (precision 1, recall 1), `dashboard:build` pass |

Browser checks completed before the push:
- Unified sidebar shows links for Daily Contributions, Personal Execution, Deadline Intelligence, Drift Intelligence; two "Soon" entries remain.
- Daily Contributions renders Member 2 with its own background `#f1f2f4`, colour and font; no console errors.
- Personal Execution renders Member 1 with its own background `#edf0f0`, font, sidebar and header. Overview, My Tasks and Meeting Assistant navigated successfully with no console errors.
- After adding `all:initial`, a full reload confirmed `.embedded-module-root` has `line-height: normal`. The final visual pass over every screen was stopped by the user before completion.

## Gaps, risks and things to verify next

1. **Finish the screenshot/visual comparison.** Untracked screenshots exist in `docs/screenshots/before/` and `docs/screenshots/after/`. They are not committed. Still to check after the final `all:initial` change:
   - Member 1: Calendar, My Projects, Notifications, Settings; Meeting Assistant button height should now match standalone (standalone was 34px; before reset it was 39px); dialogs/review overflow.
   - Member 2: full dashboard scroll and responsive layout inside the 1200px content area (standalone was tested at 1440px). Check `topbar`/filters and footer.
   - Member 3: Dashboard, Deadline Intelligence (Overview, Schedule, Risks and causes, Recovery) and Drift page unchanged.
   - Member 4 standalone at 5177 still works.
   - Member 2 "Skip to dashboard" link in shadow DOM; check it scrolls to `#main-content` and the shell hash stays `#/contributions`.
2. **Member 1 routing is in-memory.** `MemoryRouter` keeps Member 1 pages working but URLs stay `#/personal`; refresh/back resets to Overview. If URL/deep-link behaviour matters, sync Member 1 routes with the shell hash or add routes in Member 3 (needs a decision; do not redesign Member 1).
3. **Style isolation is runtime CSS rewriting.** `scopeModuleCss` only remaps `:root`, `html`, `body`; other global selectors are scoped naturally by the shadow root. `app.css` includes `@import "tailwindcss/utilities.css"` — Vite/Tailwind processed it into the inline string in the build; verify production build styling at 5176 `vite preview` as well as dev. Watch for inherited properties from Member 3 (reset with `all:initial`) and `min-height:100vh` inside Member 3's scroll area (may add ~56px scroll at bottom).
4. **Member 1 connected mode through the shell is untested.** Demo mode works. OAuth buttons point to `/api/connect` / `/api/google/connect` (now proxied through 5176), but callback defaults still use `http://127.0.0.1:5175/...`. Google Meet, Confluence, Jira sync, recording/transcription and Groq are not exercised. `npm run workspace` starts backend via `npm start` but does not build Member 1's `dist`; Member 1's standalone UI at 5175 needs `npm run build` first.
5. **Dependencies/install assumptions.** The unified app needs `npm ci` in root, `modules/personal-execution`, `modules/deadline-impact` and `modules/project-drift`. `modules/deadline-impact` now declares `react-router-dom`; `modules/personal-execution` still needs its own `node_modules` for runtime source imports. `npm run workspace` prints install commands if any are missing.
6. **Groq regex encoding fix may slightly change matching.** The old bytes in `groq-analysis.js` were invalid UTF-8 (Node would likely see replacement characters); they are now real curly quotes. Tests pass, but review if Groq behavior changes.
7. **Scope judgment.** The old root command `npm run dev` still starts Member 2 standalone at 5173. The unified app is `npm run workspace` at 5176. `docs/member-5-handoff.md` was not updated. `origin/test` still has the unrelated old commit `17ac45e testing`.
8. **No PR was opened for this branch** because the user asked to push directly to `main`. Branch `feat/unified-workspace` has the same commits as `main` after the fast-forward; it was not pushed separately. The unified workspace was left running during development on ports 5175/5176; stop it with Ctrl+C or kill the `npm run workspace` process if stale.

## Files changed
- `modules/personal-execution/src/MeetingAssistant.tsx`, `modules/personal-execution/groq-analysis.js` (UTF-8 fix)
- `modules/deadline-impact/src/workspace/Shell.tsx`, `navigation.ts`, `EmbeddedModule.tsx`, `ModulePages.tsx`
- `modules/deadline-impact/vite.config.ts`, `tsconfig.workspace.json`, `package.json`, `package-lock.json`
- `scripts/workspace.mjs`, root `package.json`, `README.md`
- `CLAUDE_HANDOFF.md` (this temporary file)

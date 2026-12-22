# Codegeist 2026 — Atlassian Forge Workspace

Team development workspace for **Atlassian Codegeist 2026**, built on **Atlassian Forge**.

## Current Stage

**Environment & Onboarding Preparation, plus Member 2 module implementation.**
Member 2 has built the **Daily Contribution Intelligence** dashboard as a self-contained React + TypeScript module with Demo Data and a Jira provider adapter. Shared Forge integration is still pending Member 5. Do not provision shared sites or enable paid services.

- Run the module: see [docs/member-2-daily-contribution.md](docs/member-2-daily-contribution.md) (`npm install`, `npm run dev`, `npm test`, `npm run build`).
- Live Jira is not connected yet. The dashboard shows clearly labelled **Demo Data** by default.

## Run the unified workspace

One app with a sign-in page and two workspaces. Employees get their own work (Member 1). Project leads get the leadership pages (Members 2, 3 and 4) and can switch to their own work.

Install each package once. Each package has its own lockfile:

```sh
npm ci
npm --prefix modules/deadline-impact ci
npm --prefix modules/personal-execution ci
npm --prefix modules/project-drift ci
```

Create the two demo accounts. This writes their emails and random passwords to `.env`, which Git ignores:

```sh
npm run setup:demo
```

Start the server (port 5175) and the workspace (port 5176) from the repo root:

```sh
npm run workspace
```

Open http://127.0.0.1:5176 and sign in with an account from `.env`. To start the demo again from the beginning, stop the workspace and delete `modules/personal-execution/.data/demo`.

### Accounts and roles

- Roles are `EMPLOYEE` and `PROJECT_LEAD`. They live in the server's records. Nothing a browser sends can change them.
- There is no open registration. A project lead invites employees to their own projects under **Integrations & Settings**. Only someone with access to the server can add a project lead:

```sh
npm run accounts -- invite --email ada@example.com --name "Ada" --team Delivery --role lead --project ACME:"Acme portal"
npm run accounts -- reset --email ada@example.com
```

- Both commands print a one-time link. There is no email service, so the app has no "Forgot password" button. `reset` is the recovery path.
- **Continue with Google** appears when the Google client in `.env` is set. It signs in people who already have an account. It gives no access to Meet or Calendar, which each person connects separately.
- Turn demo mode off for real use by removing the `CHRONOSYNC_DEMO_*` lines. Demo mode refuses to start with `NODE_ENV=production`, and real accounts use a separate data folder.
- How it is enforced: [modules/personal-execution/README.md](modules/personal-execution/README.md#sign-in-and-permissions).

Standalone apps are still available:

| Module | Command | URL |
|---|---|---|
| Member 2 | `npm run dev` from the repo root | http://127.0.0.1:5173 |
| Built workspace | `npm --prefix modules/deadline-impact run build`, then `npm --prefix modules/personal-execution start` | http://127.0.0.1:5175 |
| Member 1, browser-only sample data | `npm --prefix modules/personal-execution run dashboard` | http://127.0.0.1:5174 |
| Member 4 | `npm --prefix modules/project-drift run dashboard` | http://127.0.0.1:5177 |

## Strict Zero-Cost Policy ($0 Budget)

Our team's total budget is **$0**.
- Never enable billing, add a payment method, or use services without a free allowance (such as Forge LLMs or Forge Containers).
- Never configure or use Rovo MCP / Rovo credits unless explicitly verified as $0 and approved by the team.
- Read [Cost and Billing](planning/technical/COST-AND-BILLING.md) before using any Forge capability.

## Quick Onboarding

1. Read [00-START-HERE.md](planning/00-START-HERE.md) for the workspace map.
2. Follow [TEAM-ONBOARDING.md](planning/setup/TEAM-ONBOARDING.md) for the step-by-step setup sequence.
3. Set up Forge locally using [FORGE-SETUP.md](planning/setup/FORGE-SETUP.md).
4. Configure your AI coding agent (Claude Code, Codex, or Google Antigravity) using [AI-AGENT-SETUP.md](planning/setup/AI-AGENT-SETUP.md).
5. Verify your setup with [SETUP-VERIFICATION.md](planning/testing/SETUP-VERIFICATION.md) and [SMOKE-TEST.md](planning/testing/SMOKE-TEST.md).

## Documentation Map

- **Start Here:** [planning/00-START-HERE.md](planning/00-START-HERE.md)
- **Setup:** [FORGE-SETUP.md](planning/setup/FORGE-SETUP.md), [AI-AGENT-SETUP.md](planning/setup/AI-AGENT-SETUP.md), [TEAM-ONBOARDING.md](planning/setup/TEAM-ONBOARDING.md), [TROUBLESHOOTING.md](planning/setup/TROUBLESHOOTING.md)
- **Technical & Cost:** [FORGE-MCP-OVERVIEW.md](planning/technical/FORGE-MCP-OVERVIEW.md), [COST-AND-BILLING.md](planning/technical/COST-AND-BILLING.md)
- **Testing:** [SETUP-VERIFICATION.md](planning/testing/SETUP-VERIFICATION.md), [SMOKE-TEST.md](planning/testing/SMOKE-TEST.md)

# Codegeist 2026 — Atlassian Forge Workspace

Team development workspace for **Atlassian Codegeist 2026**, built on **Atlassian Forge**.

## Current Stage

**Environment & Onboarding Preparation, plus Member 2 module implementation.**
Member 2 has built the **Daily Contribution Intelligence** dashboard as a self-contained React + TypeScript module with Demo Data and a Jira provider adapter. Shared Forge integration is still pending Member 5. Do not provision shared sites or enable paid services.

- Run the module: see [docs/member-2-daily-contribution.md](docs/member-2-daily-contribution.md) (`npm install`, `npm run dev`, `npm test`, `npm run build`).
- Live Jira is not connected yet. The dashboard shows clearly labelled **Demo Data** by default.

## Run the unified workspace

The unified app uses Member 3's Project Lead Workspace as the shell and theme. It shows Member 2's dashboard under **Daily Contributions**, all Member 1 pages under **Personal Execution**, Member 3's Dashboard and Deadline Intelligence, and Member 4's Drift Intelligence.

Install each package once. Each package has its own lockfile:

```sh
npm ci
npm --prefix modules/personal-execution ci
npm --prefix modules/deadline-impact ci
npm --prefix modules/project-drift ci
```

Start the workspace and Member 1's backend with one command from the repo root:

```sh
npm run workspace
```

Open http://127.0.0.1:5176. The command starts Member 1's backend on http://127.0.0.1:5175 and the workspace on 5176. The workspace proxies `/api` calls to the backend.

Standalone apps are still available:

| Module | Command | URL |
|---|---|---|
| Member 2 | `npm run dev` from the repo root | http://127.0.0.1:5173 |
| Member 1 | `npm --prefix modules/personal-execution run build` then `npm --prefix modules/personal-execution start` | http://127.0.0.1:5175 |
| Member 1 dev UI | `npm --prefix modules/personal-execution run dashboard` (backend on 5175 must run) | http://127.0.0.1:5174 |
| Member 3 | `npm --prefix modules/deadline-impact run dev` | http://127.0.0.1:5176 |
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

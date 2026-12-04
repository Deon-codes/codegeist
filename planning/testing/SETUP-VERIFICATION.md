# Setup Verification Checklist

Complete this checklist independently after following [TEAM-ONBOARDING.md](../setup/TEAM-ONBOARDING.md).

## Local Prerequisites
- [ ] `node --version` returns a supported LTS version (`22.x` >= 22.23.4 or `24.x` >= 24.22.1).
- [ ] `npm --version` succeeds.
- [ ] `forge --version` succeeds and prints the installed `@forge/cli` version.

## Atlassian Authentication & Access
- [ ] `forge login` completed using your **own** Atlassian API scoped token.
- [ ] `forge whoami` displays your Atlassian account name and email.
- [ ] You have access to the team's **Developer Space** with the appropriate role (**Developer** or **Admin**).
- [ ] You have an authorized **development site** (`*.atlassian.net`) where you can install test apps.

## AI Coding Agent Configuration
- [ ] Your chosen agent (Claude Code, Codex, or Google Antigravity) loads [`AGENTS.md`](../../AGENTS.md).
- [ ] For Claude Code / Codex: `forge skills status` shows Forge skills and documentation MCPs installed.
- [ ] For Google Antigravity: Local MCP config (if used) is stored outside the repository.
- [ ] **Rovo MCP** is **not** enabled.

## Zero-Cost Compliance
- [ ] No payment method or billing is enabled.
- [ ] No Forge LLMs, Forge Containers, or paid external APIs are configured.
- [ ] No API tokens or credentials are present in `git status` or tracked files.

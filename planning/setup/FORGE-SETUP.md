# Atlassian Forge Setup Guide

This guide explains how to independently set up Atlassian Forge on your local machine.

> **Important:** Logging into Jira or Confluence in your web browser does **not** authenticate the Forge CLI, nor does it connect your AI coding agent to Forge documentation or your Atlassian workspace. Each tool uses its own authentication mechanism (see [Authentication Boundaries](#authentication-boundaries)).

## 1. Prerequisites: Node.js and npm

Atlassian Forge requires a supported Long-Term Support (LTS) release of Node.js:
- **Node.js 22.x** (22.23.4 or later) or **Node.js 24.x** (24.22.1 or later)

**macOS / Linux (recommended via `nvm`):**
```bash
nvm install --lts
nvm use --lts
```

**Windows:**
Download and run the LTS installer from [nodejs.org](https://nodejs.org/).

**Verify:**
```bash
node --version
npm --version
```

Official docs: [Getting started with Forge](https://developer.atlassian.com/platform/forge/getting-started/)

## 2. Install the Forge CLI

Install the Forge CLI globally:
```bash
npm install -g @forge/cli@latest
```

**Verify installation:**
```bash
forge --version
```
Expected result: Prints the installed `@forge/cli` version number (e.g., `12.x.x` or later).

## 3. Create an Atlassian API Scoped Token

1. Go to [Atlassian Account Security](https://id.atlassian.com/manage-profile/security/api-tokens).
2. Click **Create API token** (or **Create API token with scopes** if prompted).
3. Give it a descriptive label (e.g., `forge-cli-codegeist`).
4. Copy the token immediately and store it securely. **Never commit it to Git or share it with teammates.**

## 4. Authenticate the Forge CLI

Run:
```bash
forge login
```
Enter your Atlassian account email and paste your API token when prompted.

**Verify authentication:**
```bash
forge whoami
```
Expected result: Displays your Atlassian account name and email.

## 5. Understand Forge Developer Spaces

A **Developer Space** is the Atlassian container for your Forge apps, team members, and billing/usage tracking.
- Every Forge app belongs to a Developer Space.
- Do not create duplicate shared spaces; ask your team lead for access to the team's Developer Space (see [TEAM-ONBOARDING.md](TEAM-ONBOARDING.md)).

Official docs: [Developer Spaces](https://developer.atlassian.com/platform/forge/developer-space/)

## 6. Provision a Demo Development Site

You need an Atlassian Cloud development site (e.g., Jira/Confluence) to install and test Forge apps:
1. Visit [go.atlassian.com/cloud-dev](https://go.atlassian.com/cloud-dev) (or the Atlassian Developer Console) to provision a free developer site, **or** use an existing authorized team dev site.
2. Confirm you have site admin access on that dev site so you can install apps.

> **Note:** Do not provision or modify shared team sites without explicit team approval.

## 7. Core Forge App Lifecycle Commands

When running a temporary test (see [SMOKE-TEST.md](../testing/SMOKE-TEST.md)), create it **outside** this repository (e.g., `../codegeist-forge-smoke-test/`):

1. **Create a temporary app:**
   ```bash
   forge create
   ```
2. **Deploy the app:**
   ```bash
   forge deploy
   ```
3. **Install on a development site:**
   ```bash
   forge install
   ```
   Select the product (e.g., Jira) and enter your development site URL (e.g., `your-site.atlassian.net`).
4. **Start local development (tunneling):**
   ```bash
   forge tunnel
   ```
   Routes requests from your dev site to your local machine for rapid iteration.
5. **View application logs:**
   ```bash
   forge logs
   ```
6. **Clean up temporary resources:**
   - Uninstall from the dev site: `forge uninstall`
   - Delete the local temporary folder (`../codegeist-forge-smoke-test/`) when done.

## Authentication Boundaries

| Mechanism | What it authenticates | Does it authenticate the others? |
| :--- | :--- | :--- |
| **Browser login to Jira/Confluence** | Your web session in Atlassian Cloud | **No** — does not log in `forge` CLI or AI agents |
| **`forge login` (API token)** | Your local Forge CLI for deploying, installing, tunneling, and viewing logs | **No** — does not log in your browser or AI agent MCPs |
| **Forge / ADS Documentation MCP** | Connects your AI coding agent to public Forge & Atlassian Design System docs | **No** — read-only documentation; no workspace access |
| **Atlassian Rovo MCP** | Connects an AI client to live Jira/Confluence workspace data via OAuth 2.1 | **Separate** — disabled by default due to our $0 budget |

# AI Coding Agent Setup

Our team supports three AI coding environments: **Claude Code**, **OpenAI Codex**, and **Google Antigravity**. All three must follow the canonical rules in [`AGENTS.md`](../../AGENTS.md).

> **Security Rule:** Never commit API tokens, credentials, or personal MCP configurations to shared repository files.

## 1. Claude Code

- **Project Instructions:** Claude Code reads [`CLAUDE.md`](../../CLAUDE.md) at the repository root, which imports [`AGENTS.md`](../../AGENTS.md) using `@AGENTS.md`.
- **Forge Developer Skills & MCP:**
  Run from the repository root:
  ```bash
  forge skills install --agent claude --scope project
  ```
  Alternatively, inside Claude Code:
  ```text
  /plugin install forge-skills@claude-plugins-official
  ```

## 2. OpenAI Codex

- **Project Instructions:** Codex automatically discovers [`AGENTS.md`](../../AGENTS.md) at the repository root.
- **Forge Developer Skills & MCP:**
  Run from the repository root:
  ```bash
  forge skills install --agent codex --scope project
  ```
  Alternatively, using Codex CLI:
  ```bash
  codex plugin marketplace add atlassian/forge-skills --ref main
  codex plugin add forge-skills@atlassian-forge-skills
  ```

## 3. Google Antigravity

- **Project Instructions:** Google Antigravity reads workspace instructions/rules (including [`AGENTS.md`](../../AGENTS.md) and `.agents/rules/` if configured).
- **Forge Skills CLI Support:** `forge skills install` officially lists agents such as `claude`, `codex`, `cursor`, `gemini`, `copilot`, and `vscode`. It does **not** list `antigravity` as a dedicated `--agent` target.
- **MCP Configuration for Antigravity:** Configure MCP servers in your local Antigravity MCP config (`~/.gemini/antigravity/mcp_config.json`) rather than committing personal configs to the repo. You can point it to the public Forge MCP / Atlassian Design System MCP (`@atlaskit/ads-mcp`) if needed.

## 4. Verifying Forge Skills & MCP Installation

For agents configured via the Forge CLI, verify installation with:
```bash
forge skills status
```
Expected result: Lists configured agents (`claude`, `codex`, etc.), installed skills, and MCP server status.

## 5. What Forge Skills & Documentation MCPs Provide

- **Forge Developer Skills:** Curated workflows and best practices for Forge app development, `manifest.yml` structure, and Atlassian Cloud APIs.
- **Forge MCP Server:** Remote MCP server exposing up-to-date Forge documentation, module catalogs, and code guidelines.
- **Atlassian Design System (ADS) MCP (`@atlaskit/ads-mcp`):** Provides live context on ADS React components, design tokens, icons, and accessibility guidelines.

## 6. Atlassian Rovo MCP (Disabled by Default — $0 Budget)

**Atlassian Rovo MCP** (`https://mcp.atlassian.com/v2/mcp`) is **not** the same as the Forge documentation MCP. Rovo MCP connects an AI client to **actual Jira, Confluence, and Bitbucket workspace data** using OAuth 2.1.

- **Cost / Credit Risk:** Do not assume Rovo credits are unlimited or free.
- **Policy:** Rovo MCP is **disabled by default**. Do not configure or use Rovo MCP or credit-consuming Rovo features unless the team explicitly verifies zero-cost usage and approves it.

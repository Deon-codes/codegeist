# Forge & MCP Technical Overview

This document explains how Atlassian Forge's CLI, skills, MCP servers, and runtime workflow fit together.

## Core Components

| Component | Purpose |
| :--- | :--- |
| **Forge CLI** | Local command-line tool (`@forge/cli`) for creating, deploying, installing, tunneling, and viewing logs for Forge apps. |
| **Forge Developer Skills** | Curated AI agent workflows and instructions installed via `forge skills install` for supported agents (`claude`, `codex`, etc.). |
| **Forge MCP** | Remote MCP server providing AI coding agents with up-to-date Forge documentation, `manifest.yml` guidance, and module catalogs. |
| **Atlassian Design System (ADS) MCP** | MCP server (`@atlaskit/ads-mcp`) giving AI agents live access to ADS React components, design tokens, icons, and accessibility rules. |
| **Atlassian Rovo MCP** | Cloud-hosted OAuth 2.1 MCP server (`https://mcp.atlassian.com/v2/mcp`) connecting AI clients to live Jira/Confluence workspace data. **Disabled by default** under our $0 budget. |
| **Forge App Deployment & Installation** | `forge deploy` packages and uploads your app to Atlassian Cloud; `forge install` binds a deployed environment to a specific development site. |
| **Forge Development Sites** | Isolated Atlassian Cloud sites (`*.atlassian.net`) used for testing Forge apps safely. |
| **Local Tunneling & Logging** | `forge tunnel` routes live dev-site requests to your local code; `forge logs` streams runtime logs from deployed environments. |

## Development Workflow

```text
Local Code (manifest.yml + src/)
   │
   ├──► forge deploy      ──► Uploads & builds app in Atlassian Cloud (development env)
   │
   ├──► forge install     ──► Installs app onto your authorized dev site
   │
   ├──► forge tunnel      ──► Proxies dev-site requests to local code for fast iteration
   │
   └──► forge logs        ──► Inspects runtime logs from Atlassian Cloud
```

## Key Forge Capabilities (Reference Only)

- **Key-Value Store (KVS):** Built-in NoSQL key-value storage for persisting app data within Forge. Subject to monthly free allowances (reads/writes).
- **`asApp` Authentication:** Allows a Forge backend function to call Atlassian Cloud REST APIs using the app's own identity and `manifest.yml` scopes rather than the current user's session.
- **Web Triggers:** Expose an HTTPS endpoint on a Forge app so external services or webhooks can invoke a Forge function.
- **Asynchronous Queues:** Offload long-running or background tasks to a Forge queue so UI requests return quickly without timing out.

# Team Onboarding & Permissions

Follow this reproducible sequence to get your local environment ready for Codegeist 2026.

## Onboarding Sequence

1. **Clone the repository:**
   ```bash
   git clone <repository-url>
   cd codegeist
   ```
2. **Install local prerequisites:**
   Install Node.js LTS (`22.x` or `24.x`) and `npm` (see [FORGE-SETUP.md](FORGE-SETUP.md#1-prerequisites-nodejs-and-npm)).
3. **Install Forge CLI:**
   ```bash
   npm install -g @forge/cli@latest
   ```
4. **Create an individual Atlassian API scoped token:**
   Generate your own token at [Atlassian Account Security](https://id.atlassian.com/manage-profile/security/api-tokens). **Never share tokens or personal sessions.**
5. **Authenticate Forge CLI:**
   ```bash
   forge login
   forge whoami
   ```
6. **Configure your AI coding agent:**
   Follow [AI-AGENT-SETUP.md](AI-AGENT-SETUP.md) for Claude Code, Codex, or Google Antigravity.
7. **Configure Forge developer skills & documentation MCP (where supported):**
   For Claude Code / Codex:
   ```bash
   forge skills install --agent claude codex --scope project
   forge skills status
   ```
8. **Verify your setup:**
   Complete [SETUP-VERIFICATION.md](../testing/SETUP-VERIFICATION.md) and, once approved, run [SMOKE-TEST.md](../testing/SMOKE-TEST.md).

## Developer Space Access & Roles

Your team lead will invite you to the team's **Atlassian Developer Space** and grant access to the development site.

Per [Atlassian Developer Space documentation](https://developer.atlassian.com/platform/forge/developer-space/), each member holds one core role:

| Role | Capabilities |
| :--- | :--- |
| **Admin** | Full control: manage all apps, edit space settings (pre-Marketplace), manage members and roles, delete/archive empty spaces, transfer private apps. |
| **Developer** | Create new Forge apps in the space, assign apps to the space, view space settings, and manage apps they are assigned to (or all apps if granted the add-on permission). |
| **Viewer** | Read-only access to apps, members, and space settings. |

**Billing Admin (Separate Role):**
- Automatically assigned to the first Admin of a new Developer Space.
- Can view invoices, update payment methods, and review resource usage/costs.
- **Policy:** Do not enable billing or add payment methods.

## Platform-Specific Notes

- **macOS / Linux:** Use `nvm` to manage Node.js LTS versions cleanly.
- **Windows:** Use the official Node.js LTS installer from [nodejs.org](https://nodejs.org/). If `npm install -g @forge/cli@latest` hits permission errors, run your terminal as Administrator or configure a user-level npm prefix.

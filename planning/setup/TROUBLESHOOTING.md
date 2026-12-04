# Troubleshooting Guide

Common setup and runtime issues when working with Atlassian Forge and AI coding agents.

## Node.js & npm
- **Unsupported Node.js version:** Forge CLI requires Node.js `22.x` (22.23.4+) or `24.x` (24.22.1+). Switch versions with `nvm use --lts` (macOS/Linux) or reinstall LTS from [nodejs.org](https://nodejs.org/).
- **Global install permission error (`EACCES`):** On macOS/Linux, use `nvm` instead of `sudo npm install -g`. On Windows, run the terminal as Administrator or configure a user-level npm global directory.

## Forge CLI Installation & `forge login`
- **`forge: command not found`:** Ensure your global npm `bin` directory is in your `PATH`.
- **API scoped token rejected:** Verify you copied the full token from [Atlassian Account Security](https://id.atlassian.com/manage-profile/security/api-tokens) and used the exact email address associated with your Atlassian account.
- **Browser login vs. CLI:** Being logged into Jira/Confluence in a browser does **not** authenticate `forge`. Always run `forge login` and verify with `forge whoami`.

## Permissions, Developer Space & Dev Site
- **Cannot see team apps or space:** Ask a Developer Space **Admin** to invite you to the space and assign you the **Developer** role (and app-level contributor access if needed).
- **Site installation fails:** Confirm you have site administrator permissions on the target development site (`*.atlassian.net`).

## Forge Skills & MCP
- **`forge skills install` agent not supported:** `forge skills install` supports `claude`, `codex`, `cursor`, `gemini`, `copilot`, and `vscode`. It does not support `antigravity`; configure Antigravity's local MCP config manually (see [AI-AGENT-SETUP.md](AI-AGENT-SETUP.md)).
- **MCP connection failure:** Run `forge skills status` to check configuration. Ensure you are not behind a proxy blocking remote MCP endpoints.

## Deployment, Installation, Tunneling & Logs
- **Deploy fails:** Check `manifest.yml` syntax and ensure `forge whoami` succeeds.
- **`forge tunnel` fails:** Verify Docker/container runtime requirements if using native Node/custom runtimes, or check firewall/localhost port restrictions. See [Atlassian Forge Tunneling Docs](https://developer.atlassian.com/platform/forge/tunneling/).
- **`forge logs` shows nothing:** Ensure the app is installed on the dev site and you have triggered the function/UI module at least once. Specify environment if needed: `forge logs -e development`.

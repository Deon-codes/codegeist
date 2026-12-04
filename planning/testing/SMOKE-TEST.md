# Forge Smoke Test Procedure

Use this minimal procedure to verify that your Forge environment works end-to-end.

> **Rules:**
> - Create the temporary app **outside** this repository (e.g., `../codegeist-forge-smoke-test/`).
> - Do **not** use Forge LLMs, Rovo credits, Forge Containers, or any paid external APIs.
> - Obtain team approval before installing on a shared development site.

## 1. Create a Minimal App (Outside Repo)

```bash
cd ..
mkdir codegeist-forge-smoke-test
cd codegeist-forge-smoke-test
forge create
```
Select a minimal template (e.g., **UI Kit** -> **Jira** -> **jira-issue-panel** or **hello-world**).

## 2. Deploy the App

```bash
forge deploy
```
Expected result: Deployment completes without errors and outputs the `development` environment status.

## 3. Install on an Authorized Development Site

```bash
forge install
```
Select the product (e.g., Jira) and enter your authorized development site URL (`your-site.atlassian.net`).
Expected result: Installation succeeds. Open an issue/page on your dev site to confirm the hello-world module renders.

## 4. Test Local Tunneling

```bash
forge tunnel
```
Expected result: Tunnel starts and proxies requests from your dev site to your local machine. Press `Ctrl+C` to stop when verified.

## 5. Inspect Logs

```bash
forge logs
```
Expected result: Displays recent invocation logs from your `development` environment.

## 6. Clean Up

1. Uninstall the temporary app from your dev site:
   ```bash
   forge uninstall
   ```
2. Remove the temporary directory:
   ```bash
   cd ..
   rm -rf codegeist-forge-smoke-test
   ```

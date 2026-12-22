# ChronoSync — Personal Execution Assistant

## Run the standalone app

From `modules/personal-execution` with Node.js 22 or 24:

```sh
npm ci
npm run typecheck
npm test
npm run build
npm start
```

Open http://127.0.0.1:5175. Without OAuth configuration, the application explicitly labels the sample workspace as demo data and reports both integrations as disconnected. Demo meetings, commitments and Jira mappings persist in browser storage. `npm run dashboard` starts the Vite developer server at port 5174, with `/api` proxied to the standalone server at port 5175.

## Meeting Assistant

In Meeting Assistant, paste text or upload an exported text transcript, set its title/date/project and add the meeting source. Example notes:

```text
Summary: Reviewed the release checklist.
Decision: Approved the current scope.
Action: Review checklist | assignee: demo-employee | due: 2026-12-24 | priority: high
```

The zero-cost local extractor identifies explicit action/decision statements and preserves source excerpts. Missing information stays unspecified. Use the employee account ID shown in the input example. Review, edit and confirm the commitment before synchronizing. Add a second meeting revising the same project/task to demonstrate reconciliation and history. Loom exports can be pasted or uploaded. Connected Confluence pages can be imported and attached as context.

## Connected Atlassian mode

The checked-out branch has no Member 5 backend or configured AI service. The standalone Node server implements a local, single-process OAuth 2.0 (3LO) integration using authorized Atlassian APIs. When the team supplies its authorized OAuth client, run the server with `ATLASSIAN_CLIENT_ID`, `ATLASSIAN_CLIENT_SECRET` and the registered `ATLASSIAN_REDIRECT_URI` in the server environment. The local default callback is `http://127.0.0.1:5175/api/callback`. If more than one Jira site is authorized, set `ATLASSIAN_CLOUD_ID` to the authorized site. No credentials belong in Vite variables or frontend code. Server credentials and access tokens stay in memory; expired sessions require reconnection.

The OAuth application must have `read:jira-user`, `read:jira-work`, `write:jira-work`, `read:space:confluence` and `read:page:confluence` scopes. Connect from Settings. The server uses the authenticated account to retrieve assigned Jira issues and associated projects, and accessible Confluence spaces/pages. Live meeting and commitment records persist in the ignored local `.data/` directory, isolated by account and site. Do not commit that directory. The server is bound to loopback for local development. A deployed shared service needs Member 5's authenticated, encrypted storage and production-grade session management before serving real meeting data publicly.

Confirmed, conflict-free commitments can map to an explicit Jira issue or an exact project/summary match. Creation uses the project's available Task issue type; a durable creation-attempt marker prevents a blind retry after an uncertain write. Jira priorities and workflow transitions are resolved against the live configuration. Ambiguous matches or transitions require employee clarification. A live transaction has not been exercised without authorized credentials.

Official API references: [Atlassian OAuth 2.0](https://developer.atlassian.com/cloud/jira/platform/oauth-2-3lo-apps/), [Jira issue REST API](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issues/), [Jira enhanced search](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issue-search/), [Confluence pages](https://developer.atlassian.com/cloud/confluence/rest/v2/api-group-page/), [Confluence spaces](https://developer.atlassian.com/cloud/confluence/rest/v2/api-group-space/).

## Google Meet assistant

The Meeting Assistant supports authorized, real Google Meet conferences via the official Meet REST API. Use an existing team-approved Google Cloud OAuth web client with the Meet API enabled on the no-charge Standard Tier. Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REDIRECT_URI` in the server environment (the local default callback is `http://127.0.0.1:5175/api/google/callback`). Register that exact callback with the approved OAuth client. The consent scope is `openid profile https://www.googleapis.com/auth/meetings.space.readonly`. No Drive-wide permissions, billing, or paid AI API are required. Google Workspace transcription itself must already be available to the host on their existing edition.

1. Start the standalone server and open **Meeting Assistant → Google Meet assistant**.
2. Connect your Google account, enter a real Meet link, optionally select the Jira project, and confirm that you have permission to access the transcript.
3. Choose **Watch for transcript** and **Join Google Meet**. The employee joins through the normal Google Meet interface. The host or an authorized participant must turn on transcription. Use **Find past meetings** to import an available previous conference instance instead.
4. The running server polls only the selected meeting, waits for Google to publish the completed transcript and imports it automatically. During the authorized session, it can continue polling with the browser closed. Watches expire after eight hours and require reconnection after a server restart.
5. Imported meeting records, participant identities, timestamps and source excerpts are persisted in the authenticated employee's workspace. Explicit commitments and directed requests become pending tasks, with matching Google user IDs mapped to the current employee. Ambiguous ownership stays unresolved. Existing records are deduplicated and revised tasks reconciled. The dashboard refreshes imported tasks automatically. Jira synchronization still requires employee confirmation.

Autonomous bot attendance and media capture are blocked: Google deprecated the Meet Media API and announced its shutdown for January 15, 2027. The supported REST API accesses meeting metadata and Google-generated transcripts. Native transcripts require an eligible existing Workspace edition, so no paid subscription should be created for this feature. If the host cannot generate a transcript, use a permitted transcript export through the manual Meeting Assistant.

References: [Meet REST API](https://developers.google.com/workspace/meet/api/reference/rest/v2), [Meet API authentication](https://developers.google.com/workspace/meet/api/guides/authenticate-authorize), [Meet API pricing](https://developers.google.com/workspace/meet/api/guides/limits#pricing), [Google Meet transcripts and eligible editions](https://support.google.com/meet/answer/12849897), [Meet Media API deprecation](https://developers.google.com/workspace/meet/release-notes).

## Shared integration

`src/index.js` and `src/index.d.ts` expose the public commitment contract. The React `App` accepts a typed `WorkspaceAdapter` (`src/data.ts`) so Member 5 can supply shared storage, API clients, permissions and an authorized `analyze` provider. A configured analyzer must return evidence-supported decisions and commitments; otherwise the local fallback runs without an AI API. The Vite build uses relative asset paths and hash-based navigation suitable for Forge Custom UI. Host `dist/` in the shared app resource or mount `App` inside the existing layout after the shared application is available.

Reminders are computed in-app with a persisted read/unread state. Background delivery needs an approved shared trigger/automation. Rovo remains disabled under the team's $0 policy. [Forge pricing](https://developer.atlassian.com/platform/forge/forge-platform-pricing/).

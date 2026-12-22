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

The zero-cost extractor recognizes direct requests, named promises, first-person commitments, agreed work and explicit deadline revisions in natural conversation. It preserves transcript evidence and timestamps, resolves names only against authenticated project members/meeting participants, and routes unresolved owners or dates to clarification. Suggestions and rejected proposals are not tasks. Transcript processing starts automatically after local recording/transcription; pasted and imported transcripts can still be processed manually. Confirm assignments before Jira synchronization.

## Connected Atlassian mode

The checked-out branch has no Member 5 backend or configured AI service. The standalone Node server implements a local, single-process OAuth 2.0 (3LO) integration using authorized Atlassian APIs. When the team supplies its authorized OAuth client, run the server with `ATLASSIAN_CLIENT_ID`, `ATLASSIAN_CLIENT_SECRET` and the registered `ATLASSIAN_REDIRECT_URI` in the server environment. The local default callback is `http://127.0.0.1:5175/api/callback`. If more than one Jira site is authorized, set `ATLASSIAN_CLOUD_ID` to the authorized site. No credentials belong in Vite variables or frontend code. Server credentials and access tokens stay in memory; expired sessions require reconnection.

The OAuth application must have `read:jira-user`, `read:jira-work`, `write:jira-work`, `read:space:confluence` and `read:page:confluence` scopes. Connect from Settings. The server uses the authenticated account to retrieve assigned Jira issues, assignable project members and accessible Confluence spaces/pages. Meeting transcripts remain in the originating account's local workspace; task records are shared by authorized Jira site and returned only to the assignee and originator. Other open dashboards refresh shared changes every three seconds. These records persist in the ignored local `.data/` directory; do not commit it. The server is bound to loopback for local development. A deployed shared service still needs approved shared encrypted storage and production-grade session management before serving real meeting data publicly.

Confirmed, conflict-free commitments can map to an explicit Jira issue or an exact project/summary match. Creation uses the project's available Task issue type; a durable creation-attempt marker prevents a blind retry after an uncertain write. Jira priorities and workflow transitions are resolved against the live configuration. Ambiguous matches or transitions require employee clarification. A live transaction has not been exercised without authorized credentials.

Official API references: [Atlassian OAuth 2.0](https://developer.atlassian.com/cloud/jira/platform/oauth-2-3lo-apps/), [Jira issue REST API](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issues/), [Jira enhanced search](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issue-search/), [Confluence pages](https://developer.atlassian.com/cloud/confluence/rest/v2/api-group-page/), [Confluence spaces](https://developer.atlassian.com/cloud/confluence/rest/v2/api-group-space/).

## Local browser recording and transcription

The Meeting Assistant can capture a Google Meet browser tab and your microphone without Google Workspace transcription or a paid AI service. From the module directory, build or install the free local [whisper.cpp](https://github.com/ggml-org/whisper.cpp) `whisper-cli` and [FFmpeg](https://ffmpeg.org/), then configure the executable paths and download the default multilingual base model (about 142 MiB):

```powershell
. .\setup-local-transcription.ps1 -WhisperPath 'C:\tools\whisper.cpp\whisper-cli.exe' -FFmpegPath 'C:\tools\ffmpeg\bin\ffmpeg.exe'
npm start
```

Run the setup script and `npm start` in the same PowerShell session. It verifies the local executables, downloads the model from the whisper.cpp model repository if needed, and checks its published SHA-1. Override `-ModelPath` or set `WHISPER_CPP_PATH`, `FFMPEG_PATH`, and `WHISPER_MODEL_PATH` in the server environment to use other local paths. The script does not install binaries or services.

In Meeting Assistant, confirm participant consent, start recording, and choose the Google Meet tab with **Share tab audio** enabled. Allow microphone access, then stop to upload audio only to the loopback Node server. Audio is converted and transcribed locally; there are no external audio uploads. Temporary audio and conversion files are removed after processing, and transcript job results expire after one hour. The tab's video is not recorded or stored. Transcription completion automatically runs evidence extraction and reconciliation, persists tasks and refreshes the dashboard; unknown speaker identities and low-confidence evidence require clarification. Review and confirm assigned tasks before Jira synchronization. Browser/system audio sharing varies by browser; when the selected tab provides no audio, the UI reports that and stops the capture.

## Google Meet assistant

Google OAuth and Google-generated transcripts are optional. Browser recording and local transcription above work without Google Workspace transcription access. The steps below describe conference tracking and native transcript import only; join meetings through the normal Google Meet interface, and never rely on native transcription when it is unavailable.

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

## Contextual recording analysis

Recorded transcripts and timestamped segments go through the authenticated `POST /api/workspace/meetings/process` endpoint. The server resolves ownership using the authorized workspace roster, persists pending commitments and updates the employee dashboard through the shared workspace revision. A task whose spoken assignee is unresolved is visible to the meeting owner and the authenticated employee whose unique profile name exactly matches the spoken name; that employee can review and confirm it to claim it. Duplicate profile names remain unresolved, and other employees cannot claim the task. For a recording already processed with zero commitments, select it in Meeting History and click **Reprocess**. Enter your spoken meeting name in the optional identity field if it differs from your authenticated profile. Unverified attendees remain unresolved. Google-only local accounts share a directory of authenticated participants on this local server; Jira users are scoped to their authenticated site's assignable project members.

The contextual rules run without any model or paid API. To opt into an already-installed local Ollama model, start the local Ollama server and set `CHRONOSYNC_OLLAMA_MODEL` to the local model name before starting ChronoSync. The server accepts structured JSON with evidence and rejects unavailable/invalid output in favor of the deterministic fallback. Cloud models are disabled. [Ollama structured outputs](https://docs.ollama.com/capabilities/structured-outputs).

### Groq Free meeting intelligence

Set the following in the repository root `.env` (server-side only):

```dotenv
GROQ_API_KEY=your_free_plan_key
GROQ_FREE_TIER_CONFIRMED=true
GROQ_MODEL=openai/gpt-oss-120b
```

Set the Free-plan confirmation flag only after checking your Groq account is on the Free plan. Restart the local server. In Meetings, explicitly authorize external analysis for the meeting before processing or recording. The checkbox includes the transcript, participants, verified names, attached project context and relevant prior commitments. Without consent or when Groq fails, local analysis runs and the meeting identifies the provider used. Google automatic imports and recovery of old recordings use local analysis.

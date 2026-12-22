# ChronoSync: testing instructions for judges

ChronoSync is one Atlassian Forge app that follows a client commitment from the meeting where it was made, through Jira, to delivery. It runs on Jira Cloud and uses Forge storage. There are no external services, no paid APIs and no credentials to enter.

- **App ID:** `aa71504e-ce46-45b2-89e5-a23ec6ef42de`
- **Installation link:** `<paste the link from Developer Console > Distribution>`

## 1. Install
1. Open the installation link and choose a Jira Cloud site where you are a **site admin**.
2. Approve the permissions. ChronoSync reads Jira work and users, writes Jira issues only when you click Sync, reads Confluence pages (optional), and stores its own data in Forge storage.
3. Optional, for Confluence evidence in Drift Intelligence: install the app on Confluence for the same site too.

## 2. Create test data (about 2 minutes)
You need one Jira project that has tasks. A new software or business project is fine.
1. Jira **Settings (gear) > Apps > ChronoSync Setup** (left sidebar, near the bottom).
2. Open the **Setup** tab and choose your project at the top.
3. Click **Create test data**, then confirm. This adds four linked tasks (one done, one in progress, a blocking chain), each with an estimate and due date, and an approved client deadline two weeks out. It writes to Jira, and the issues can be deleted afterwards.
4. Click **Estimate open tasks**. The forecast needs an estimate on every open task. This gives each open task without one a 1 day estimate.

## 3. Look at the workspace
Open **Apps > ChronoSync**. You are shown the **Leadership** workspace because you are an admin.
- **Command Centre**: totals across your projects.
- **Project Intelligence**: milestones, the approved deadline (you can approve a new one), commitments from meetings.
- **Deadline Intelligence**: choose your project. Shows the committed and predicted delivery dates, the critical path through the blocking chain, risks and root causes, and the recovery simulator.
- **Daily Contributions**: set **Data source** to **Live Jira**. Shows what was completed, what is blocked and a daily brief, built from Jira.
- **Drift Intelligence**: compares client requirements with what was delivered (see step 5).
- **My work** (top of the left menu): your own commitments.

## 4. Meeting to Jira
1. Open **My work** and add a meeting. Paste a transcript, for example:
   `Summary: Planning.` and
   `Action: Finish the audit log | assignee: <your name> | due: <a date> | priority: high`
2. ChronoSync finds the commitment. Review it and **confirm** it. Nothing is written to Jira before you do.
3. **Sync** it. A Jira issue is created, and syncing again does not create a duplicate.

## 5. Drift (client requirements versus delivery)
1. Go to **Settings > Apps > ChronoSync Setup > Drift**.
2. Paste requirements as numbered headings with bullets, for example:
   `2.1 Secure sign-in` / `- Users can log in with email and password`
3. Click **Propose requirements**, review them, then **Approve as baseline**. A person must approve; the engine never approves for itself.
4. Open **Drift Intelligence**. Each requirement shows a verdict (Met, Partial, Missing and so on), the reason, and links to the Jira issues, Confluence pages and meetings used as evidence.

## What is not included
Google Meet and Google Calendar import, push notifications and invitations are not available in the Jira app. Changes made inside ChronoSync (progress reports, reassignments) are stored in ChronoSync and are not written back to Jira issues. Bitbucket and test-result evidence for drift is not connected.

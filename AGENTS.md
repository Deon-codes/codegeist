# Canonical AI Coding Agent Instructions

These rules apply to **all** AI coding agents working in this repository (Claude Code, Codex, Google Antigravity, or any other assistant).

## Mandatory Rules

1. Read `README.md` and `planning/00-START-HERE.md` before beginning work.
2. Read relevant setup and technical documentation before making changes.
3. Verify commands and technical capabilities against current official documentation.
4. Never invent API capabilities, CLI commands, configuration steps or test results.
5. Distinguish verified facts from assumptions and proposed changes.
6. Update documentation when setup procedures or development conventions change.
7. Do not implement product features until the team explicitly approves the project scope.
8. Do not install unnecessary packages, tools or services.
9. Never commit API tokens, credentials, secrets or personal configuration.
10. Never provision, deploy, install or modify shared Atlassian environments without explicit approval.
11. Do not enable billing or introduce paid services.
12. Follow the team's strict zero-cost policy in every technical recommendation.
13. If any setup step could create a financial obligation, stop and explain the situation before proceeding.

## Zero-Cost Policy ($0 Budget)

- **No Forge LLMs:** Zero free monthly allowance; billed from the first token.
- **No Forge Containers:** Zero free monthly allowance; reservation-based billing.
- **No Paid External AI APIs:** Never integrate OpenAI, Anthropic, Gemini, or other usage-billed APIs. The approved Groq exception below is the only exception.
- **Approved Groq exception (Member 1 only):** Groq is allowed only in `modules/personal-execution/`. It is opt-in and off by default. It must use the free tier only (`GROQ_FREE_TIER_CONFIRMED=true` and `GROQ_API_KEY`). If consent or the key is missing, or the call fails, local analysis must run as the fallback. No other module may use Groq.
- **No Rovo MCP / Rovo Credits by Default:** Do not enable or use Rovo MCP or credit-consuming Rovo features without explicit verification and team approval.
- **No Billing:** Never enter payment details, enable billing, or subscribe to paid services.

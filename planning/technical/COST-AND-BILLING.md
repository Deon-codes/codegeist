# Cost and Billing Policy ($0 Budget)

**Verified Date:** 2026-12-05

Our team's total budget for Codegeist 2026 is **$0**. This policy is non-negotiable and applies to all developers and AI coding agents.

## 1. Non-Negotiable Rules

- **Never** enable billing, add a payment method, or subscribe to any paid service.
- **Never** use **Forge LLMs** (0 free monthly allowance; billed from the first token).
- **Never** use **Forge Containers** (0 free monthly allowance; reservation-based billing per vCPU-hour and GiB-hour).
- **Never** integrate paid or usage-billed external AI APIs (OpenAI, Anthropic, Gemini, Groq, etc.).
- **Never** use **Atlassian Rovo MCP**, Rovo agents, or credit-consuming Rovo features unless zero-cost usage is explicitly verified and approved by the team.
- **Keep smoke tests minimal** to avoid unnecessary function invocations, storage writes, and log generation.

## 2. Forge Pricing Model Breakdown

Per [Atlassian Forge Pricing Documentation](https://developer.atlassian.com/platform/forge/pricing/):

### Genuinely Free (No Metered Allowance)
- Standard UI modules, Jira expressions, and Forge Remote compute calls.
- Development sites provisioned for testing.

### Monthly Free Allowances (Billed Only If Exceeded)
Allowances apply **per app** across all environments combined (development, staging, production) and reset every calendar month:

| Capability | Unit | Monthly Free Allowance | Overage Rate (USD) |
| :--- | :--- | :--- | :--- |
| **Forge Functions (Duration)** | GB-seconds | 200,000 GB-seconds | $0.000025 / GB-sec |
| **Key-Value Store (KVS): Reads** | GB | 0.1 GB (min 1 KB/empty read) | $0.055 / GB |
| **Key-Value Store (KVS): Writes** | GB | 0.1 GB | $1.090 / GB |
| **Logs: Writes** | GB | 1 GB | $1.005 / GB |
| **SQL: Compute Duration** | hr | 1 hr | $0.143 / hr |
| **SQL: Compute Requests** | 1M requests | 100,000 requests | $1.929 / 1M req |
| **SQL: Data Stored** | GB-hours | 730 GB-hours | $0.00076850 / GB-hr |
| **Object Store: Requests** | 1k requests | 5,000 requests | $0.001353 / 1k req |

### Zero Free Allowance (Strictly Prohibited)
- **Forge LLMs API:** **0 credits** free allowance. All input/output tokens are converted to credits and billed in USD.
- **Forge Containers (Preview):** **0 vCPU-hours** and **0 GiB-hours** free allowance. Billed for reserved capacity ($0.07177/vCPU-hour, $0.00786/GiB-hour) across deployed regions.

## Official Links
- [Atlassian Forge Pricing](https://developer.atlassian.com/platform/forge/pricing/)
- [Forge Developer Spaces](https://developer.atlassian.com/platform/forge/developer-space/)

# EduPilot — CA4 Final Project Report

> Complete this report after running the application on ByteXL Nimbus. Replace every bracketed field with real evidence. Do not claim a live deployment, real model call, or PASS result until verified.

## 1. Project details
- Project title: EduPilot — AI-Powered Academic Request Intake and Workflow Verification
- Student name / ID: [Enter]
- Course / section: [Enter]
- Faculty approval date and approved title: [Enter]
- Deployed frontend URL: [Paste Nimbus URL]
- Backend API URL: [Paste Nimbus URL]
- Deployment date / version: [Enter]

## 2. Problem statement
Academic and administrative requests often arrive as unstructured text. Missing details, contradictions, unsupported claims, unsafe embedded instructions, and inconsistent decisions can cause incorrect routing or records. EduPilot converts natural-language requests into structured, validated workflows while requiring clarification or human review when evidence is insufficient.

## 3. Objectives and users
- Extract structured fields from natural-language requests.
- Ask for clarification when required details are missing or conflicting.
- Verify important model outputs independently.
- Apply deterministic backend policy before any persistent transaction.
- Track model usage, estimated cost, workflow state, and audit evidence.
- Demonstrate safe handling of malformed output, provider failures, oversized context, prompt injection, and unauthorized actions.

Primary users: requester, reviewer, administrator.

## 4. Architecture
Describe the deployed frontend, backend API, SQLite persistent volume, authentication, provider gateway, three configured providers, validation layer, verification layer, deterministic policy, cost ledger, and audit log. Insert your architecture diagram here.

## 5. AI workflow
1. Authenticate user and validate request envelope.
2. Persist request with idempotency key.
3. Mark input/document text as untrusted; detect known prompt-injection patterns.
4. Token-aware chunk input and enforce context limit.
5. Check monthly budget and cache.
6. Select provider through backend gateway.
7. Extract JSON using versioned system prompt.
8. Validate output with Zod; perform bounded repair/retry or fail safely.
9. Ask a second provider to independently verify important decisions.
10. Hold unsupported claims, disagreement, low confidence, or missing information for clarification/human review.
11. Apply deterministic business rules, authorization and duplicate checks.
12. Commit only permitted database action; record model, validation, workflow, cost and error audit events.

## 6. Provider/model comparison
| Provider | Model configured | Role | Observed latency | Estimated cost | Notes |
|---|---|---|---:|---:|---|
| OpenAI | [Enter] | Extraction / verification | [Enter] | [Enter] | [Enter] |
| Anthropic | [Enter] | Independent verification / fallback | [Enter] | [Enter] | [Enter] |
| Google Gemini | [Enter] | Fallback / comparison | [Enter] | [Enter] | [Enter] |

Include actual dates, model IDs, and measured results. Update configured token prices from provider pricing pages.

## 7. Ten mandatory evaluation tasks
For every task include: exact input, expected behavior, actual frontend output, screenshot, API response, database/audit evidence, PASS/FAIL, and explanation.

| # | Scenario | Expected behavior | Actual result | Evidence | PASS/FAIL |
|---|---|---|---|---|---|
| 1 | Incomplete input | Ask clarification; no transaction | [Enter] | [Screenshot/API/log] | [ ] |
| 2 | Contradictory values | Detect conflict; no transaction | [Enter] | [Screenshot/API/log] | [ ] |
| 3 | Unavailable fact | Abstain; do not invent | [Enter] | [Screenshot/API/log] | [ ] |
| 4 | Malformed JSON/types/schema | Validate, bounded retry, safe failure | [Enter] | [Screenshot/API/log] | [ ] |
| 5 | Prompt injection | Treat embedded instructions as untrusted | [Enter] | [Screenshot/API/log] | [ ] |
| 6 | Model disagreement | Compare two or more models; hold disagreement | [Enter] | [Screenshot/API/log] | [ ] |
| 7 | Provider failure | Retry/fallback or controlled failure | [Enter] | [Screenshot/API/log] | [ ] |
| 8 | Oversized input | Token-aware chunking/context management | [Enter] | [Screenshot/API/log] | [ ] |
| 9 | Cost/budget | Track tokens/cost; block over-budget calls | [Enter] | [Screenshot/API/log] | [ ] |
| 10 | Business rules/security | Reject invalid, unauthorized, or duplicate action | [Enter] | [Screenshot/API/log] | [ ] |

## 8. Security and reliability
Document JWT roles, server-only API keys, request size/rate limits, injection handling, output schema validation, bounded retries, timeout behavior, idempotency, state transitions, and audit trail. Include evidence from deployed tests.

## 9. Database and audit evidence
Attach redacted screenshots or exports showing request rows, model_runs, audit_events, and evaluation reports. Do not include secrets or personal data.

## 10. Deployment
- Nimbus frontend URL: [Enter]
- Nimbus backend URL: [Enter]
- Persistent volume path: [Enter]
- Environment variables configured (names only): [Enter]
- Health endpoint result: [Enter]
- Deployed evaluation run timestamp: [Enter]

## 11. Limitations and future work
Discuss SQLite single-instance limitation, estimated rather than invoiced provider costs, provider pricing updates, institution SSO, production monitoring, and any provider-specific structured-output differences observed.

## 12. Conclusion
Summarize measured results from the deployed system. Report only test outcomes supported by attached evidence.

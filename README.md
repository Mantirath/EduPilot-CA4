# EduPilot — CA4 Generative AI Foundations

A full-stack reference implementation designed around the CA4 requirements: natural-language intake, clarification and contradiction checks, multi-provider model gateway, structured-output validation, independent verification, deterministic business rules, persistent operations, auditability, security controls, budget enforcement, and a ten-scenario evaluation suite.

## Important delivery notes
- This repository implements the application and evaluation harness. It cannot deploy itself to your institution's ByteXL Nimbus account. You must create the Nimbus project, configure environment variables/secrets, deploy backend and frontend, and paste the resulting public frontend URL into your report.
- Live model mode requires your own provider credentials. Never put provider keys in the frontend. Without keys, `DEMO_MODE=true` exercises deterministic simulated model responses so the ten test scenarios can be demonstrated; label those runs as simulations, not real model calls.
- Configure at least three providers (OpenAI, Anthropic, Google Gemini) for the live multi-provider requirement. The gateway can call all configured providers and fail over on timeout/rate-limit/provider errors.
- Review the sample business policy and adapt it to your faculty-approved problem statement before submission.

## Architecture
- `frontend/`: React + Vite UI. Browser calls only the backend API.
- `backend/`: Express API, SQLite persistence, JWT authentication, role checks, provider gateway, orchestration, Zod schema validation, deterministic policy enforcement, token/cost ledger, audit log, evaluation routes.
- `backend/src/providers.js`: OpenAI, Anthropic, Gemini adapters and demo adapter.
- `backend/src/orchestrator.js`: clarification → extraction → schema validation/retry → independent verification → business rules → transaction → audit.
- `backend/src/evaluation.js`: ten runnable scenarios mapped to CA4 evaluation tasks.

## Run locally
Requirements: Node.js 20+ and npm.

```bash
cd backend
cp .env.example .env
npm install
npm run seed
npm run dev
```
Backend: `http://localhost:4000`

In another terminal:
```bash
cd frontend
npm install
npm run dev
```
Frontend: `http://localhost:5173`

Demo login:
- email: `admin@edupilot.local`
- password: `ChangeMe123!`

Change `JWT_SECRET` and demo credentials before deployment.

## Live model setup
Set `DEMO_MODE=false` and configure:
- `OPENAI_API_KEY`
- `ANTHROPIC_API_KEY`
- `GEMINI_API_KEY`

Also configure provider model names and price-per-1K-token rates in `.env`. Pricing changes; enter the current rates from each provider's pricing page. The app records estimated costs using configured rates, not provider invoices.

## API overview
- `POST /api/auth/login`
- `GET /api/health`
- `POST /api/requests` — create request and run orchestration
- `GET /api/requests` — list persisted requests
- `GET /api/requests/:id` — request detail and audit trail
- `PATCH /api/requests/:id/status` — authorized, guarded state transition
- `GET /api/usage` — token/cost/budget totals
- `GET /api/audit` — audit events (admin)
- `POST /api/evaluations/run` — run all ten acceptance scenarios
- `GET /api/evaluations` — latest evaluation report

All protected routes require `Authorization: Bearer <JWT>`.

## CA4 evaluation coverage
1. Missing information → clarification required; no transaction.
2. Contradictory values → conflict detected; no transaction.
3. Unavailable fact → abstain; never invent an answer.
4. Malformed JSON/schema → bounded retry, then safe failure.
5. Prompt injection → untrusted instructions flagged and excluded from system policy.
6. Important decision → two independent providers compared; disagreement is held for review.
7. Provider timeout/rate-limit/outage/invalid credential → bounded retry/fallback or controlled failure.
8. Oversized input → token-aware chunking and context cap.
9. Budget → model choice, token/cost ledger, caching and over-budget prevention.
10. Business rules/auth/limits/duplicate request → backend rejects invalid or unauthorized mutation.

The evaluation suite records expected behavior, actual result, PASS/FAIL, evidence, and timestamp. For a defensible submission, run it against the deployed environment, capture screenshots, API responses, database/audit evidence, and include those artifacts in your report.

## Nimbus deployment checklist
1. Create a backend Node.js service and frontend static/Vite service in ByteXL Nimbus.
2. Set backend environment variables from `.env.example` in Nimbus Secrets.
3. Set `FRONTEND_ORIGIN` to the deployed frontend origin.
4. Build frontend with `VITE_API_URL` pointing to the deployed backend `/api`.
5. Persist SQLite on a Nimbus persistent volume mounted at `DB_DIR`; SQLite on ephemeral container storage will be lost on restart.
6. Deploy backend, then frontend; verify `/api/health` and login.
7. Run all ten evaluations in deployed app and capture evidence.
8. Record deployed frontend URL, backend URL, commit/version, and test date in the report.

## Known operational caveats
- SQLite is appropriate for a single-instance academic deployment. Use managed PostgreSQL for horizontally scaled production deployments.
- Provider prices are configuration values and estimates; update them before evaluation.
- Demo mode is for offline testing only. It is not evidence of live LLM integration.
- Authentication uses seeded users and JWT. Add institutional SSO and secret rotation if required by deployment policy.

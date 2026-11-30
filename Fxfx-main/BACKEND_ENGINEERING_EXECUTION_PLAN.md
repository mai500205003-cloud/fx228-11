
# TextFX — Backend Engineering Execution Plan
**Document type:** Internal engineering handoff / agent execution contract  
**Repository:** `mai50020500-arch/fx-19-11`  
**Project directory:** `Fxfx-main/`  
**Current working branch observed in Codespaces:** `main`  
**Plan status:** Bounded 14-task closure completed; backend development checks pass, but external/production release readiness is not established.
**Prepared:** 2026-11-19

---

## 1. Executive mandate

Stabilize and verify the existing TextFX backend, then verify its integration contracts with the rest of the system. The immediate operating target is a web-accessible backend running through GitHub Codespaces Ports.

This is a **scope reduction for the current phase**, not a deletion or cancellation of future product targets.

### In scope now
- Backend source review, repair, dependency restoration, build, tests, and runtime verification.
- HTTP API availability through a Codespaces forwarded port.
- Backend-to-provider gateway contract and deterministic provider-fixture verification.
- Backend integration contracts used by the app/frontend, including authentication, sessions, browser research, agent routes, metrics, and persistence.
- Documentation of every finding, change, command, result, and limitation.

### Explicitly deferred, but preserved
- Electron runtime, packaging, installer, and desktop distribution.
- Android/iOS/Capacitor runtime and packaging.
- Frontend redesign or broad frontend implementation.
- Production deployment, multi-instance scaling, SaaS billing, and production tenant isolation.

Do not delete, strip, or break the deferred components. Do not spend the current phase building or launching them unless the owner explicitly changes scope.

---

## 2. Operating principles and non-negotiable controls

1. **Backend first.** Keep the current work focused on the backend and its web-accessible API.
2. **One source of truth.** This plan plus the latest audit reports govern future agents. New evidence may update status, but agents must not silently rewrite scope.
3. **Inspect before changing.** Trace the actual source, tests, package manifests, and runtime configuration before proposing a patch.
4. **Minimal, reversible changes.** Prefer small targeted changes over rewrites, framework migrations, or new infrastructure.
5. **No fabricated verification.** Distinguish source presence, static inspection, automated test execution, runtime smoke test, live provider result, and accepted behavior.
6. **No paid provider calls without fresh explicit approval.** Deterministic fixtures and mocked adapters are the default for pipeline testing.
7. **No secret disclosure.** Never print, copy into reports, commit, or expose API keys, tokens, cookies, or `.env` values. Presence checks must report booleans only.
8. **No unapproved repository operations.** Do not stage, commit, push, merge, deploy, package, or overwrite user artifacts unless specifically authorized.
9. **Preserve future targets.** Electron and mobile remain architectural/product targets for later phases; they are simply not current runtime targets.
10. **One operational step at a time with the owner.** Agents may perform read-only inspection and report results; ask before consequential execution or changes.

---

## 3. Confirmed project facts

The following facts were observed from the current Codespaces output and source excerpts supplied during this session:

### Repository and environment
- Codespaces path: `/workspaces/fx-19-11/Fxfx-main`
- Git top-level path: `/workspaces/fx-19-11`
- Current branch: `main`
- Latest local HEAD matched `origin/main` at the time of the check: `d7bd063543f1163250030756b408327f4b226ea8` (`docs: add REPORT-INCREMENT27.md`, 2026-11-19).
- Runtime versions: Node.js `v24.22.2`, npm `11.19.1`, pnpm `12.16.1`.
- Project contains `backend/`, `app/`, `electron/`, `electron-src/`, `frontend-trials/`, root `package.json`, `package-lock.json`, `pnpm-lock.yaml`, and `pnpm-workspace.yaml`.
- Backend and app each also have their own package manifests and pnpm lockfiles.
- Do not infer the package-manager authority from the mere presence of lockfiles. Resolve it from repository history, workspace configuration, CI, and prior verified install procedure before installing anything.

### Backend entry and transport
- Backend package: `backend/package.json`; package name `textfx-backend`.
- Development command: `ts-node-dev --respawn --transpile-only src/index.ts`.
- Build command: `tsc -p tsconfig.json`.
- Start command: `node dist/index.js`.
- Backend is an Express application.
- `backend/src/index.ts` creates an HTTP server with `http.createServer(app)` unless certificate/key arguments are supplied, in which case it creates HTTPS.
- Default backend port is `3001`, overridable through `PORT` or `--port=`.
- The current server bind is `127.0.0.1`.
- The inspected backend package does not declare `ws`, `socket.io`, `express-ws`, or `uWebSockets.js`; no WebSocket server was found in the inspected entry point.
- A WebSocket protocol is **not a prerequisite** for making the existing HTTP API reachable through a Codespaces forwarded port. Do not add WebSocket infrastructure unless a concrete product requirement and event contract are identified.
- For Codespaces port forwarding, the server will likely need to bind to `0.0.0.0` rather than loopback. Confirm the intended security boundary and test locally before applying a change. Do not blindly expose a service or weaken authentication.

### Current scripts and scope implications
- Root `dev` starts both backend and app using `concurrently`; avoid it in the backend-only phase.
- Root scripts include Windows PowerShell packaging commands for backend executable, app, Electron, and installer. They are not the current execution path.
- Backend-only development can be invoked from `backend/` using `npm run dev`, subject to dependencies being installed and the bind configuration being corrected/confirmed.
- App is a Vite/React application and is deferred for now except where its API contract must be inspected to preserve integration compatibility.

---

## 4. Historical work and audit handoff

### Completed historical work (as recorded, not automatically re-certified)
- Reports state that Parts 1–6 of the system audit were completed. The current handoff explicitly instructs the next reviewer to resume at Part 7 and not repeat Parts 1–6 without a specific dependency.
- The project has a broad backend test inventory covering authentication/security, API sessions, LLM gateway budgets, provider routing, pipeline behavior, agent orchestration and persistence, CreativeIR contracts, discovery lenses, creative memory, browser research, SaaS routes, governance, and related quality/evaluation tooling.
- Historical reports record backend/app production dependency audits with zero advisories at the time of those reports.
- Historical reports record frontend typecheck/build and Electron TypeScript compilation. These do not establish current frontend runtime, Electron runtime, installer, or packaging readiness.
- Increment 27 has a historical report claiming its increment acceptance criteria were fulfilled. Treat that as a historical milestone, not proof that the current checkout is executable or release-ready.

### Current verification blocker
- `PART6_SYSTEM_INTEGRITY_AUDIT.md` records 27 backend test files and 206 test declarations included by the configured backend test command.
- The latest Part 6 execution attempt stopped before tests because `tsc` was unavailable (`sh: 1: tsc: not found`).
- Therefore, **the current checkout's full backend test execution is unverified**. A test inventory is not a test pass.
- `AUDIT_HANDOFF_CURRENT.md` reports a historical 206-pass result on its October 28 snapshot. `FX_FINAL_REPORT.md` itself contains other historical test totals (including 185 in its consolidated run and references to earlier 175/167 totals). These counts refer to different snapshots/runs and must not be merged into one current result. Reconcile from raw logs and exact commits if historical count precision becomes necessary.
- The earlier live provider pipeline did not complete. A controlled attempt reached Insight calls but failed because the response was truncated at the 512-token output cap; Concept and Script did not complete. The report's `$0.10684` is an estimated gateway amount, not confirmed provider billing.
- Do not repeat a paid provider attempt without fresh explicit authorization.

### Other known risks from Part 6
- Five thinking engines are only partially covered by direct tests of each engine's provider prompt/schema and failure behavior.
- Browser research has policy and evidence tests, but live Chromium availability/execution remains environment-dependent and must be verified separately.
- SaaS readiness is demo-level: process-local in-memory state, no production billing, no production authentication/tenant isolation, and caller-supplied tenant identifiers are not a security boundary.
- Usage tracking has partial coverage; attribution, accounting, retention, and quota enforcement need further evidence.
- Some consequential action execution is intentionally absent; do not imply that planned or represented actions are actually executed.
- Gateway budget/concurrency state is process-local; multi-instance deployment would require a shared transactional store. Multi-instance deployment is not part of the current Codespaces phase.

### Report precedence
Use this order when evidence conflicts:
1. Current source and reproducible current command output.
2. `AUDIT_HANDOFF_CURRENT.md` for the current audit continuation instructions and evidence boundaries.
3. `PART6_SYSTEM_INTEGRITY_AUDIT.md` for Part 6 source/test inventory and verification limits.
4. `FX_FINAL_REPORT.md` for the October 28 historical verification and release blockers.
5. `REPORT-INCREMENT27.md` and earlier increment reports for historical context only.
6. `MASTER_ENGINEERING_ROADMAP.md` for broad product/engineering intent, after checking that it refers to this repository and current scope.

The handoff notes a repository-boundary issue: the outer Git root is `/workspaces/fx-19-11` while `Fxfx-main/` is the extracted project directory. Preserve user files and do not stage/commit/push unless separately authorized. Resolve local/remote tracking and ignore behavior before any Git mutation.

---

## 5. Execution roadmap

Each phase has an entry condition, work items, and an acceptance gate. Do not skip a gate because a later phase appears more interesting.

### Phase 0 — Establish the exact baseline (read-only)
**Purpose:** Make sure every agent is examining the same repository, branch, and files.

Tasks:
- Confirm `pwd`, `git rev-parse --show-toplevel`, branch, `git status --short --branch`, and HEAD SHA.
- Confirm the remote URL and that it is `mai50020500-arch/fx-19-11`; do not substitute the older `mai500205002-ctrl/FX2` repository.
- Record whether `Fxfx-main/` is tracked, ignored, or untracked relative to the outer Git root.
- Read the current handoff, Part 6 audit, latest increment report, root/backend/app package manifests, workspace config, and relevant source.
- Inventory existing local dependency directories without printing environment secrets.

Acceptance gate:
- Repository identity, branch, commit, working-tree state, project root, and report versions are recorded.
- No files changed and no installs/tests/provider calls performed.

### Phase 1 — Dependency and toolchain recovery (backend only)
**Purpose:** Restore a reproducible backend toolchain without disturbing app/Electron/mobile dependencies.

Tasks:
- Determine the canonical package manager and lockfile for the backend from package manager metadata, workspace config, repository history, and CI/previous install evidence.
- Explain the coexistence of npm and pnpm lockfiles; do not delete either as cleanup.
- Check whether `backend/node_modules` exists and whether its installed dependency tree is complete.
- Resolve the missing `tsc` prerequisite in a controlled backend-only install.
- Check Node 24 compatibility for the actual backend dependency set; do not downgrade or upgrade Node without evidence.
- Do not run root `bootstrap`, root `dev`, `dist`, `build:electron`, or mobile scripts.

Acceptance gate:
- The selected package manager and exact install command are documented.
- Backend TypeScript compiler and required runtime/dev dependencies resolve.
- No app, Electron, or mobile build/install has been triggered.
- No secrets are printed.

### Phase 2 — Backend static and architectural audit
**Purpose:** Verify the backend's actual structure and identify defects before changing code.

Review:
- `src/index.ts`: middleware order, server creation, health routes, auth exemptions, error handling, shutdown behavior, port/bind, HTTP/HTTPS behavior.
- `src/gateway/`: provider adapters, routing, budgets, cancellation, retries, truncation handling, telemetry, secret redaction.
- `src/modules/`: Insight, Concept, Script, lateral-thinking engines, generation contracts.
- `src/agent/`: route/service/store lifecycle, idempotency, approval boundaries, event persistence, restart behavior.
- `src/browser/`: URL/SSRF policy, allowed hosts, evidence trust/integrity, Chromium lifecycle, browser token handling.
- `src/utils/`: API sessions, authentication, CORS, rate limiting, metrics, persistence, sanitization.
- `src/saas/`: confirm demo-only limits; prevent claims of production tenant/billing readiness.
- `backend/tests/`: map each test to source behavior and identify untested failure paths.
- Trace API contracts used by `app/src` without implementing frontend work.

Acceptance gate:
- Findings are categorized Critical / High / Medium / Low with exact file/line evidence.
- Each proposed fix has a regression test plan.
- No source changes until the owner approves the proposed change set.

### Phase 3 — Codespaces web-port readiness
**Purpose:** Make the existing backend reachable through a forwarded Codespaces port.

Tasks:
- Keep the current Express HTTP API; do not add WebSocket just to expose a port.
- Confirm health route paths and expected safe responses.
- Confirm `PORT` behavior and whether Codespaces injects/uses a specific port variable.
- Design the bind change from `127.0.0.1` to a configurable host (recommended default for Codespaces: `0.0.0.0`, with an explicit environment override if needed).
- Review CORS and authentication for the forwarded HTTPS origin. Do not use permissive wildcard CORS with credentials.
- Confirm the API key/session contract, allowed origins, and proxy trust behavior.
- Keep provider keys server-side only.
- Start only the backend on its dedicated port; do not start Vite, Electron, or mobile.
- Verify the Codespaces port visibility setting and use the generated forwarded URL; never invent the URL.
- Perform a no-cost health check first. Do not invoke generation routes or live providers as part of basic port validation.

Acceptance gate:
- Backend process listens on the intended port and host.
- Health endpoint is reachable through the forwarded Codespaces URL.
- Auth-protected routes remain protected.
- No provider request was made.
- Logs contain no secrets.

### Phase 4 — Deterministic backend verification
**Purpose:** Establish a fresh test baseline for the current commit.

Tasks:
- Run backend TypeScript build.
- Run focused tests for auth/session/security, server health, provider routing, gateway budget, pipeline fixtures, agent store/idempotency, browser policy, and core contracts.
- Run the complete backend test suite after focused tests pass.
- Capture exact commands, exit codes, pass/fail/skip counts, duration, and relevant sanitized logs.
- Separate tests requiring Chromium from tests that do not.
- Do not treat mocked provider success as live provider success.

Acceptance gate:
- Current backend build passes.
- Current full backend suite passes, or every failure is classified with a reproducible issue and owner-approved disposition.
- Test totals are derived from the actual current run, not copied from old reports.
- No paid provider call occurred.

### Phase 5 — Backend integration contract verification
**Purpose:** Ensure the backend remains compatible with its consumers and internal subsystems.

Tasks:
- Verify the Brief → Insight → Concept → Script API request/response schemas using deterministic fixtures.
- Verify authentication/session lifecycle and CORS behavior through the actual server.
- Verify provider/model selection, cancellation, budget enforcement, and safe failure semantics with mocks.
- Verify browser research evidence flows as untrusted evidence and cannot bypass policy.
- Verify agent run lifecycle, idempotency, event records, restart recovery, and persistence guarantees.
- Verify metrics and key-status responses do not reveal secrets.
- Inspect frontend API callers only to confirm compatibility; do not launch or redesign the frontend in this phase.

Acceptance gate:
- Each integration contract has a passing test or an explicitly documented gap.
- No endpoint is described as production-ready without evidence.
- No SaaS billing or tenant-isolation claims are made unless implemented and verified.

### Phase 6 — Controlled live-provider validation (approval-gated)
**Purpose:** Test real provider behavior only after deterministic verification is green.

Preconditions:
- Fresh explicit owner approval for a specific provider, model, number of calls, and maximum budget.
- Confirmed budget variables recognized by the gateway.
- Verified per-run and per-call caps in the actual backend process.
- Known timeout and output-token limits.
- Sanitized logging and a clear stop condition.

Execution:
- One explicitly authorized attempt only, unless further attempts are separately approved.
- Record provider/model, stage, latency, token usage if available, gateway estimate, HTTP status, truncation/timeout, and completion state.
- Never equate gateway estimate with provider invoice.
- Stop on budget breach, unexpected retry/fallback, missing telemetry, or secret exposure.

Acceptance gate:
- Full Brief → Insight → Concept → Script completion is observed and recorded, or the exact failing stage is identified.
- No unapproved retries or fallback calls.
- Cost uncertainty is explicitly stated.

### Phase 7 — Operational hardening and release decision
**Purpose:** Decide whether the backend is stable for the intended current use.

Tasks:
- Review dependency advisories for backend production and development trees separately.
- Address critical/high issues with compatibility review and regression tests; do not force major upgrades.
- Review rate limits, API authentication, CORS, session storage, log redaction, file persistence, and shutdown behavior.
- Document current single-process constraints and browser/Chromium requirements.
- Produce a backend-only operational runbook: install, configure, start, health-check, stop, troubleshoot.
- State clearly what remains deferred for Electron, mobile, frontend, packaging, and deployment.

Acceptance gate:
- Backend readiness decision is evidence-based: Ready for Codespaces development / Ready for controlled internal use / Not ready.
- Do not label the whole TextFX product release-ready based only on backend success.

---

## 6. Current technical decisions

| Area | Decision for this phase |
|---|---|
| Runtime target | Backend process in GitHub Codespaces |
| Network access | Existing HTTP API through Codespaces forwarded port |
| Backend framework | Preserve Express unless audit proves a concrete reason to change |
| WebSocket | Not required for basic API/port access; add only for a defined real-time product requirement |
| Default port | Existing default `3001`, subject to Codespaces port configuration |
| Bind address | Current `127.0.0.1` is likely incompatible with external forwarded access; validate and make configurable before changing |
| Frontend | Deferred; inspect contracts only when needed |
| Electron | Preserve; do not build/run now |
| Mobile/Capacitor | Preserve; do not build/run now |
| Provider calls | Mocked/deterministic by default; live calls require fresh approval |
| Package manager | Not yet decided; investigate lockfile/workspace conflict before install |
| Deployment/scaling | Deferred; current gateway and some state are process-local |

---

## 7. Required agent handoff protocol

Every future agent must begin by reading:
1. This file: `Fxfx-main/BACKEND_ENGINEERING_EXECUTION_PLAN.md`
2. `Fxfx-main/AUDIT_HANDOFF_CURRENT.md`
3. `Fxfx-main/PART6_SYSTEM_INTEGRITY_AUDIT.md`
4. The latest applicable increment report and relevant source files.

Every agent report must contain:
- Repository, branch, commit SHA, and working-tree status.
- Exact scope performed and scope deliberately not touched.
- Files inspected and files changed.
- Commands actually executed, with exit codes.
- Tests actually run and exact counts.
- Runtime behavior actually observed.
- Provider calls and cost status (must say “none” if none).
- Security/secret handling confirmation.
- Remaining risks, blockers, and next single action.
- Clear labels: **Verified**, **Source-observed**, **Historical**, **Unverified**, or **Not run**.

Agents must not:
- Restart the audit from Part 1 without a specific reason.
- use the older `mai500205002-ctrl/FX2` repository as a source of truth.
- assume old test counts are current.
- run root scripts that launch app/Electron/mobile.
- make paid provider calls without approval.
- stage/commit/push/merge or deploy without approval.
- delete or simplify future Electron/mobile architecture.

---

## 8. Closure status

The fixed closure plan has ended with Task 14. Do not start another task or engineering cycle under this plan. The release assessment and remaining limitations are recorded in Section 11 and the final Task 14 execution-log entry.

---

## 9. Definition of done for the current phase

The current phase is complete only when:
1. The backend builds from the current checkout.
2. The backend starts independently without starting the frontend, Electron, or mobile.
3. The health endpoint is reachable through a Codespaces forwarded port.
4. Auth, CORS, and session boundaries remain effective through that route.
5. The deterministic backend suite passes on the current checkout.
6. API integration contracts are verified with fixtures.
7. Provider-backed completion is either separately approved and verified or explicitly remains unverified.
8. A backend runbook and a final evidence-based status report are produced.

**Final scope reminder:** Finish the backend web workflow now. Preserve Electron and mobile for later. Reduce current complexity; do not erase future capability.

The bounded closure assessment is complete, but completion of the assessment does not mean every original phase acceptance criterion was met. In particular, Codespaces application reachability and live provider/browser behavior remain unverified; see Section 11.

---

## 10. Bounded closure plan — Tasks 12–14

This closure section supplements the historical roadmap without rewriting prior phases. The fixed closure plan ends at Task 14; do not create a Task 15 or expand into deployment, frontend, Electron, mobile, packaging, paid-provider, or multi-process work.

### Task 12 — Runtime & Shutdown

**Status:** Completed and recorded in `BACKEND_EXECUTION_LOG.md`.

- Supported topology is one backend process with process-local session, metrics, gateway, browser coordination, and SaaS state.
- Sharing browser or agent storage between processes is unsupported.
- SIGTERM/SIGINT drain accepted HTTP work up to the bounded shutdown deadline; repeated shutdown is idempotent.
- Re-verify only if Task 13 finds a directly related regression.

### Task 13 — Final Integration Verification

**Status:** Completed and recorded in `BACKEND_EXECUTION_LOG.md`.

- Inspect the live backend route/middleware contracts and existing deterministic test coverage.
- Verify auth/session, creative stages and Full Pipeline, browser ownership/retention/evidence propagation, agent approval/audit/execution boundaries, SaaS demo routes, metrics, and operational status routes.
- Add only focused regression tests for demonstrated integration gaps.
- Run the backend TypeScript build, focused integration/security tests, full backend-independent suite, and `git diff --check`.
- Recheck forwarded-port connectivity without changing port visibility or claiming application reachability unless an application response is observed.
- Append exact evidence, unresolved findings, and changed-file names to the execution log.

### Task 14 — Release Gate & Handover

**Status:** Completed. This was the final task in the fixed closure plan.

- Re-read this plan and the complete execution log; reconcile the historical task record, current Git status, and exact Task 13 evidence.
- Run the final requested build/test/diff checks only as needed to establish a current release-gate result.
- Decide and document the bounded readiness outcome (for example: backend development ready, controlled internal use not established, or blocked), with blockers and evidence.
- Handover the single-process runtime contract, pending Codespaces forwarded-port result, frontend-dependent test exclusion, provider-call status, and exact remaining limitations.
- Append Task 14 to the execution log without rewriting Tasks 1–13. Task 14 is the last task in this closure plan.

## 11. Final closure outcome — Task 14

**Assessment verdict:** Backend development verification passes. The backend is **not approved as externally reachable or production-ready** on the evidence available at closure.

- Current backend TypeScript build: **PASS**.
- Current backend-independent automated suite: **235 passed, 0 failed, 0 skipped**; the Vite-dependent `frontend-product-flow.test.cjs` was excluded.
- Focused security/lifecycle/integration suite: **119 passed, 0 failed, 0 skipped**.
- Local single-process startup, health, authentication, session restart behavior, and graceful shutdown: **verified** by runtime-lifecycle tests.
- API contracts, browser ownership/retention, and agent approval/execution boundaries: **verified within deterministic tests and the single-process contract**.
- Task 7 execution history: **NOT VERIFIED / HISTORICAL GAP**; no entry was available, and none was reconstructed.
- Codespaces forwarded application reachability: **NOT VERIFIED**; the last documented external observation was a non-application 404, after an earlier platform 302.
- Live provider-backed generation and live Chromium research: **NOT VERIFIED**; no live provider call or live browser research was made.
- Full Pipeline has no independent overall deadline. SaaS state, sessions, budgets, metrics, and coordination include process-local state. Cross-process storage coordination is absent, and shared-directory/multi-process operation is unsupported.
- Consequently, the assessment closes the fixed plan but does not certify external connectivity, live integrations, multi-process operation, SaaS production readiness, or production deployment readiness.

No Task 15 is defined or authorized by this completed closure plan.
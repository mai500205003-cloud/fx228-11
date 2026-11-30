# 1. Test Inventory

**Scope and verification:** The current source tree contains 27 `backend/tests/*.test.cjs` files and 206 `test(...)` declarations. `backend/package.json` includes all of them in `npm test` (`L8-L12`), so none is excluded from the configured suite. Every test file is therefore classified **Active**; `increment22-browser-hardening.test.cjs` has a historical name but is still included. “Active” means included by the script, not that it ran in this audit. The current attempt, `npm --prefix Fxfx-main/backend test`, stopped before tests because `tsc` is unavailable (`sh: 1: tsc: not found`); current execution of all rows is **Unverified**. The previous report records 206 passing tests on its October 28 snapshot ([`FX_FINAL_REPORT.md:171`](./FX_FINAL_REPORT.md#L171)); that is historical evidence, not a fresh run.

| File Path | Test Type | Coverage Area | Classification |
|---|---|---|---|
| [`backend/tests/agent-idempotency.test.cjs:48`](./backend/tests/agent-idempotency.test.cjs#L48) | Integration / E2E | Idempotent run API, restart recovery, persisted lifecycle | Active; current execution Unverified |
| [`backend/tests/agent-pipeline.test.cjs:85`](./backend/tests/agent-pipeline.test.cjs#L85) | Unit / integration | Agent orchestration, Court, Reviewer, browser references; injected deterministic dependencies | Active; current execution Unverified |
| [`backend/tests/agent-run-store.test.cjs:19`](./backend/tests/agent-run-store.test.cjs#L19) | Unit / integration | Filesystem snapshots, events, idempotency records, reload and corruption behavior | Active; current execution Unverified |
| [`backend/tests/approval-integrity.test.cjs:10`](./backend/tests/approval-integrity.test.cjs#L10) | Unit | Approval binding, mutation invalidation, input validation | Active; current execution Unverified |
| [`backend/tests/browser-agent.test.cjs:29`](./backend/tests/browser-agent.test.cjs#L29) | Unit / integration | URL/address policy, evidence integrity, auth, browser HTTP routes | Active; current execution Unverified |
| [`backend/tests/candidate-archive.test.cjs:23`](./backend/tests/candidate-archive.test.cjs#L23) | Integration | Candidate archive persistence, decisions, API read | Active; current execution Unverified |
| [`backend/tests/core-contracts.test.cjs:39`](./backend/tests/core-contracts.test.cjs#L39) | Unit / integration | CreativeIR validation, compatibility, evidence state, run/candidate state boundaries | Active; current execution Unverified |
| [`backend/tests/creative-core.test.cjs:36`](./backend/tests/creative-core.test.cjs#L36) | Unit / integration | Counterfactual selection/comparison and Creative Memory learning/reload | Active; current execution Unverified |
| [`backend/tests/creative-experiment-orchestrator.test.cjs:14`](./backend/tests/creative-experiment-orchestrator.test.cjs#L14) | Unit / integration | Blind packet preparation, mapping, finalization and integrity | Active; current execution Unverified |
| [`backend/tests/creative-inter-rater-agreement.test.cjs:13`](./backend/tests/creative-inter-rater-agreement.test.cjs#L13) | Unit | Rating agreement and malformed/incomplete inputs | Active; current execution Unverified |
| [`backend/tests/creative-policy-review.test.cjs:17`](./backend/tests/creative-policy-review.test.cjs#L17) | Unit | Evidence gates and human-review eligibility | Active; current execution Unverified |
| [`backend/tests/creative-provenance-audit.test.cjs:16`](./backend/tests/creative-provenance-audit.test.cjs#L16) | Unit | Provenance comparison and confound reporting | Active; current execution Unverified |
| [`backend/tests/creative-quality-lab.test.cjs:18`](./backend/tests/creative-quality-lab.test.cjs#L18) | Unit | Human-rated quality aggregation, diversity, paired comparisons | Active; current execution Unverified |
| [`backend/tests/creative-run-stability.test.cjs:17`](./backend/tests/creative-run-stability.test.cjs#L17) | Unit | Repeated-run stability analysis | Active; current execution Unverified |
| [`backend/tests/creative-trial-governance.test.cjs:16`](./backend/tests/creative-trial-governance.test.cjs#L16) | Unit / integration | Trial approval gates and append-only decision ledger | Active; current execution Unverified |
| [`backend/tests/discovery-lenses.test.cjs:27`](./backend/tests/discovery-lenses.test.cjs#L27) | Unit | Five-lens discovery, Idea Metabolism and Creative Entropy | Active; current execution Unverified |
| [`backend/tests/evaluation-lab.test.cjs:12`](./backend/tests/evaluation-lab.test.cjs#L12) | Unit | Evaluation metrics and controlled experiment gates | Active; current execution Unverified |
| [`backend/tests/frontend-product-flow.test.cjs:209`](./backend/tests/frontend-product-flow.test.cjs#L209) | E2E / integration | Frontend authentication, provider selection, UI state and request flow | Active; current execution Unverified |
| [`backend/tests/full-pipeline-e2e.test.cjs:228`](./backend/tests/full-pipeline-e2e.test.cjs#L228) | E2E / integration | Authenticated pipeline HTTP behavior using deterministic provider fixtures | Active; current execution Unverified |
| [`backend/tests/gateway-budget.test.cjs:60`](./backend/tests/gateway-budget.test.cjs#L60) | Unit / integration | Gateway budgets, reservations, cancellations, provider usage | Active; current execution Unverified |
| [`backend/tests/gemini-gateway.test.cjs:25`](./backend/tests/gemini-gateway.test.cjs#L25) | Unit / integration | Gateway caching, deduplication and model routing | Active; current execution Unverified |
| [`backend/tests/increment22-browser-hardening.test.cjs:56`](./backend/tests/increment22-browser-hardening.test.cjs#L56) | Unit / integration | SSRF/address controls, claims, browser persistence and fail-closed Chromium case | Active (legacy-named); current execution Unverified |
| [`backend/tests/provider-routing.test.cjs:54`](./backend/tests/provider-routing.test.cjs#L54) | Unit / integration | Provider selection, safe fallback, telemetry and secret exclusion | Active; current execution Unverified |
| [`backend/tests/release-candidate-e2e.test.cjs:170`](./backend/tests/release-candidate-e2e.test.cjs#L170) | E2E / integration | Agent workflow, CreativeIR, approval, browser and resilience with fixtures | Active; current execution Unverified |
| [`backend/tests/research-stage-context.test.cjs:11`](./backend/tests/research-stage-context.test.cjs#L11) | Integration | Browser evidence propagation through Insight, Concept and Script | Active; current execution Unverified |
| [`backend/tests/saas-route.test.cjs:16`](./backend/tests/saas-route.test.cjs#L16) | Integration | Tenant registration and API-key redaction on usage reads | Active; current execution Unverified |
| [`backend/tests/security-governance.test.cjs:88`](./backend/tests/security-governance.test.cjs#L88) | Unit / integration | Input/security controls, authentication, sessions and secret-safe responses | Active; current execution Unverified |

No separate `app/` or `electron-src/` test files were found by the test/spec-file inventory. Frontend behavior is partially covered through backend test harnesses; it is not equivalent to a separately runnable frontend suite.

# 2. Coverage Gap Analysis

“Covered” means focused tests exist in the repository. It does not mean they executed in this audit. Current verification for all rows is **Unverified** because the build prerequisite failed. The historical 206-pass result is reported separately above.

| Subsystem | Coverage | Evidence and file:line references | Confidence | Verification status |
|---|---|---|---|---|
| LLM Gateway | Covered | Gateway budget tests cover reservations, no-retry, and usage settlement ([`gateway-budget.test.cjs:60`](./backend/tests/gateway-budget.test.cjs#L60)); provider routing and fallback ([`provider-routing.test.cjs:54`](./backend/tests/provider-routing.test.cjs#L54)); full-pipeline fixture failures ([`full-pipeline-e2e.test.cjs:228`](./backend/tests/full-pipeline-e2e.test.cjs#L228)). | High | Current run Unverified |
| Agent Runtime | Covered | Orchestration and rejection paths ([`agent-pipeline.test.cjs:180`](./backend/tests/agent-pipeline.test.cjs#L180)); restart/idempotency ([`agent-idempotency.test.cjs:48`](./backend/tests/agent-idempotency.test.cjs#L48)); persisted store ([`agent-run-store.test.cjs:19`](./backend/tests/agent-run-store.test.cjs#L19)). Provider behavior is deterministic/injected in these tests. | High | Mocked/integration coverage exists; current run Unverified |
| Discovery Engine | Covered | Five independently attributable technique candidates and lens failures ([`discovery-lenses.test.cjs:27`](./backend/tests/discovery-lenses.test.cjs#L27)); runtime invokes discovery for five lenses ([`agent-service.ts:495`](./backend/src/agent/agent-service.ts#L495)). | High | Current run Unverified |
| Five Thinking Engines | Partially Covered | `synthesizeLateralThinking` invokes all five generators ([`lateral-thinking-agent.ts:304`](./backend/src/modules/lateral-thinking-agent.ts#L304)); discovery tests establish the five lens names but inject concept mapping ([`discovery-lenses.test.cjs:27`](./backend/tests/discovery-lenses.test.cjs#L27)). No dedicated test file directly exercises each engine’s provider prompt/schema and failure behavior. | Medium | Static call trace; current run Unverified |
| Idea Metabolism | Covered | Crossover selection test ([`discovery-lenses.test.cjs:105`](./backend/tests/discovery-lenses.test.cjs#L105)); runtime adds offspring to the candidate pool ([`agent-service.ts:502`](./backend/src/agent/agent-service.ts#L502)). | High | Current run Unverified |
| Creative Entropy | Covered | Targeted diversification test ([`discovery-lenses.test.cjs:183`](./backend/tests/discovery-lenses.test.cjs#L183)); runtime records its report in CreativeIR ([`agent-service.ts:510`](./backend/src/agent/agent-service.ts#L510)). | High | Current run Unverified |
| Creative Court | Covered | Weighted-score and selection validation tests ([`agent-pipeline.test.cjs:85`](./backend/tests/agent-pipeline.test.cjs#L85)); runtime has an explicitly labelled heuristic fallback ([`agent-service.ts:522`](./backend/src/agent/agent-service.ts#L522)). | High | Current run Unverified |
| Creative Reviewer | Covered | Structured-objection and invalid-review tests ([`agent-pipeline.test.cjs:292`](./backend/tests/agent-pipeline.test.cjs#L292)); runtime has a labelled structural fallback ([`agent-service.ts:577`](./backend/src/agent/agent-service.ts#L577)). | High | Current run Unverified |
| Creative Memory | Covered | Learning, persistence, invalid-entry quarantine and retrieval tests ([`creative-core.test.cjs:85`](./backend/tests/creative-core.test.cjs#L85)); runtime retrieves and learns memory ([`agent-service.ts:490`](./backend/src/agent/agent-service.ts#L490), [`agent-service.ts:644`](./backend/src/agent/agent-service.ts#L644)). | High | Current run Unverified; persistence can become volatile |
| CreativeIR | Covered | Create/validate/compatibility contract tests ([`core-contracts.test.cjs:39`](./backend/tests/core-contracts.test.cjs#L39)); full agent workflow fixture ([`release-candidate-e2e.test.cjs:170`](./backend/tests/release-candidate-e2e.test.cjs#L170)). | High | Current run Unverified |
| Browser Research | Partially Covered | URL/evidence/auth and route tests ([`browser-agent.test.cjs:49`](./backend/tests/browser-agent.test.cjs#L49)); Chromium-unavailable fail-closed case ([`increment22-browser-hardening.test.cjs:523`](./backend/tests/increment22-browser-hardening.test.cjs#L523)); evidence propagation ([`research-stage-context.test.cjs:11`](./backend/tests/research-stage-context.test.cjs#L11)). Current Chromium execution was not performed. | High for policy coverage; low for live-browser availability | Current run Unverified; prior reports describe a historical Chromium check |
| SaaS Layer | Partially Covered | One route test verifies registration/key redaction ([`saas-route.test.cjs:16`](./backend/tests/saas-route.test.cjs#L16)); route is mounted and UI calls status/register ([`index.ts:499`](./backend/src/index.ts#L499), [`AgentSaaSPanel.tsx:124`](./app/src/components/AgentSaaSPanel.tsx#L124)). No evidence of tested billing, tenant authorization, persistence, or plan enforcement. | High | Current run Unverified; source labels billing/auth unavailable |
| Usage Tracking | Partially Covered | Usage endpoint secrecy is exercised ([`security-governance.test.cjs:149`](./backend/tests/security-governance.test.cjs#L149)); usage mutation is called only after an agent run with a supplied tenant ID ([`agent-service.ts:690`](./backend/src/agent/agent-service.ts#L690)). No focused test verifies increment math, attribution, reset/retention or quota enforcement. | High | Current run Unverified |

# 3. Runtime Risk Analysis

| Risk | Evidence | Impact | Confidence Level | Verification Status |
|---|---|---|---|---|
| **Current test/build baseline is not executable in this checkout.** `npm test` builds before running tests ([`backend/package.json:8`](./backend/package.json#L8)); the current command stopped at `tsc: not found`. | No tests ran in this audit; the earlier 206-pass result is dated October 28 ([`FX_FINAL_REPORT.md:171`](./FX_FINAL_REPORT.md#L171)). | Regressions in the current snapshot cannot be ruled out. | High | Verified command failure; all test execution Unverified |
| **Provider-backed full workflow is not established; output ceiling is restrictive.** The gateway defaults to 512 max output tokens ([`llm-gateway.ts:577`](./backend/src/gateway/llm-gateway.ts#L577)); historical controlled attempt stopped at Insight truncation and did not reach Concept/Script ([`FX_FINAL_REPORT.md:141`](./FX_FINAL_REPORT.md#L141)). | Current source and report agree the response is rejected rather than accepted as success ([`provider-adapters.ts:244`](./backend/src/gateway/provider-adapters.ts#L244)). | Real-provider quality and completion remain uncertain; users may receive failures on longer stages. | High | Historical failure verified; current live providers not re-tested |
| **SaaS state is demo-only, not production tenant/accounting state.** Maps are process-local ([`saas-state.ts:74`](./backend/src/saas/saas-state.ts#L74)); readiness says `billingReady:false`, `authReady:false`, `persistence:'in-memory-demo'`, yet `ready:true` ([`saas-state.ts:144`](./backend/src/saas/saas-state.ts#L144)). The agent accepts `tenantId` from body/header ([`agent-route.ts:184`](./backend/src/agent/agent-route.ts#L184)). | Restart loses tenants/usage; tenant attribution is caller supplied and not a per-tenant authorization boundary; limits are descriptive, not enforced in the run path. Unsafe to use as actual SaaS billing or isolation. | High | Direct source evidence; production behavior not tested |
| **Consequential action execution is deliberately absent.** `executeConsequentialAction` always throws “No consequential-action executor is configured” ([`agent-service.ts:294`](./backend/src/agent/agent-service.ts#L294)); route maps that condition to HTTP 501 ([`agent-route.ts:100`](./backend/src/agent/agent-route.ts#L100)). | The approval control does not imply the external action exists. | Any workflow expecting real publishing/deployment/action execution cannot complete; current fail-closed response prevents a false success. | High | Direct source trace; endpoint not freshly executed |
| **Creative Memory can silently lose durability while allowing pipeline work to continue.** Save/load catches set `persistence:'volatile'` and an error string rather than throwing ([`creative-memory.ts:123`](./backend/src/modules/creative-memory.ts#L123)); status exposes that state ([`creative-memory.ts:295`](./backend/src/modules/creative-memory.ts#L295)). | Lessons/evaluation may disappear across restart unless operators inspect status. | Medium | High | Static source trace; filesystem-failure path not run in this audit |
| **Agent run recovery excludes malformed snapshots; a malformed event log blocks later event appends.** Invalid snapshot errors are swallowed and files excluded ([`agent-run-store.ts:57`](./backend/src/agent/agent-run-store.ts#L57)); event-log parse sets an error that causes later append to throw ([`agent-run-store.ts:82`](./backend/src/agent/agent-run-store.ts#L82)). | Recovery can be partial; event corruption can stop a run transition/persistence path. | Medium | High | Tests exist ([`agent-run-store.test.cjs:19`](./backend/tests/agent-run-store.test.cjs#L19)); current run Unverified |
| **Browser Research has strict deployment prerequisites.** It is disabled without opt-in, allowed hosts and a ≥32-character token ([`browser-policy.ts:20`](./backend/src/browser/browser-policy.ts#L20)); Chromium sandbox remains enabled with no `--no-sandbox` fallback ([`browser-service.ts:288`](./backend/src/browser/browser-service.ts#L288)). | Browser requests fail closed if configuration, Chromium or host sandbox support is absent. | Medium | High | Policy tests exist; current live Chromium execution Unverified |
| **Operational logs can fail without surfacing an error.** Log-directory creation and file append errors are ignored ([`index.ts:65`](./backend/src/index.ts#L65)). | Console logging remains, but durable diagnostic evidence may be missing without an operational alert. | Low/Medium | High | Static source trace; filesystem failure not tested |
| **Provider/configuration dependencies are environment-driven.** Provider keys and automatic order are read at runtime ([`provider-adapters.ts:44`](./backend/src/gateway/provider-adapters.ts#L44), [`llm-gateway.ts:738`](./backend/src/gateway/llm-gateway.ts#L738)); missing configured providers cause explicit failure ([`provider-adapters.ts:146`](./backend/src/gateway/provider-adapters.ts#L146)). | Misconfiguration blocks generation; no current secret values were inspected. | Medium | High | Static source trace; live provider configuration not inspected or tested |
| **Remote hosting assumptions are not defaults.** Server binds to `127.0.0.1`, uses HTTP unless certificate/key arguments are provided, and defaults CORS to `http://localhost:5000` ([`index.ts:132`](./backend/src/index.ts#L132), [`index.ts:565`](./backend/src/index.ts#L565)); without `TEXTFX_API_KEY`, API auth accepts loopback requests only ([`security.ts:47`](./backend/src/utils/security.ts#L47)). | Correct for a local backend; remote/reverse-proxy use requires deliberate TLS, CORS, proxy-trust and authentication configuration. | Medium | High | Static source trace; no remote deployment was tested |
| **Trend retrieval is not connected to the agent request path.** `getTrends` is defined ([`trend-service.ts:436`](./backend/src/modules/trend-service.ts#L436)), but the agent context supplies domain/problem/target/language and no `currentTrends` ([`agent-service.ts:419`](./backend/src/agent/agent-service.ts#L419)); repository reference search found no caller of `getTrends`. | Live trend/news enrichment does not occur in the audited agent run path; SERP/news configuration is effectively dormant there. | Medium | Medium/High | Static reference search only; no runtime instrumentation |

Failure recovery is generally explicit rather than silent in creative generation: failed discovery lenses are recorded ([`discovery-engine.ts:94`](./backend/src/modules/discovery-engine.ts#L94)); failed mutation/crossover operations retain seeds ([`idea-metabolism.ts:116`](./backend/src/modules/idea-metabolism.ts#L116)); and failed entropy regeneration retains the original pool with `attempt-failed` status ([`creative-entropy.ts:120`](./backend/src/modules/creative-entropy.ts#L120)). These are resilience paths, not evidence that the generated result was semantically successful.

# 4. Code Smells

Search covered runtime TypeScript/JavaScript source in `backend/src`, `app/src`, and `electron-src`.

| File Path | Line Number | Contents | Risk Assessment |
|---|---:|---|---|
| [`backend/src/index.ts`](./backend/src/index.ts#L97) | 97-L113 | `spawnAgent` is documented as a placeholder and spawns `node --version`; no call site exists. The old `/agent/run` route is explicitly retired with HTTP 410 at L337-L345. | Dead placeholder code and stale process registry add maintenance noise; no false-success route remains. |
| [`backend/src/agent/agent-service.ts`](./backend/src/agent/agent-service.ts#L294) | 294-L309 | `executeConsequentialAction` validates approval then unconditionally throws because no executor is configured. | Incomplete capability, but explicit 501/fail-closed behavior; do not treat approval as execution. |
| [`backend/src/agent/agent-service.ts`](./backend/src/agent/agent-service.ts#L708) | 708 | Failure trace says “Gemini agent run failed” although runtime selection supports multiple providers. | Misleading diagnostics for OpenAI/OpenRouter/Grok failures; low operational confusion risk. |
| [`backend/src/gateway/llm-gateway.ts`](./backend/src/gateway/llm-gateway.ts#L482) | 482 | Provider-independent adapter error says “Gemini response was truncated”. | Mislabels non-Gemini provider failures; telemetry/user diagnosis can be wrong. |
| [`backend/src/utils/generation.ts`](./backend/src/utils/generation.ts#L25) | 25-L70 | Shared language/JSON validation errors repeatedly identify “Gemini” although callers use a multi-provider gateway. | Stale provider-specific wording; low runtime impact, confusing logs and support. |
| [`backend/src/saas/saas-route.ts`](./backend/src/saas/saas-route.ts#L36) | 36 | `planId as any` bypasses route typing; `assertPlanId` silently maps unknown plans to `starter` ([`saas-state.ts:81`](./backend/src/saas/saas-state.ts#L81)). | Invalid plan submissions can appear successful on a different plan; medium business-logic risk for demo routes. |
| [`backend/src/index.ts`](./backend/src/index.ts#L60) | 60 | `PORT` uses `parseInt` without explicit finite/range validation. | Invalid environment/CLI value fails later at listen time rather than producing a targeted startup diagnostic; low risk. |

No actionable `TODO`, `FIXME`, `HACK`, `XXX`, `NOT IMPLEMENTED`, or `deprecated` markers were found in the searched runtime source. “temporary” matches refer to temporary-file paths/cleanup, not a declared temporary implementation ([`creative-memory.ts:132`](./backend/src/modules/creative-memory.ts#L132), [`agent-run-store.ts:48`](./backend/src/agent/agent-run-store.ts#L48)).

`throw new Error` is common and predominantly used for explicit validation/fail-fast contracts (for example [`creative-ir.ts:90`](./backend/src/core/creative-ir.ts#L90), [`creative-court.ts:79`](./backend/src/modules/creative-court.ts#L79), [`llm-gateway.ts:571`](./backend/src/gateway/llm-gateway.ts#L571)). These are not individually classified as smells. The runtime-significant cases are the unavailable action executor above and provider-specific messages that are stale for non-Gemini calls.

# 5. Disconnected Components

“Last Import” and “Last Runtime Reference” are repository-wide static reference searches. No runtime execution is inferred from a definition or export.

| Name | File Path | Evidence | Last Import | Last Runtime Reference | Classification | Confidence | Verification Status |
|---|---|---|---|---|---|---|---|
| `spawnAgent` / `agents` registry | [`backend/src/index.ts:94`](./backend/src/index.ts#L94) | Placeholder runs only `node --version`; search finds no call to `spawnAgent`; only cleanup references `agents` ([`index.ts:583`](./backend/src/index.ts#L583)). | None | None; legacy `/agent/run` returns 410 ([`index.ts:337`](./backend/src/index.ts#L337)) | Dead Code | High | Static search; not executed |
| `getTrends` / live trend retrieval | [`backend/src/modules/trend-service.ts:436`](./backend/src/modules/trend-service.ts#L436) | Exported network/data retrieval has no importer/caller in current source; request context does not set `currentTrends` ([`agent-service.ts:419`](./backend/src/agent/agent-service.ts#L419)). | None | None | Disconnected | High | Static search only |
| `buildTrendVisualInjection` | [`backend/src/modules/trend-service.ts:501`](./backend/src/modules/trend-service.ts#L501) | Exported helper; no source call site found. | None | None | Dead Code candidate | High | Static search only |
| `formatForMidjourney` | [`backend/src/modules/visual-prompt-generator.ts:104`](./backend/src/modules/visual-prompt-generator.ts#L104) | Exported formatter has no source call site. The visual prompt generator itself is not disconnected: `synthesizeLateralThinking` invokes it ([`lateral-thinking-agent.ts:352`](./backend/src/modules/lateral-thinking-agent.ts#L352)). | None | None for formatter | Dead Code candidate | High | Static search only |
| Trend prompt injection builder | [`backend/src/modules/trend-service.ts:461`](./backend/src/modules/trend-service.ts#L461) | Imported by lateral-thinking and used only when optional `context.currentTrends` exists ([`lateral-thinking-agent.ts:11`](./backend/src/modules/lateral-thinking-agent.ts#L11), [`lateral-thinking-agent.ts:125`](./backend/src/modules/lateral-thinking-agent.ts#L125)); no current agent context producer supplies it. | `lateral-thinking-agent.ts:12` | Conditional call at `lateral-thinking-agent.ts:125`; condition is not populated by the agent route | Reachable But Unused in current agent path | Medium/High | Static trace only |
| Creative Quality Lab | [`backend/src/modules/creative-quality-lab.ts:57`](./backend/src/modules/creative-quality-lab.ts#L57) | Not imported by the HTTP runtime; wired to explicit npm quality/report/experiment commands and tests ([`backend/package.json:13`](./backend/package.json#L13)). | CLI/test tooling | CLI scripts only, not request-serving path | Reachable (offline tooling), not runtime product code | High | Command wiring inspected; current execution Unverified |

No other disconnected major subsystem was established from the examined runtime references. This is a static candidate list, not proof that no additional dead exports exist.

# 6. Runtime Reachability Validation

The categories below describe code-path reachability, not proof that a live provider or browser run completed. API/frontend reachability is source-traced; the current automated suite could not run.

| Subsystem | Exists | Imported | Invoked | Returns Data | Reaches API | Reaches Frontend | Classification / Verification |
|---|---|---|---|---|---|---|---|
| Discovery | Yes; five lenses ([`discovery-engine.ts:19`](./backend/src/modules/discovery-engine.ts#L19)) | Agent service ([`agent-service.ts:7`](./backend/src/agent/agent-service.ts#L7)) | Agent run calls it ([`agent-service.ts:495`](./backend/src/agent/agent-service.ts#L495)) | Candidate list and selected candidate | Stored in CreativeIR ([`agent-service.ts:661`](./backend/src/agent/agent-service.ts#L661)); `/api/agent/run` returns record ([`agent-route.ts:189`](./backend/src/agent/agent-route.ts#L189)) | Panel receives run object; it renders summary/evaluation/trace rather than candidate details ([`AgentSaaSPanel.tsx:192`](./app/src/components/AgentSaaSPanel.tsx#L192), [`AgentSaaSPanel.tsx:257`](./app/src/components/AgentSaaSPanel.tsx#L257)) | **A. Fully Reachable** by source trace; execution Unverified |
| Creative Court | Yes ([`creative-court.ts:94`](./backend/src/modules/creative-court.ts#L94)) | Agent service ([`agent-service.ts:10`](./backend/src/agent/agent-service.ts#L10)) | Invoked for candidate set ([`agent-service.ts:522`](./backend/src/agent/agent-service.ts#L522)) | Reviews, decision, fallback source | Included in CreativeIR ([`agent-service.ts:669`](./backend/src/agent/agent-service.ts#L669)) and run response | Run object is received; detailed Court reviews are not rendered by the panel ([`AgentSaaSPanel.tsx:192`](./app/src/components/AgentSaaSPanel.tsx#L192), [`AgentSaaSPanel.tsx:257`](./app/src/components/AgentSaaSPanel.tsx#L257)) | **A. Fully Reachable** by source trace; execution Unverified |
| Creative Reviewer | Yes ([`creative-reviewer.ts:67`](./backend/src/modules/creative-reviewer.ts#L67)) | Agent service ([`agent-service.ts:11`](./backend/src/agent/agent-service.ts#L11)) | Initial and bounded revision review ([`agent-service.ts:577`](./backend/src/agent/agent-service.ts#L577)) | Review, criteria, objections, verdict | Included in CreativeIR ([`agent-service.ts:671`](./backend/src/agent/agent-service.ts#L671)) and run response | UI receives response but does not render detailed objections ([`AgentSaaSPanel.tsx:192`](./app/src/components/AgentSaaSPanel.tsx#L192), [`AgentSaaSPanel.tsx:257`](./app/src/components/AgentSaaSPanel.tsx#L257)) | **A. Fully Reachable** by source trace; execution Unverified |
| Creative Memory | Yes; file-backed with volatile mode ([`creative-memory.ts:48`](./backend/src/modules/creative-memory.ts#L48)) | Agent service ([`agent-service.ts:13`](./backend/src/agent/agent-service.ts#L13)) | Retrieval/learning/evidence recording ([`agent-service.ts:490`](./backend/src/agent/agent-service.ts#L490), [`agent-service.ts:644`](./backend/src/agent/agent-service.ts#L644)) | Lessons and persistence/evaluation status | Learning summary in CreativeIR ([`agent-service.ts:674`](./backend/src/agent/agent-service.ts#L674)) | Response received; memory details not rendered separately ([`AgentSaaSPanel.tsx:192`](./app/src/components/AgentSaaSPanel.tsx#L192), [`AgentSaaSPanel.tsx:257`](./app/src/components/AgentSaaSPanel.tsx#L257)) | **A. Fully Reachable** by source trace; durability runtime Unverified |
| Creative Entropy | Yes ([`creative-entropy.ts:65`](./backend/src/modules/creative-entropy.ts#L65)) | Agent service ([`agent-service.ts:9`](./backend/src/agent/agent-service.ts#L9)) | Invoked after metabolism ([`agent-service.ts:510`](./backend/src/agent/agent-service.ts#L510)) | Updated candidates and report | Report in CreativeIR ([`agent-service.ts:668`](./backend/src/agent/agent-service.ts#L668)) | Run response reaches panel; entropy report is not visibly rendered ([`AgentSaaSPanel.tsx:192`](./app/src/components/AgentSaaSPanel.tsx#L192), [`AgentSaaSPanel.tsx:257`](./app/src/components/AgentSaaSPanel.tsx#L257)) | **A. Fully Reachable** by source trace; execution Unverified |
| CreativeIR | Yes ([`creative-ir.ts:90`](./backend/src/core/creative-ir.ts#L90)) | Agent service ([`agent-service.ts:22`](./backend/src/agent/agent-service.ts#L22)) | Created after stages succeed ([`agent-service.ts:659`](./backend/src/agent/agent-service.ts#L659)) | Validated canonical artifact | Run record returned by API ([`agent-route.ts:189`](./backend/src/agent/agent-route.ts#L189)) | The frontend stores the response but renders selected summary/evaluation/trace fields, not the full artifact ([`AgentSaaSPanel.tsx:192`](./app/src/components/AgentSaaSPanel.tsx#L192), [`AgentSaaSPanel.tsx:257`](./app/src/components/AgentSaaSPanel.tsx#L257)) | **A. Fully Reachable** to API/UI object; full-artifact display Unverified/not implemented |
| Browser Research | Yes; routes and policy ([`browser-route.ts:6`](./backend/src/browser/browser-route.ts#L6)) | Mounted in server ([`index.ts:501`](./backend/src/index.ts#L501)) | Research route calls browser service ([`browser-route.ts:16`](./backend/src/browser/browser-route.ts#L16)) | Research record/evidence snapshot | Browser API responds; agent accepts `browserResearchId` ([`agent-route.ts:178`](./backend/src/agent/agent-route.ts#L178)) | `BrowserAgentPanel` requests, renders, and attaches research ([`BrowserAgentPanel.tsx:27`](./app/src/components/BrowserAgentPanel.tsx#L27)); `AgentSaaSPanel` sends the attachment ([`AgentSaaSPanel.tsx:178`](./app/src/components/AgentSaaSPanel.tsx#L178)) | **A. Fully Reachable**; live Chromium execution in this audit Unverified |
| SaaS Services | Yes; mounted routes ([`index.ts:500`](./backend/src/index.ts#L500)) | Route imports state module ([`saas-route.ts:1`](./backend/src/saas/saas-route.ts#L1)) | Status/plans/register/usage handlers ([`saas-route.ts:19`](./backend/src/saas/saas-route.ts#L19)) | Status, plans, tenant and usage records | `/api/saas` route responses | Panel fetches status and registers tenant ([`AgentSaaSPanel.tsx:124`](./app/src/components/AgentSaaSPanel.tsx#L124)); it displays scaffolded billing/auth state ([`AgentSaaSPanel.tsx:313`](./app/src/components/AgentSaaSPanel.tsx#L313)) | **A. Fully Reachable** as a demo scaffold; production SaaS functionality is not present |
| Usage Tracking | Yes; process-local map and mutator ([`saas-state.ts:74`](./backend/src/saas/saas-state.ts#L74), [`saas-state.ts:124`](./backend/src/saas/saas-state.ts#L124)) | Agent service ([`agent-service.ts:19`](./backend/src/agent/agent-service.ts#L19)) | Called after completion only when `tenantId` exists ([`agent-service.ts:690`](./backend/src/agent/agent-service.ts#L690)) | In-memory counts/estimates | Usage read route exists ([`saas-route.ts:48`](./backend/src/saas/saas-route.ts#L48)) | Panel does not request `/api/saas/usage/:tenantId`; its calls are status/register/run ([`AgentSaaSPanel.tsx:124`](./app/src/components/AgentSaaSPanel.tsx#L124)) | **B. Reachable But Hidden**; increments/attribution unverified |
| Trend Retrieval | Yes; `getTrends` export ([`trend-service.ts:436`](./backend/src/modules/trend-service.ts#L436)) | No runtime importer found | No caller found; agent context omits `currentTrends` ([`agent-service.ts:419`](./backend/src/agent/agent-service.ts#L419)) | Would return `TrendBundle` if called | No API/agent path found | No frontend path found | **D. Disconnected** in current runtime; static-only finding |

# 7. Technical Debt Assessment

## High Risk

- **SaaS is scaffolding, not an operational tenant system:** in-memory maps, `billingReady:false`, `authReady:false`, and `ready:true` ([`saas-state.ts:74`](./backend/src/saas/saas-state.ts#L74), [`saas-state.ts:144`](./backend/src/saas/saas-state.ts#L144)); tenant ID comes from request body/header ([`agent-route.ts:184`](./backend/src/agent/agent-route.ts#L184)). Must not be used for production tenant isolation, quota enforcement, or billing.
- **No current executable regression baseline:** build/test script requires `tsc` ([`backend/package.json:8`](./backend/package.json#L8)); this audit's run failed before tests. Restore dependencies and re-run before relying on any test-based acceptance.
- **Live provider completion remains unverified:** 512-token default/max ([`llm-gateway.ts:577`](./backend/src/gateway/llm-gateway.ts#L577)) and historical truncation prevented the reported real pipeline from completing ([`FX_FINAL_REPORT.md:141`](./FX_FINAL_REPORT.md#L141)).

## Medium Risk

- **Review fallbacks preserve availability but reduce semantic assurance:** Court failures select by heuristics ([`agent-service.ts:522`](./backend/src/agent/agent-service.ts#L522)); reviewer failures use structural fallback ([`agent-service.ts:577`](./backend/src/agent/agent-service.ts#L577)). The pipeline labels these sources and does not grant a `ready` verdict to heuristic reviews ([`agent-service.ts:198`](./backend/src/agent/agent-service.ts#L198)); operators still need to distinguish completion from model-quality review.
- **Persistence failure modes need operational monitoring:** Creative Memory enters volatile mode on load/save errors ([`creative-memory.ts:123`](./backend/src/modules/creative-memory.ts#L123)); agent-run snapshots may be excluded and malformed event history blocks appends ([`agent-run-store.ts:57`](./backend/src/agent/agent-run-store.ts#L57)).
- **Browser and trends operational dependencies:** browser requires opt-in, exact hosts, a strong token, Chromium and sandbox support ([`browser-policy.ts:20`](./backend/src/browser/browser-policy.ts#L20), [`browser-service.ts:288`](./backend/src/browser/browser-service.ts#L288)); trend retrieval has no agent caller ([`trend-service.ts:436`](./backend/src/modules/trend-service.ts#L436), [`agent-service.ts:419`](./backend/src/agent/agent-service.ts#L419)).
- **Usage tracking is not accounting:** caller-provided tenant ID and `event.units * 12` estimate are used ([`agent-route.ts:184`](./backend/src/agent/agent-route.ts#L184), [`saas-state.ts:124`](./backend/src/saas/saas-state.ts#L124)); there are no demonstrated quotas or persistence.
- **External action adapter is absent:** approved action requests return 501 ([`agent-service.ts:294`](./backend/src/agent/agent-service.ts#L294), [`agent-route.ts:100`](./backend/src/agent/agent-route.ts#L100)).

## Low Risk

- **Dead/unused helpers:** obsolete `spawnAgent`, trend visual injection, and Midjourney formatter ([`index.ts:97`](./backend/src/index.ts#L97), [`trend-service.ts:501`](./backend/src/modules/trend-service.ts#L501), [`visual-prompt-generator.ts:104`](./backend/src/modules/visual-prompt-generator.ts#L104)).
- **Provider-specific stale diagnostics:** “Gemini” appears in multi-provider error messages ([`agent-service.ts:708`](./backend/src/agent/agent-service.ts#L708), [`llm-gateway.ts:482`](./backend/src/gateway/llm-gateway.ts#L482), [`generation.ts:25`](./backend/src/utils/generation.ts#L25)).
- **No actionable TODO/FIXME-family markers** were found in searched runtime source; `throw new Error` uses are predominantly explicit validation guards ([`creative-ir.ts:90`](./backend/src/core/creative-ir.ts#L90)).

# 8. Repository Reliability Assessment

| Question | Assessment | Evidence | Confidence Level | Verification Status |
|---|---|---|---|---|
| Can the project be maintained safely? | **Conditionally.** The implementation has focused contracts, persistence tests, route tests and explicit fallback provenance, but safe changes require restoring the current build/test environment first. Do not treat the historical pass as current. | Test script requires build ([`backend/package.json:8`](./backend/package.json#L8)); current run failed because `tsc` is absent; the source has explicit run/CreativeIR validation ([`agent-service.ts:120`](./backend/src/agent/agent-service.ts#L120), [`creative-ir.ts:90`](./backend/src/core/creative-ir.ts#L90)). | High | Current build/test Unverified |
| Which systems are fragile? | Provider-backed generation, filesystem recovery, browser/Chromium, and SaaS/usage state. | Provider config required ([`provider-adapters.ts:146`](./backend/src/gateway/provider-adapters.ts#L146)); run-store recovery behavior ([`agent-run-store.ts:57`](./backend/src/agent/agent-run-store.ts#L57)); Chromium strict launch ([`browser-service.ts:288`](./backend/src/browser/browser-service.ts#L288)); SaaS process-local state ([`saas-state.ts:74`](./backend/src/saas/saas-state.ts#L74)). | High | Source-traced; current runtime not exercised |
| Which systems appear stable? | Deterministic validation and guard logic appears comparatively stable: CreativeIR validation, provider budget bounds, bounded discovery/metabolism, and explicit fail-closed approval/browser boundaries. | [`creative-ir.ts:90`](./backend/src/core/creative-ir.ts#L90); [`llm-gateway.ts:571`](./backend/src/gateway/llm-gateway.ts#L571); [`discovery-engine.ts:71`](./backend/src/modules/discovery-engine.ts#L71); [`approval-integrity.ts:42`](./backend/src/agent/approval-integrity.ts#L42). | Medium/High | Static review plus historical tests; current execution Unverified |
| Which systems require verification before production use? | All live-provider paths, SaaS registration/tenant boundaries/usage, Browser Chromium in the target OS, agent-run persistence under filesystem errors, Electron runtime/package, and consequential action integrations. | SaaS status fields ([`saas-state.ts:144`](./backend/src/saas/saas-state.ts#L144)); browser launch requirements ([`browser-service.ts:288`](./backend/src/browser/browser-service.ts#L288)); missing executor ([`agent-service.ts:294`](./backend/src/agent/agent-service.ts#L294)); prior release blockers ([`FX_FINAL_REPORT.md:187`](./FX_FINAL_REPORT.md#L187)). | High | Explicitly unverified / unavailable in this run |

# 9. UPDATED AUDIT BASELINE

## Newly Verified Components

- **Repository/test inventory:** 27 active backend test files and 206 test declarations were found; the configured test script includes them all ([`backend/package.json:8`](./backend/package.json#L8)). This is static inventory, not a current pass.
- **Agent runtime reachability:** `/api/agent/run` calls `runAgent`, and its result is returned to the frontend panel ([`agent-route.ts:142`](./backend/src/agent/agent-route.ts#L142), [`AgentSaaSPanel.tsx:178`](./app/src/components/AgentSaaSPanel.tsx#L178)).
- **Main creative pipeline:** source traces Discovery → Metabolism → Entropy → Court → Script/Reviewer → CreativeIR in the agent service ([`agent-service.ts:495`](./backend/src/agent/agent-service.ts#L495)).
- **Browser UI/API path:** the browser route is mounted, the panel calls it, and attached research is passed into agent runs ([`index.ts:501`](./backend/src/index.ts#L501), [`BrowserAgentPanel.tsx:27`](./app/src/components/BrowserAgentPanel.tsx#L27), [`AgentSaaSPanel.tsx:178`](./app/src/components/AgentSaaSPanel.tsx#L178)).

## Newly Disconnected Components

- **Trend acquisition:** `getTrends` has no runtime caller, and the agent context does not supply `currentTrends` ([`trend-service.ts:436`](./backend/src/modules/trend-service.ts#L436), [`agent-service.ts:419`](./backend/src/agent/agent-service.ts#L419)).
- **Unused helpers:** `buildTrendVisualInjection` and `formatForMidjourney` have no source call sites ([`trend-service.ts:501`](./backend/src/modules/trend-service.ts#L501), [`visual-prompt-generator.ts:104`](./backend/src/modules/visual-prompt-generator.ts#L104)).
- **Legacy process placeholder:** `spawnAgent` has no caller and only starts `node --version`; legacy HTTP endpoint returns 410 ([`index.ts:97`](./backend/src/index.ts#L97), [`index.ts:337`](./backend/src/index.ts#L337)).

## Newly Identified Risks

- Current backend test command is blocked at TypeScript build because `tsc` is missing; no tests executed in Part 6.
- SaaS state is in-memory demo state; auth and billing report false while `ready` reports true ([`saas-state.ts:144`](./backend/src/saas/saas-state.ts#L144)).
- Usage attribution trusts caller-supplied tenant identifiers and uses a fixed estimate, with no verified quota/billing integration ([`agent-route.ts:184`](./backend/src/agent/agent-route.ts#L184), [`saas-state.ts:124`](./backend/src/saas/saas-state.ts#L124)).
- No consequential-action executor exists; action route is intentionally unavailable (501) ([`agent-service.ts:294`](./backend/src/agent/agent-service.ts#L294), [`agent-route.ts:100`](./backend/src/agent/agent-route.ts#L100)).
- Real-provider completion, current Chromium execution, Electron package/runtime and target filesystem recovery are not verified.

## Components Requiring Part 7 Assessment

- Rebuild and run the complete backend suite, then app typecheck/build and relevant focused browser tests; record exact commands/results.
- Exercise the current provider-backed Insight → Concept → Script path only with fresh explicit authorization and configured budget limits.
- Decide whether SaaS endpoints are retained as a clearly local demo or require tenant authentication, durable storage, plan/quota enforcement and real usage accounting before any deployment.
- Verify Browser Research on the intended OS/runtime with Chromium sandbox support; record fail-closed behavior if unavailable.
- Decide whether trend retrieval is to be wired into an explicit API/agent request or removed; verify its intended data-source/config contract before calling it dead product functionality.
- Confirm intended behavior for consequential actions; until an executor exists, preserve the current 501 fail-closed response.

# 10. AUDIT MEMORY SNAPSHOT

## Summary

Part 6 traced current source and test wiring without repeating Parts 1–5. Main agent subsystems are connected through the `/api/agent/run` path; static reachability is not proof of a successful live run. The current test/build attempt is blocked by missing `tsc`.

## Verified Findings

- 27 active test files / 206 test declarations are in the configured suite; current test execution did not start ([`backend/package.json:8`](./backend/package.json#L8)).
- Source call chain connects Discovery, Metabolism, Entropy, Court, Reviewer, Creative Memory and CreativeIR to the agent run API ([`agent-service.ts:490`](./backend/src/agent/agent-service.ts#L490)).
- Browser Research is connected from UI through API and can be attached to a subsequent agent run ([`BrowserAgentPanel.tsx:27`](./app/src/components/BrowserAgentPanel.tsx#L27), [`AgentSaaSPanel.tsx:178`](./app/src/components/AgentSaaSPanel.tsx#L178)).
- SaaS endpoints/UI exist, but source explicitly reports in-memory persistence and unavailable auth/billing ([`saas-state.ts:144`](./backend/src/saas/saas-state.ts#L144)).
- Agent action execution is absent and returns 501 rather than claiming success ([`agent-service.ts:294`](./backend/src/agent/agent-service.ts#L294), [`agent-route.ts:100`](./backend/src/agent/agent-route.ts#L100)).

## Unverified Findings

- Current backend test execution, current frontend build/typecheck, live provider completion, live Chromium research, Electron runtime/package and persistence under real filesystem faults.
- The prior October 28 report's 206-pass test result and Chromium/provider checks were not re-run; historical report claims remain historical ([`FX_FINAL_REPORT.md:171`](./FX_FINAL_REPORT.md#L171)).
- Full dead-code inventory beyond the named static-search candidates.

## New Risks

- SaaS is not suitable for real tenant identity, authorization, quotas, persistence or billing.
- Missing dependencies prevent current regression verification.
- Trend acquisition is not wired into the live agent context.
- The 512-token cap has previously caused a real-provider Insight truncation ([`llm-gateway.ts:577`](./backend/src/gateway/llm-gateway.ts#L577), [`FX_FINAL_REPORT.md:141`](./FX_FINAL_REPORT.md#L141)).

## Technical Debt

- High: SaaS demo state/tenant handling; no current runnable test baseline; no verified provider-backed complete pipeline.
- Medium: volatile memory and partial run recovery; browser runtime dependencies; missing consequential-action executor; usage estimate and attribution gaps.
- Low: unused trend/visual helpers and placeholder process code; stale Gemini-specific diagnostics in multi-provider paths.

## Dead Code Candidates

- `spawnAgent` and its registry ([`index.ts:94`](./backend/src/index.ts#L94)).
- Trend retrieval `getTrends` and its disconnected current-trend input path ([`trend-service.ts:436`](./backend/src/modules/trend-service.ts#L436), [`agent-service.ts:419`](./backend/src/agent/agent-service.ts#L419)).
- `buildTrendVisualInjection` ([`trend-service.ts:501`](./backend/src/modules/trend-service.ts#L501)).
- `formatForMidjourney` ([`visual-prompt-generator.ts:104`](./backend/src/modules/visual-prompt-generator.ts#L104)).

## Files Requiring Follow-Up

- [`backend/package.json`](./backend/package.json) and backend dependency state — restore `tsc`, run tests.
- [`backend/src/saas/saas-state.ts`](./backend/src/saas/saas-state.ts), [`backend/src/saas/saas-route.ts`](./backend/src/saas/saas-route.ts), [`backend/src/agent/agent-route.ts`](./backend/src/agent/agent-route.ts) — SaaS identity, persistence and usage contract.
- [`backend/src/gateway/llm-gateway.ts`](./backend/src/gateway/llm-gateway.ts), [`backend/src/gateway/provider-adapters.ts`](./backend/src/gateway/provider-adapters.ts) — current provider completion under bounded live configuration.
- [`backend/src/browser/browser-service.ts`](./backend/src/browser/browser-service.ts), [`backend/src/browser/browser-policy.ts`](./backend/src/browser/browser-policy.ts) — target-environment Chromium verification.
- [`backend/src/modules/trend-service.ts`](./backend/src/modules/trend-service.ts), [`backend/src/agent/agent-service.ts`](./backend/src/agent/agent-service.ts) — trend integration decision.
- [`backend/src/agent/agent-service.ts`](./backend/src/agent/agent-service.ts) and [`backend/src/agent/agent-route.ts`](./backend/src/agent/agent-route.ts) — action-executor boundary remains intentionally unavailable.

## Recommended Focus For Part 7

Start with restoring and executing the current regression baseline. Then resolve the high-impact deployment questions: SaaS scope, provider-backed full-run evidence, browser runtime support, and whether trend retrieval/action execution are required product paths. Do not use prior report evidence as a substitute for current execution.

## Current Audit State

Part 6 source trace complete. Test execution is blocked before test discovery by missing `tsc`; all runtime claims beyond static reachability remain explicitly marked above. Do not repeat Parts 1–5.

READY FOR PART 7

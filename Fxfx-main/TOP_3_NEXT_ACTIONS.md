# TextFX — Top 3 Next Actions

**Audit date:** 2026-12-06  
**Audited HEAD:** \`6c527e866596240e913f12447668b1feb81ed7d5\`

These are the three highest-value actions supported by the current repository evidence. They are recommendations only; none was executed in this audit. No new roadmap is proposed.

## Priority 1 — Establish a reproducible current backend test baseline

The current checkout was not test-verified. The repository root is a wrapper/assets directory; the actual npm project is \`Fxfx-main/\`. The backend test script compiles TypeScript before running tests. In addition, the current source tree is missing \`backend/tests/fixtures/key.pem\` and \`cert.pem\`, both directly read by the Increment22 loopback HTTPS tests.

**Required outcome:** install dependencies from the actual project directory using one deliberate package-manager/lockfile choice, account for the missing test-only PEM fixtures, then run the backend build and full \`npm test\` suite against the same recorded HEAD. Record exact exit codes and runner totals. Do not count historical reports as current evidence.

## Priority 2 — Verify one complete provider-backed creative run

The main differentiating user journey is the creative pipeline, but the latest recorded live attempts in the repository did not complete the full pipeline. The historical records describe failures during planning or Insight; Concept, Script, and final CreativeIR were not all produced. Current source adapters are Groq/OpenRouter, not the Gemini-only arrangement described by older increment documentation.

**Required outcome:** after a successful deterministic test baseline, verify a single complete Brief → Insight → Concept → Script / Agent → CreativeIR run on the current source with an explicitly selected, configured provider. Any live/paid call requires fresh user authorization, a stated provider/model, and explicit per-call/run cost limits. No provider call was made during this audit.

## Priority 3 — Verify the Browser Agent in its intended runtime

Browser routes, policy code, snapshots, evidence checks, and the frontend panel are present, but source presence does not prove that Chromium launches and extracts a page successfully in the target environment. The historical reports also document Chromium/system-library limitations.

**Required outcome:** run the Browser Agent with Chromium installed and sandboxing available; verify an allowed HTTPS read, rejected disallowed/private destination, snapshot restore/integrity behavior, and attachment to an Agent run. Keep all retrieved material explicitly unreviewed and do not treat it as claim approval.

---

**Release note:** SaaS remains an in-memory demo, and consequential action execution currently returns HTTP 501. Neither should be represented as production-ready capability. They are important product limitations, but the three priorities above address the immediate evidence gaps in the core creative workflow and its research path.

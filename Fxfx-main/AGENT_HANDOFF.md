# Agent Handoff — FX Backend

## Purpose and current architecture

FX is a creative-generation system. The backend is an Express/TypeScript service; its direct `/api/full-pipeline` route processes a brief through Insight, Concept, and Script. Provider calls go through the shared LLM gateway and configured adapters. A separate Agent workflow includes discovery and additional orchestration; do not conflate its outputs or gates with the direct pipeline.

Canonical context and `validateStrategicGrounding` are shared by the creative stages. Research references are carried as untrusted user data, not approved factual evidence. The gateway currently records operational/provider metadata including request/run identifiers, provider, model, task, and prompt version.

## Completed implementation

- Invalid or ungrounded generated content is rejected rather than silently converted into a successful Concept or Script.
- The gateway stops provider retries and candidate fallback on HTTP 429/503. Its bounded retry for other errors classified as transient remains.
- `InvalidProviderOutputError` provides code `PROVIDER_OUTPUT_INVALID` and HTTP 502 for invalid Concept output.
- Grounding rules cover the four targeted historical cases: financial returns/recurring benefits; delivery dishes and ordering features; transit routes, stops, and navigation; and community sponsorship, impact, and facilities. Positive metaphor cases are included.
- `/api/full-pipeline` checks `mainInsight` against the original canonical context before calling `mapConcept`. `mapConcept` validates its Concept before returning it; `writeScript` validates its Script before returning it.

Implementation references:

- [`backend/src/index.ts`](backend/src/index.ts) — HTTP routes and full-pipeline orchestration/boundary check.
- [`backend/src/gateway/llm-gateway.ts`](backend/src/gateway/llm-gateway.ts) — provider calls, bounded retry/routing behavior, and call provenance.
- [`backend/src/modules/canonical-context.ts`](backend/src/modules/canonical-context.ts) — canonical brief context and grounding rules.
- [`backend/src/modules/lateral-thinking-agent.ts`](backend/src/modules/lateral-thinking-agent.ts) and [`backend/src/modules/insight-generator.ts`](backend/src/modules/insight-generator.ts) — Insight generation.
- [`backend/src/modules/discovery-engine.ts`](backend/src/modules/discovery-engine.ts) — discovery candidate handling and grounding validation.
- [`backend/src/modules/concept-mapper.ts`](backend/src/modules/concept-mapper.ts) — Concept schema/language/grounding checks and typed invalid-output errors.
- [`backend/src/modules/script-writer.ts`](backend/src/modules/script-writer.ts) — Script schema/language/grounding checks.
- [`backend/src/utils/generation.ts`](backend/src/utils/generation.ts) — shared generation errors and parsing utilities.

## Verification actually run

From `backend/`, with `DOTENV_CONFIG_PATH` set to a nonexistent path so dotenv would not read `.env`:

```text
npm run build
```

Result: passed (TypeScript build).

```text
node --test tests/canonical-context.test.cjs tests/concept-response.test.cjs tests/discovery-lenses.test.cjs tests/full-pipeline-e2e.test.cjs tests/insight-visual-failure.test.cjs tests/lineage-denial.test.cjs tests/research-stage-context.test.cjs
```

Result: **72 tests; 72 passed, 0 failed**. The three Insight tests in `insight-visual-failure.test.cjs` now assert rejection of malformed analogy output, missing required fields without an automatic completion call, and ungrounded output without a fallback.

The focused run used local mocked provider responses; it did not call an external provider. The full backend test suite was not run in this handoff.

## Known limitations and unresolved issues

- Script narrative quality has not been evaluated; schema and grounding validation do not establish a meaningful narrative transformation.
- Creative quality has not been established for the current pipeline. The paired-baseline report at [`artifacts/calibration-10-briefs-20261206/paired-baseline-comparison.md`](artifacts/calibration-10-briefs-20261206/paired-baseline-comparison.md) says there are no usable current outputs paired to its ten baseline briefs and that baseline source revision is unknown.
- Gateway records prompt/provider/model/run metadata, but generated-result source-revision provenance is not established.
- Per-stage quality scores/reporting are not established by operational gateway metrics.
- The Insight E2E grounding case is rejected inside Insight synthesis before reaching the newly added route-level guard; add direct guard coverage only after a focused analysis.
- Error contracts differ by stage: invalid Concept output is typed HTTP 502, while current Insight and Script failure paths are not uniformly mapped to that type/status.
- Optional visual-prompt fallback behavior is distinct from accepting invalid generated creative output; do not remove or broaden it without evidence and scope.
- Worktree has pre-existing staged and unstaged changes, archives, and confirmed intentional deletions. Inspect status and explicit diffs before any later Git operation; never use `git add .`.

## Exact next task

Begin with **READ-ONLY analysis of `backend/src/modules/script-writer.ts` and its tests**. Trace input context, prompt, parsed output, validation, and error behavior. Do not edit during that analysis.

## Rules for the next agent

- No broad refactoring or unrelated scope.
- Do not reintroduce automatic fallback for invalid provider output.
- Do not weaken grounding validation.
- Do not claim tests passed without running the exact tests and recording their actual results.
- Do not call external providers or read `.env` unless separately authorized.
- Preserve all existing staged/unstaged user work and user files.

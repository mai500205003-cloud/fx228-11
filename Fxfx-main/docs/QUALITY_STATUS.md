# FX Quality Status

**Evidence snapshot:** 2026-12-14
**Scope:** Current repository source and focused deterministic tests; no live generation.

## Current status

| Area | Status | Evidence-based statement |
|---|---|---|
| Grounding coverage | Implemented with focused tests | Rules cover unsupported banking returns/recurring benefits (case 05), food delivery menu/order capabilities (07), transit routes/stops/navigation (08), and community sponsorship/impact/facilities (10). Positive metaphor cases exist. |
| Insight → Concept boundary | Implemented; direct guard coverage incomplete | `/api/full-pipeline` checks `insight.mainInsight` against the original `insight.canonicalContext` before `mapConcept`. The E2E ungrounded-Insight fixture currently fails earlier in Insight synthesis, so it does not isolate this route-level check. |
| Concept validation | Implemented | Required fields, language, and canonical grounding are checked. Invalid Concept output is wrapped in `InvalidProviderOutputError` (`PROVIDER_OUTPUT_INVALID`, HTTP 502). |
| Script validation | Implemented for structure/language/grounding; narrative quality not evaluated | Required Script fields and beats, language, and canonical grounding are checked. These checks do not prove story progression, emotional transformation, or a meaningful ending. |
| Script narrative quality | Not yet completed | No current structured evaluation of scene progression, transformation, pacing, or CTA quality is established by the focused tests. |
| Creative quality evaluation | Not yet started for the current pipeline | No valid paired old/current dataset is available in the checked-in paired-baseline report. Existing evaluation-related utilities are not themselves a quality result. |
| Generation provenance | Partial | Gateway call records and responses carry run/request IDs, provider, model, task, and prompt version where configured. A source revision bound to each generated result is not established. |
| Per-stage quality reporting | Not yet completed | Operational generation metadata is available; no verified per-stage creative-quality report is established. |
| Integration/regression verification | Focused suites verified; full suite pending | Build passed and the focused run reported 72/72 passing. The full backend suite was not run. |

## Verified implementation facts

- The canonical grounding validator is shared by Insight, Concept, and Script paths; this is not a second independent grounding system.
- Focused tests in `backend/tests/canonical-context.test.cjs` cover the four targeted case families and metaphor-positive cases.
- Concept and Script generation reject invalid required output or grounding instead of returning synthesized replacement artifacts.
- `/api/full-pipeline` performs an explicit `mainInsight` check before starting Concept generation.
- The gateway explicitly stops retry and candidate fallback for provider HTTP 429 and 503. The code still allows one retry for other failures classified as transient; provider selection/fallback is not globally disabled.
- `InvalidProviderOutputError` is used by Concept generation. Error typing/status is not uniform across all stages.
- The optional visual-prompt fallback is a separate behavior and remains represented in Insight code/tests.

These are implementation facts, not claims that a live provider run or production deployment was verified.

## Test evidence

Commands were run from `backend/`. `DOTENV_CONFIG_PATH` pointed to a nonexistent path to avoid loading `.env`.

```text
npm run build
```

**Result:** passed.

```text
node --test tests/canonical-context.test.cjs tests/concept-response.test.cjs tests/discovery-lenses.test.cjs tests/full-pipeline-e2e.test.cjs tests/insight-visual-failure.test.cjs tests/lineage-denial.test.cjs tests/research-stage-context.test.cjs
```

**Result:** 72 tests, 72 passed, 0 failed.

The three Insight regressions in `backend/tests/insight-visual-failure.test.cjs` now assert rejection of malformed analogy output, rejection of missing `creativeInsight` without a completion call, and rejection of ungrounded output rather than a fallback.

The tests use local fixtures/mocked provider boundaries. No external API or provider was called. The full backend `npm test` suite was not run.

## Historical observations and provenance limits

- [`../artifacts/calibration-10-briefs-20261206/paired-baseline-comparison.md`](../artifacts/calibration-10-briefs-20261206/paired-baseline-comparison.md) records that no usable current outputs were available for the same ten baseline briefs and that the baseline records do not identify a source-code commit.
- Therefore, historical output defects cannot be attributed to the current implementation, and no old-versus-current quality improvement, regression, score average, or stage attribution is claimed.
- Earlier audit and calibration documents are historical observations, not proof of current runtime behavior. Current source and the commands above are the evidence for this status.

## Remaining work

1. Begin with read-only analysis of `backend/src/modules/script-writer.ts` and its tests; assess narrative quality separately from schema/grounding correctness.
2. Add focused coverage that reaches the route-level Insight boundary rather than being rejected earlier in Insight synthesis.
3. Establish a reproducible creative-quality rubric and valid paired current outputs before making quality-improvement claims.
4. Bind source revision, prompt version, model/provider, and stage traceability to each generated result; add per-stage quality reporting separately from operational metrics.
5. Run broader deterministic integration/regression verification. No live provider call is implied or authorized by this status document.

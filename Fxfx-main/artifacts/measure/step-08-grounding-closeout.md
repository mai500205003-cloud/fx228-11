# Grounding closeout

## Changes made

- `backend/src/modules/canonical-context.ts`: expanded Arabic and English detection for unsupported claims, dishes, props, offers, and campaign terms; accounted for common Arabic conjunctions and inflected forms; retained local negation and brief-authorization checks.
- `backend/src/modules/insight-generator.ts`, `concept-mapper.ts`, `script-writer.ts`, `lateral-thinking-agent.ts`, and `discovery-engine.ts`: propagate canonical brief context through generation and discovery, and validate generated/fallback content against that context.
- `backend/tests/canonical-context.test.cjs`, `concept-response.test.cjs`, `discovery-lenses.test.cjs`, `insight-visual-failure.test.cjs`: focused grounding and fallback coverage.
- `backend/tests/lineage-denial.test.cjs`: replaced unbriefed clock/ticket details in lineage fixtures with facts from that fixture's brief.

## Verification

- `npm run build`: passed.
- Focused grounding tests: 28 passed, 0 failed.
- Lineage suite after fixture correction: 11 passed, 0 failed.
- Backend test selection after the fixture correction: 201 passed, 0 failed. The selection excluded test files matching `browser`, `frontend-product-flow`, `full-pipeline-e2e`, and `runtime-lifecycle`. It included backend tests of untrusted browser-reference data, but did not run browser automation or frontend tests.
- A wider exploratory run before the lineage fixture correction reported 214 passed and 12 failed out of 226. It included browser-integrated backend tests. Failures included legacy full-pipeline expectations (unsupported generated text was replaced; completion/fallback paths changed status or call counts) and three lifecycle child-process checks that observed `{code: null, signal: SIGTERM}` instead of a clean exit. The lineage fixture failure was subsequently corrected and its suite passed; the wider run was not repeated.
- No live provider request was made. Tests used local fixtures/stubs; `DOTENV_CONFIG_PATH` pointed to a nonexistent path for the run that imports the backend entry point. `.env` was not read.
- `git diff --check` passed with `cr-at-eol` enabled for the repository's CRLF files. Branch remains `measure/invention-audit`; tag `pre-measure` remains present. No commit or push was made.

## Calibration corpus

### Observed

- All 10 brief files contain a non-empty `brief` field, and all 10 have matching entries in `artifacts/measure/allowed-forbidden.json`; canonical contexts were constructed locally for all 10.
- The expected historical `gemini-3.5-flash-lite-run` output directory is absent from the project.
- `artifacts/calibration-10-briefs-20261206/post-grounding/` contains outputs only for briefs 01–03. Each has HTTP status 502 and no `insight`, `concept`, or `script` payload.

### Inference

- The rule set now detects the tested lexical categories, including the Arabic prop forms covered by the new regression case. The results do not establish semantic detection of every unsupported invention.
- A meaningful old-versus-new count across the 10 briefs and 30 stages cannot be produced from the files currently available.

### Not verified

- The requested local comparison against the historical generated outputs was not possible because those outputs are missing; the three available post-grounding records contain errors rather than generated stages.
- Regex and phrase-based checks cannot guarantee detection of arbitrary novel entities or semantic contradictions outside their vocabulary. No semantic model was used because external API calls were prohibited.

## Decision

**NO-GO for declaring grounding fully closed.** The build and selected non-browser backend suite pass, but the wider integration probe exposed unresolved behavior/test expectation differences, and the 10-brief detection measurement lacks its historical outputs. The implementation is hardened for the tested cases, not proven complete. A closure decision needs the missing historical stage outputs and resolution of the full-pipeline mismatches; any broader semantic guarantee remains outside lexical validation.

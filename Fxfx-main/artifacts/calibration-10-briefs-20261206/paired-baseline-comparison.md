# Paired Baseline Comparison — Evaluation Halted

## Decision

**No paired quality evaluation was performed.** The 10-brief baseline outputs exist, but there are no usable current outputs for those same briefs. Assigning scores, averages, improvement/regression counts, or stage attribution would require inventing evidence.

No generation, provider/API call, test run, or source/configuration change was made. No `.env` or secret was read.

## Pairing and version evidence

The baseline manifest identifies the run as the **10-Brief Calibration Sprint**, dated `2026-12-06`, with automatic provider selection, Groq/OpenRouter observed, and model `openai/gpt-oss-120b`. All ten baseline JSON files contain a brief, HTTP 200 / `pipelineStatus: complete`, and Insight, Concept, and Script payloads.

Brief identities were compared by exact `brief` string. The 12-character SHA-256 prefixes below are identity checks only, not quality scores:

| Brief | Baseline brief fingerprint | Current record | Current generated stages |
|---|---|---|---|
| 01 — Egypt juice FMCG | `8a737e026711` | `post-grounding/01-egypt-juice-fmcg.json` | None; HTTP 502 |
| 02 — Egypt restaurant | `4c635f06bc44` | `post-grounding/02-egypt-restaurant.json` | None; HTTP 502 |
| 03 — Egypt education | `ec4120c20ae2` | `post-grounding/03-egypt-education.json` | None; HTTP 502 |
| 04 — Egypt culture tourism | `e6da97d86345` | Missing | None |
| 05 — Gulf banking | `22a7e5cfa4ed` | Missing | None |
| 06 — Gulf real estate | `dafa9161ad9b` | Missing | None |
| 07 — Gulf food delivery | `9a3c6ae0d7df` | Missing | None |
| 08 — English public transit | `c05ed41034ce` | Missing | None |
| 09 — English outdoor apparel | `8b8b6aea6ab8` | Missing | None |
| 10 — English community food network | `fa1e6fa524c9` | Missing | None |

The three existing `post-grounding` records have the exact same brief strings as baseline briefs 01–03, but contain provider-error responses and no `response.insight`, `response.concept`, or `response.script`. Their run status records HTTP 402 / provider-unavailability failures and lists briefs 04–10 as unattempted.

The nearby `calibration-sprint-v1-20261206` and `sprint-a8.2-isolation-20261206` datasets were checked for exact brief-string matches; none matched these ten briefs. The calibration output records identify the date/provider/model setup but do not identify a source-code commit, so code-version provenance is not established by these artifacts.

## Missing data and consequences

- **Current usable outputs for briefs 01–03:** absent; existing records are HTTP 502 errors with no generated stages.
- **Current output files for briefs 04–10:** absent:
  - `post-grounding/04-egypt-culture-tourism.json`
  - `post-grounding/05-gulf-banking.json`
  - `post-grounding/06-gulf-real-estate.json`
  - `post-grounding/07-gulf-food-delivery.json`
  - `post-grounding/08-english-public-transit.json`
  - `post-grounding/09-english-outdoor-apparel.json`
  - `post-grounding/10-english-community-food-network.json`
- **Paired stage comparisons available:** 0 of 10 briefs; 0 of 30 current stages.
- **Scores, old/current averages, improved/unchanged/regressed counts, and responsible-stage conclusions:** not assigned because no usable pairs exist.

The baseline report records earlier grounding and creative-quality concerns, but they cannot be classified as improvements or regressions without current outputs. **Verdict: insufficient evidence to determine whether quality improved.**

## Files used as evidence

Baseline and manifest:

- `artifacts/calibration-10-briefs-20261206/01-egypt-juice-fmcg.json`
- `artifacts/calibration-10-briefs-20261206/02-egypt-restaurant.json`
- `artifacts/calibration-10-briefs-20261206/03-egypt-education.json`
- `artifacts/calibration-10-briefs-20261206/04-egypt-culture-tourism.json`
- `artifacts/calibration-10-briefs-20261206/05-gulf-banking.json`
- `artifacts/calibration-10-briefs-20261206/06-gulf-real-estate.json`
- `artifacts/calibration-10-briefs-20261206/07-gulf-food-delivery.json`
- `artifacts/calibration-10-briefs-20261206/08-english-public-transit.json`
- `artifacts/calibration-10-briefs-20261206/09-english-outdoor-apparel.json`
- `artifacts/calibration-10-briefs-20261206/10-english-community-food-network.json`
- `artifacts/calibration-10-briefs-20261206/evaluation-report.json`

Current attempt/status:

- `artifacts/calibration-10-briefs-20261206/post-grounding/01-egypt-juice-fmcg.json`
- `artifacts/calibration-10-briefs-20261206/post-grounding/02-egypt-restaurant.json`
- `artifacts/calibration-10-briefs-20261206/post-grounding/03-egypt-education.json`
- `artifacts/calibration-10-briefs-20261206/post-grounding/run-status.json`

Other candidate datasets checked for exact brief matches:

- `artifacts/calibration-sprint-v1-20261206/01-egypt-fmcg-blocked-attempt.json`
- `artifacts/calibration-sprint-v1-20261206/01-egypt-fmcg.json`
- `artifacts/calibration-sprint-v1-20261206/02-egypt-restaurant.json`
- `artifacts/calibration-sprint-v1-20261206/03-gulf-banking.json`
- `artifacts/calibration-sprint-v1-20261206/04-gulf-real-estate.json`
- `artifacts/calibration-sprint-v1-20261206/05-english-telecom.json`
- `artifacts/calibration-sprint-v1-20261206/06-english-cleaning-product-attempt1.json`
- `artifacts/calibration-sprint-v1-20261206/06-english-cleaning-product.json`
- `artifacts/calibration-sprint-v1-20261206/evaluation-sheet.json`
- `artifacts/sprint-a8.2-isolation-20261206/banking.json`
- `artifacts/sprint-a8.2-isolation-20261206/restaurant.json`
- `artifacts/sprint-a8.2-isolation-20261206/telecom.json`
- `artifacts/measure/step-08-grounding-closeout.md`

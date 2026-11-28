# AI Provider Setup

Groq is the only production generation provider. Its key is read only by the
backend from `GROQ_API_KEY`; provider status never returns the key itself.

## Credentials and model settings

Set `GROQ_API_KEY` in the backend process environment or Codespaces Secrets.
Never put credentials in frontend variables, source files, logs, or Git.
`backend/.env.example` contains non-secret defaults only.

| Setting | Default / behavior |
|---|---|
| `GROQ_MODEL` | `llama-3.3-70b-versatile` |
| `GROQ_MODELS` | Optional comma-separated allow-list of model IDs |
| `GROQ_MODEL_CANDIDATE_GENERATION` | Optional task-specific model |
| `GROQ_MODEL_CRITIQUE` | Optional task-specific model |
| `GROQ_MODEL_FINAL_ARTIFACT` | Optional task-specific model |
| `GROQ_MODEL_UTILITY` | Optional task-specific model |
| `AI_TEMPERATURE` | `0.8` (must be between 0 and 2) |
| `AI_MAX_OUTPUT_TOKENS` | `12288`, subject to per-task limits |
| `AI_PROVIDER_TIMEOUT_MS` | `30000` milliseconds |
| `AI_RUN_BUDGET_USD` | `10` process-local estimated run budget |
| `AI_CALL_BUDGET_USD` | `0.5` process-local estimated call budget |

When `GROQ_MODELS` is set, requested models must appear in that list. Otherwise,
the default, task-specific, and `GROQ_MODEL` values are accepted. Optional
`GROQ_INPUT_COST_USD_PER_1K` and `GROQ_OUTPUT_COST_USD_PER_1K` settings override
the estimated token rates. These estimates are not billing caps, and
accounting is not shared across backend processes.

The frontend preserves the `provider` and `model` request fields. `auto` and
`groq` both route to Groq; other provider IDs are rejected. There is no
cross-provider fallback or automatic retry, so missing credentials, timeout,
provider errors, and invalid responses fail explicitly.

## Local setup and validation

1. Copy `backend/.env.example` to a local `backend/.env` if needed, then set
   `GROQ_API_KEY`. Never commit `.env`.
2. Install dependencies and build from the project root:

   ```sh
   npm ci
   npm --workspace backend run build
   npm --workspace app run typecheck
   npm --workspace app run build
   ```

3. Use the application's provider/model selectors or call the backend API.
   `/api/key-status` distinguishes whether a key is configured from whether a
   real provider request has verified health. Call provenance identifies the
   provider and model that handled completed requests.

Automated gateway tests use controlled HTTP fixtures, not provider accounts.
They verify request construction, response parsing, and failure handling, but
do not prove live Groq availability.

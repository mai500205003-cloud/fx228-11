# AI Connectors

The backend has one production generation connector: Groq's
OpenAI-compatible chat-completions API. The default model is
`llama-3.3-70b-versatile`. A configured key is not evidence of a live
connection; health remains unverified until a real request succeeds.

## Credentials and model selection

Configure `GROQ_API_KEY` in the backend process environment or Codespaces
Secrets. Never put keys in frontend code, `VITE_*` variables, source files,
logs, or commits. The API reports key configuration separately from provider
health and never returns credential values.

The UI preserves its provider/model request fields and offers `auto` or `groq`;
both select Groq. The server advertises the allowed models from `GROQ_MODEL`,
`GROQ_MODELS`, and optional task-specific `GROQ_MODEL_*` settings. Unsupported
provider IDs and model selections fail before an upstream request.
See [`AI_PROVIDERS_SETUP.md`](./AI_PROVIDERS_SETUP.md) for all settings.

## Safety and operational limits

- Only `GROQ_API_KEY` is read for production generation.
- No OpenAI, Gemini, Vertex, xAI, or other provider adapter/fallback is used.
- Provider calls use bearer authentication, an abortable timeout, strict
  response validation, and safe error metadata. Requests are not silently
  retried or converted into canned output.
- Cost budgets are process-local estimates, not provider-side spending limits.

## Validation

Gateway tests use controlled HTTP fixtures to verify routing, authentication,
response parsing, errors, timeouts, and the absence of fallback. They do not
prove live provider availability. Browser research is a separate read-only
capability and does not use a model during retrieval.

# Local Patches on `pi-cliproxyapi-provider` (rebased onto `v0.17.2`)

1. **Inherit top-level `compat` for `openai-completions` models** (`src/types.ts`, `src/config.ts`, `src/registration.ts`, `src/runtime.ts`):
   - Pi core drops `models.json`'s `providers.<name>.compat` for extension-registered models (`applyModelsJson` runs before `applyExtension`, which replaces the model list).
   - `loadConfig()` now reads `providers.<providerName>.compat` from `~/.pi/agent/models.json` (with explicit `config.json` `compat` fields taking precedence).
   - `normalizeProviderModels()` merges `providerCompat` only onto models whose API is `undefined` or `"openai-completions"`, leaving `openai-responses` and `anthropic-messages` untouched.
2. **Derive `thinkingLevelMap` from `models.dev` `reasoning_options` for non-Anthropic models** (`src/model-capabilities.ts`):
   - When no explicit family rule or CPA `supported_reasoning_levels` sets `thinkingLevelMap`, derive it from `models.dev` `reasoning_options` so models such as `deepseek-v4.1-flash`, `glm-5.3`, `glm-5.3-flash`, `step-5`, and `gemini-4-neon` advertise only their supported thinking levels.
3. **Select `anthropic-messages` from CPA `owned_by`** (`src/model-api.ts`, `src/model-capabilities.ts`, `src/provider.ts`):
   - Upstream only matched `/^claude(?:-|$)/`, which downgraded Anthropic-routed aliases such as `gemini-4-neon-cc-format` (`owned_by: "anthropic"`) to `openai-completions`, dropping thinking signatures and causing HTTP 400 (`Function call is missing a thought_signature`).
   - `getModelApiOverride()` now maps both Claude models and `owned_by === "anthropic"` (case-insensitive, trimmed) to `"anthropic-messages"` (keeping the Codex `openai-responses` override); unmatched models return `undefined` and fall back to the provider default (`openai-completions`).
4. **TTL-based automatic startup refresh and 5s background timeout** (`src/catalog.ts`, `src/config.ts`, `extensions/index.ts`):
   - Pi skips startup network discovery for providers without `getDefaultModelId`, so `pi --list-models` and T3 Code stayed on stale cached snapshots until `/model` or `/cliproxyapi refresh` was run interactively.
   - `extensions/index.ts` now refreshes stale snapshots at startup (unless `PI_OFFLINE` is set): 5-minute TTL for CPA `/v1/models` and 24-hour TTL for `models.dev/api.json`, reading API keys via `resolveStartupApiKey()` (`config.apiKey`, `CLIPROXYAPI_API_KEY`, or `~/.pi/agent/auth.json`).
   - Raised default `backgroundTimeoutMs` in `src/catalog.ts` from `2000ms` to `5000ms` to avoid silent timeouts on ~1.3s cold requests.
5. **Disambiguate duplicate model display names by CPA `owned_by` source** (`src/provider.ts`):
   - When multiple CPA models resolve to the same base `models.dev` display name (ignoring trailing 4-digit release tags such as ` 1214`), append ` (${owned_by})` so multi-upstream channels (e.g. `mistral-bridge` vs `nbapi`) stay clearly distinguishable in pickers.
6. **Prefer `models.dev` metadata over CPA gateway placeholder limits and reasoning levels** (`src/provider.ts`, `src/model-capabilities.ts`):
   - Upstream `v0.17.x` lets CPA's `cpa-model-limits.json` and `supported_reasoning_levels` override `models.dev`, which downgraded bridge models (e.g. `deepseek-v4.1-flash-mistral` and `deepseek-v4-flash` to `128K/8.2K`) and altered `thinkingLevelMap` for `deepseek-v4.1-flash-nbapi`, `grok-4.7`, and `gemini-4-neon-cc-format`.
   - When a model matches `models.dev`, prefer `models.dev` `modalities.input`, `limit.context`, `limit.output`, `reasoning`, and `reasoning_options`; keep CPA limits and `supported_reasoning_levels` as fallbacks for unmatched models or missing fields.

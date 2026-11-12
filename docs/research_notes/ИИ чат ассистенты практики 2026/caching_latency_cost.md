# Prompt caching, latency and cost optimization for a tool-calling chat assistant (OpenRouter + deepseek/deepseek-v4.1-flash), 2025–2026

Research date: 2026-11-12. Stack assumed: Python FastAPI server, streaming, ~13 function tools, short system prompt, history appended at the end.

## 1. How does DeepSeek prefix (context) caching work, does it apply through OpenRouter, how to see hits, and what breaks them?

### Takeaway
DeepSeek caches automatically on disk with no code changes. A hit needs an exact full match of a persisted prefix unit. Hits cost about 2% of the miss price on DeepSeek's own API. Cache entries are cleared after hours to days of disuse, with no fixed TTL. Through OpenRouter, DeepSeek caching is automatic, reads are billed at 0.1x, and hits appear as `usage.prompt_tokens_details.cached_tokens`. The main risks are anything that changes the prefix (tools, system prompt, history) and OpenRouter sending a follow-up to a different provider.

### Cited Findings
- Context caching on disk is "enabled by default for all users"; every request builds a disk cache, and later requests with an overlapping prefix read that part from cache — [DeepSeek KV cache guide](https://api-docs.deepseek.com/guides/kv_cache)
- A hit requires a **full** match to a persisted "cache prefix unit". In the doc's example, "A + C" misses after "A + B" was cached. Prefixes are persisted at request boundaries (end of user input, end of model output), when a common prefix is detected across requests, and at fixed token intervals for long inputs/outputs — [DeepSeek KV cache guide](https://api-docs.deepseek.com/guides/kv_cache)
- Building the cache "takes seconds". Unused caches are cleared "usually within a few hours to a few days". No fixed TTL is given, caching is best-effort, and a 100% hit rate is not guaranteed — [DeepSeek KV cache guide](https://api-docs.deepseek.com/guides/kv_cache)
- DeepSeek usage fields: `prompt_cache_hit_tokens`, `prompt_cache_miss_tokens` — [DeepSeek KV cache guide](https://api-docs.deepseek.com/guides/kv_cache)
- The DeepSeek guide states **no minimum prefix/unit size** (unlike OpenAI 1024 tokens or Anthropic 512–4096) — [DeepSeek KV cache guide](https://api-docs.deepseek.com/guides/kv_cache); [OpenRouter prompt caching](https://openrouter.ai/docs/features/prompt-caching)
- DeepSeek first-party pricing for `deepseek-flash` (= DeepSeek-V4.1-Flash-1017), per 1M tokens, off-peak / peak: cache-hit input $0.003 / $0.006, cache-miss input $0.15 / $0.30, output $0.60 / $1.20. Peak hours are 01:00–04:00 and 06:00–10:00 UTC, Mon–Fri, excluding Chinese public holidays. Off-peak is half price. A hit is therefore 2% of the miss price — [DeepSeek pricing](https://api-docs.deepseek.com/quick_start/pricing)
- Artificial Analysis lists a "98%" cache discount and a $0.18/1M blended price (7:2:1 hit/input/output) for V4.1 Flash 1017 — [Artificial Analysis, V4.1 Flash 1017](https://artificialanalysis.ai/models/deepseek-v4-1-flash-1017)
- Model naming: use `deepseek-flash`. The legacy names `deepseek-v4-flash` and `deepseek-v4-flash-vision-exp` are served by V4.1-Flash-1017 and billed at Flash price. Context is 1M, and the page lists a 384K max output — [DeepSeek pricing](https://api-docs.deepseek.com/quick_start/pricing)
- On OpenRouter, DeepSeek caching is automatic. Cache writes cost the same as normal input, and cache reads cost 0.1x input — [OpenRouter prompt caching](https://openrouter.ai/docs/features/prompt-caching)
- Where OpenRouter shows cache usage: `usage.prompt_tokens_details.cached_tokens` (>0 = hit), `prompt_tokens_details.cache_write_tokens` (only for explicit-caching models with write pricing), `cache_discount` in the response body, the Activity page, and `/api/v1/generation` — [OpenRouter prompt caching](https://openrouter.ai/docs/features/prompt-caching); [OpenRouter usage accounting](https://openrouter.ai/docs/use-cases/usage-accounting)
- OpenRouter usage is always included, also when streaming. `usage: {include: true}` and `stream_options: {include_usage: true}` are deprecated and have no effect. Chat Completions usage also carries `cost`, `completion_tokens_details.reasoning_tokens` and `cost_details.upstream_inference_cost` — [OpenRouter usage accounting](https://openrouter.ai/docs/use-cases/usage-accounting)
- **Sticky routing** keeps follow-ups on the same provider so the cache stays warm:
  - It applies only when that provider's cache-read price is lower than its prompt price.
  - It expires after 60 minutes of inactivity.
  - The default key is a hash of the first system/developer message plus the first non-system message.
  - You can set `session_id` (body, or the `x-session-id` header; max 256 chars) to start stickiness from the first successful request.
  - It is **ignored when `provider.order` is set**.
  - If the sticky provider is down, OpenRouter falls back to the next-best one.

  — [OpenRouter prompt caching](https://openrouter.ai/docs/features/prompt-caching)
- Default load balancing weighs effective price (including the provider's real cache hit rate), throughput, TTFT, 429 rate, reliability and tool-call quality. "Follow-up requests stay on the same provider while its prompt cache is warm" — [OpenRouter provider routing](https://openrouter.ai/docs/features/provider-routing)
- Auto Exacto (on by default for tool requests on models with enough providers) "can deprioritize" the pinned provider mid-session. The docs suggest opting out for agent loops where cache hit rate matters most — [OpenRouter Auto Exacto docs](https://openrouter.ai/docs/guides/routing/auto-exacto) (via search summary; March 2026 launch blog: [OpenRouter blog](https://openrouter.ai/blog/announcements/auto-exacto/))
- General principle: put dynamic content later in the prompt to maximize the shared prefix for KV caching — [OpenAI latency optimization](https://developers.openai.com/api/docs/guides/latency-optimization). For Gemini, OpenRouter advises putting dynamic content in a later `user` message, not after a cached block in the system message — [OpenRouter prompt caching](https://openrouter.ai/docs/features/prompt-caching)

### Inferences
- The prefix order for this stack is tools → system prompt → history. Anything that changes earlier bytes invalidates everything after them. This follows from "full match of prefix unit". Things that cause misses:
  - reordering or editing tool schemas, or building the tool list from a dict/set with unstable order
  - a timestamp, request ID or per-user data inside the system prompt
  - rewriting, summarizing or trimming *early* history turns
  - non-deterministic JSON serialization (key order, whitespace) of tool definitions or tool results being re-sent

  Put per-request facts (current date, student context) in the latest user/system message near the end, not in the first system message. The default sticky key hashes the first system message, so a timestamp there also breaks stickiness.
- Through OpenRouter, the 0.1x read price is what OpenRouter documents for DeepSeek. The 2% DeepSeek first-party hit price is only realized if the request lands on DeepSeek's own endpoint. Other hosts set their own cache pricing, or may not cache at all.
- With a short system prompt plus 13 tools, the static prefix is probably a few thousand tokens. Per-request savings are small in dollars but compound across multi-call tool loops, where each follow-up re-sends the whole conversation.

### Gaps
- No documented minimum cacheable prefix, unit granularity or fixed TTL for DeepSeek. The docs only say "hours to days".
- **The fetched OpenRouter model page for `deepseek/deepseek-v4.1-flash` listed ~29 third-party providers (Morph, DeepInfra, Fireworks, Together, Google Vertex, etc.) and did not show DeepSeek first-party, nor cache-read prices per provider.** Whether DeepSeek itself is a provider for that slug, and which providers implement prefix caching, could not be confirmed. Check the live model page and the `cached_tokens` values in your own logs.
- The tool-reordering and timestamp effects above are inferred from the exact-prefix rule. No DeepSeek or OpenRouter doc lists them explicitly.

## 2. OpenRouter provider routing options and which matter for tool calling

### Takeaway
The key levers are:
- `provider.sort` (`"latency"`, `"throughput"` or `"price"`) or the `:nitro`/`:floor` suffixes
- `order` + `allow_fallbacks`
- `require_parameters: true`, so only providers that honor `tools`/`tool_choice`/`parallel_tool_calls`/`reasoning` are used
- `preferred_max_latency` / `preferred_min_throughput`

Setting `order` or `sort` disables OpenRouter's cache-aware default balancing and sticky routing. That trades cache hits for predictability.

### Cited Findings
- Provider object fields and defaults (all from [OpenRouter provider routing](https://openrouter.ai/docs/features/provider-routing)):
  - `order` (string[])
  - `allow_fallbacks` (default `true`)
  - `require_parameters` (default `false`)
  - `data_collection` (`"allow"` default / `"deny"`)
  - `zdr` (bool)
  - `only`, `ignore`
  - `quantizations`
  - `sort` (`"price"` | `"throughput"` | `"latency"`; the object form takes `by` and `partition`)
  - `preferred_min_throughput` (tok/s, number = p50, or {p50,p75,p90,p99})
  - `preferred_max_latency` (seconds, same shape)
  - `max_price` (hard ceiling)

  The preferred thresholds only deprioritize endpoints and never block a request. `max_price` is a hard limit.
- `:nitro` = sort by throughput and also makes priority-tier endpoints eligible. `:floor` = sort by price and also makes flex-tier endpoints eligible — [OpenRouter provider routing](https://openrouter.ai/docs/features/provider-routing)
- Default routing is bypassed when you set `sort`, use `:nitro`/`:floor`, set `order`, or use BYOK. If `only`/`ignore` leaves ≥2 providers, default routing picks among them — [OpenRouter provider routing](https://openrouter.ai/docs/features/provider-routing)
- With `tools`/`tool_choice`, OpenRouter makes a best-effort attempt to route to tool-capable providers. `tools` and `response_format` act as soft preferences even with `require_parameters: false`. If no provider supports them, they are silently ignored. `require_parameters: true` excludes non-supporting providers entirely. Setting `max_tokens` limits routing to providers that support that output length — [OpenRouter provider routing](https://openrouter.ai/docs/features/provider-routing)
- `tools` "must be included in every request", including the follow-up that carries tool results. `parallel_tool_calls` defaults to true for most models. `tool_choice` takes `"auto"` (default), `"none"` or a forced function. OpenRouter publishes a per-provider **Tool Call Error Rate** on each model's Performance tab — [OpenRouter tool calling](https://openrouter.ai/docs/features/tool-calling)
- Auto Exacto: ranks providers about every 5 minutes on throughput, tool-call telemetry and benchmarks. It is on by default for tool requests on models with enough providers. It is bypassed by `sort: "price"`, `:floor` or an account default of price sort. OpenRouter reports better tau-bench/tool-call success. The earlier hand-curated Exacto showed a 10–20% score increase on Tau2Bench/LiveMCPBench. Launch-time enrolled models named in the blog: GLM-4.7, GLM-5, DeepSeek V3.2, gpt-oss-120b — [OpenRouter Auto Exacto docs](https://openrouter.ai/docs/guides/routing/auto-exacto); [launch blog, Mar 2026](https://openrouter.ai/blog/announcements/auto-exacto/) (details via search summary, not full fetch)
- Provider prices for `deepseek/deepseek-v4.1-flash` on OpenRouter vary widely. Input/output per 1M ranges from Morph $0.022/$0.40 and DeepInfra $0.112/$0.336 up to $0.30/$1.20 at Vertex/Together/Fireworks/Baseten etc., and Venice has a $3/$12 tier — [OpenRouter model page](https://openrouter.ai/deepseek/deepseek-v4.1-flash)

### Inferences
- For a 13-tool agent, `require_parameters: true` is the safer default. Without it, a provider that ignores `tools` or `reasoning` can silently return a plain-text answer or still reason.
- The trade-off for latency is this. `sort: "latency"` or `order` with `allow_fallbacks: true` gives predictable TTFT but turns off sticky/cache-aware routing. Default routing plus a stable `session_id` per chat keeps cache hits and still weighs TTFT and tool quality. A reasonable path: start with default + `session_id` + `require_parameters`, measure TTFT and `cached_tokens`, then pin with `order` only if one provider clearly wins. Add `preferred_max_latency` as a soft guard.
- Very cheap providers may use quantized weights. `quantizations` can filter them, and Tool Call Error Rate should be checked before pinning.

### Gaps
- Which providers of `deepseek-v4.1-flash` support `parallel_tool_calls` and `reasoning` toggling individually was not visible. The model page lists the params at the model level only.
- No confirmation found that Auto Exacto is enabled for `deepseek-v4.1-flash` specifically.

## 3. Latency / throughput benchmarks; tool calling and reasoning mode for DeepSeek V4.1 Flash

### Takeaway
DeepSeek V4.1 Flash supports native tool calls, and OpenRouter lists `tools`, `tool_choice` and `parallel_tool_calls` for it. **Thinking mode is ON by default** (effort `high`), and that dominates latency. Artificial Analysis measures about 38–48 s time-to-first-*answer*-token for the reasoning ("Max") variant, versus about 0.3–2 s for the non-reasoning variant across hosts. For a chat assistant, disable thinking unless a task needs it.

### Cited Findings
- Release: V4.1-Flash launched 2026-09-10 under the API name `deepseek-flash`. It is MoE, 552B total / 16B active, 1M context, with native vision. KV cache was reduced to about 890 bytes/token, roughly 1/4 of V4-Flash. From 2026-09-14, V4-Pro requests were redirected to V4.1-Flash — [TechRepublic](https://www.techrepublic.com/article/news-deepseek-v4-1-flash/); [The Next Web](https://thenextweb.com/news/deepseek-v4-1-flash-launch-v4-pro-retired-price-cut); [Artificial Analysis](https://artificialanalysis.ai/models/deepseek-v4-1-flash). The 1017 update (2026-10-17) now serves `deepseek-flash` — [DeepSeek pricing](https://api-docs.deepseek.com/quick_start/pricing); [Artificial Analysis 1017](https://artificialanalysis.ai/models/deepseek-v4-1-flash-1017). Benchmark claims at launch were DeepSeek's own and not independently confirmed (news summaries).
- Feature support (first-party): JSON output, Tool Calls, Responses API, Anthropic API, Chat Prefix Completion (beta), Vision, concurrency limit 2,500. Both thinking and non-thinking modes are supported, with **thinking as the default** — [DeepSeek pricing](https://api-docs.deepseek.com/quick_start/pricing)
- OpenRouter supported params for `deepseek/deepseek-v4.1-flash` include `tools`, `tool_choice`, `parallel_tool_calls`, `reasoning`, `reasoning_effort`, `response_format`, `max_tokens`, `stream`, `seed` — [OpenRouter model page](https://openrouter.ai/deepseek/deepseek-v4.1-flash)
- DeepSeek thinking controls:
  - Default is thinking enabled, effort `high`.
  - Disable with `{"thinking": {"type": "disabled"}}` (OpenAI format, via `extra_body` in the SDK), or `{"reasoning": {"effort": "none"}}` (Anthropic format).
  - Effort values are `low`/`high`/`max`. minimal/low → low; medium/high/xhigh → high.
  - **With `tools`, you must pass back `reasoning_content` from all previous turns, or the API returns 400.**
  - In thinking mode, temperature, presence_penalty and frequency_penalty have no effect.

  — [DeepSeek thinking mode](https://api-docs.deepseek.com/guides/thinking_mode)
- OpenRouter reasoning controls:
  - `reasoning.effort`: `"max"|"xhigh"|"high"|"medium"|"low"|"minimal"|"none"`. `"none"` disables reasoning entirely.
  - `reasoning.max_tokens`
  - `reasoning.exclude`: still reasons and bills the tokens, but hides them.
  - Reasoning tokens count against `max_tokens`.
  - If a model's `reasoning.mandatory` is true, `effort: "none"` is rejected.
  - For tool loops on Chat Completions, pass `reasoning_details` back unmodified, in order.

  — [OpenRouter reasoning tokens](https://openrouter.ai/docs/use-cases/reasoning-tokens)
- Interleaved thinking between tool calls "increases token usage and latency" — [OpenRouter tool calling](https://openrouter.ai/docs/features/tool-calling)
- **Reasoning variant (Artificial Analysis):**
  - V4.1 Flash (Max, Sept): 209 tok/s output, **38.25 s** time to first answer token (median across providers), input $0.29 / output $1.20 — [AA V4.1 Flash](https://artificialanalysis.ai/models/deepseek-v4-1-flash)
  - V4.1 Flash 1017 (Max): **153 tok/s**, **47.81 s** TTFAT on DeepSeek API, against a 20.36 s median for comparable open-weight models. Intelligence Index 33 vs median 23. It used 174M output tokens on the index run vs a 104M median, so it is verbose. $0.60 per index task — [AA V4.1 Flash 1017](https://artificialanalysis.ai/models/deepseek-v4-1-flash-1017)
- **Non-reasoning variant (Artificial Analysis, Sept V4.1 Flash, marked deprecated):** TTFAT by provider: Baseten FAST 0.28 s, DigitalOcean 0.57 s, Crusoe 0.75–0.79 s, Modal 0.91–0.94 s, CoreWeave 0.96 s, Fireworks 1.26 s, Scaleway 2.09 s, Bitdeer 8.88 s. No output-speed data was shown — [AA V4.1 Flash non-reasoning providers](https://artificialanalysis.ai/models/deepseek-v4-1-flash-non-reasoning/providers). A search snippet also cited LithosAI at 0.84–0.95 s (not seen on the fetched page). Older V4 Flash non-reasoning: Makora ~0.7 s, DeepSeek first-party ~1.2 s, CoreWeave ~1.5–2.3 s — [AA V4 Flash non-reasoning providers](https://artificialanalysis.ai/models/deepseek-v4-flash-non-reasoning/providers) (search snippets, multiple snapshots)
- **Comparators (Artificial Analysis, 5-day rolling, 2026):**
  - Claude 4.5 Haiku (non-reasoning): TTFT 1.17 s, 96 tok/s, $1.00/$5.00, cache hit $0.10.
  - Gemini 3.5 Flash (minimal): TTFT 3.15 s, 140 tok/s, $1.50/$9.00, cache hit $0.15.

  — [AA Gemini 3.5 Flash minimal vs Haiku 4.5](https://artificialanalysis.ai/models/comparisons/gemini-3-5-flash-minimal-vs-claude-4-5-haiku). This is **contradicted** by other AA snapshots in search snippets that show Gemini 3.5 Flash (minimal) at 0.87–1.05 s, GPT-5.4 mini (medium) at 6.52 s, GPT-5 mini (medium) at about 13.8–16.7 s, and Gemini 3.6 Flash (high) at about 15.7–17.3 s — [AA comparisons (search results)](https://artificialanalysis.ai/models/comparisons/gemini-3-5-flash-minimal-vs-gpt-5-4-mini-medium). Figures move between snapshots.

### Inferences
- In thinking mode the 38–48 s first-answer-token time is unusable for interactive chat. Non-thinking is around 1 s on good hosts, comparable to Haiku 4.5 non-reasoning and at a fraction of the price.
- Disable reasoning on OpenRouter with `reasoning: {effort: "none"}` (or `enabled: false`) plus `require_parameters: true`. Otherwise a provider that ignores the param may reason anyway.
- If thinking is ever enabled with tools, the server must persist and replay `reasoning_content`/`reasoning_details` for every prior turn. That grows input tokens and couples the history format to reasoning, which is one more reason to keep it off for the chat path.
- Reasoning-mode TTFT figures from AA count time to first *answer* token, so streaming visible "thinking" would show something earlier. But tokens are still billed.

### Gaps
- No AA non-reasoning metrics found for the **1017** release specifically. The numbers above are for the September V4.1 Flash non-reasoning variant (deprecated) and for V4 Flash.
- No OpenRouter-specific TTFT/throughput values were retrievable. The Performance tab is live data. Measure it with your own streaming requests.
- Not confirmed whether any OpenRouter host marks `reasoning.mandatory` for this model.
- Parallel tool call support is listed at the model level. Per-provider behavior is unverified.

## 4. Latency techniques for agent loops

### Takeaway
Output tokens and round trips dominate latency. Input size matters much less. The highest-impact moves for this stack:
- reasoning off
- fewer model calls: do deterministic work in code, and allow parallel tool calls
- stream immediately, with a progress indicator
- terse outputs
- a warm, reused HTTP client
- a stable prefix for caching

### Cited Findings
- OpenAI's seven principles: process tokens faster (smaller model), generate fewer tokens, use fewer input tokens, make fewer requests, parallelize, make users wait less (streaming), and don't default to an LLM — [OpenAI latency optimization](https://developers.openai.com/api/docs/guides/latency-optimization)
- "Cutting 50% of output tokens may cut ~50% of latency", but cutting 50% of the prompt "may improve latency by only 1–5%" — [OpenAI latency optimization](https://developers.openai.com/api/docs/guides/latency-optimization)
- Make fewer requests by combining sequential steps into one prompt with named JSON fields. Parallelize independent steps, and use speculative execution for likely outcomes — [OpenAI latency optimization](https://developers.openai.com/api/docs/guides/latency-optimization)
- Streaming cuts perceived wait to about a second or less. Show progress through steps — [OpenAI latency optimization](https://developers.openai.com/api/docs/guides/latency-optimization)
- Hard-code highly constrained outputs (confirmations, refusals). Use bespoke UI for metrics and reports, and classical caching/hash maps where possible — [OpenAI latency optimization](https://developers.openai.com/api/docs/guides/latency-optimization)
- Worked example: merge two sequential prompts, move classification to a smaller fine-tuned model, run reasoning in parallel with retrieval, shorten JSON field names — [OpenAI latency optimization](https://developers.openai.com/api/docs/guides/latency-optimization)
- `parallel_tool_calls` (default true on most models) lets the model request several tools in one turn — [OpenRouter tool calling](https://openrouter.ai/docs/features/tool-calling)
- Tool-design advice: clear names, detailed descriptions, `enum` for constrained values, `additionalProperties: false`, tools that chain well, and error messages that help the model retry — [OpenRouter tool calling](https://openrouter.ai/docs/features/tool-calling)

### Inferences
- Each tool round trip costs one full model call: TTFT plus the generation of the tool-call JSON. If the server can tell from intent that tool X is needed, or tool results are deterministic, it can run them before or between model calls and make **one** explanation call. This also matches BYTAN's "deterministic services decide; the LLM explains" rule.
- Execute parallel tool calls concurrently (`asyncio.gather`) in FastAPI. Otherwise the parallelism the model offered is lost.
- Early acknowledgement: send an immediate "working…" event, or stream tool-progress events over the WebSocket before the final model call. That cuts perceived latency without changing the real latency.
- Model routing (a small model for intent, a larger one for the explanation) only pays off if the small call is much faster than the main model's non-reasoning TTFT (about 1 s). With V4.1 Flash non-reasoning already this fast and cheap, an extra classifier call likely *adds* latency. A rules/regex intent shortcut is cheaper.
- Reuse one `httpx.AsyncClient` / OpenAI SDK client per process, with keep-alive and HTTP/2 where supported. This avoids a TLS handshake per call. General HTTP practice; no 2025–2026 source fetched.
- Response/semantic caching is **unsafe for personalized data**: eligibility, timetable or recommendation answers depend on the student's own record and the live section data. A semantic cache keyed on question text could serve one student's answer to another, or serve stale seat or section data. It is safe only for generic, non-personal FAQ-style answers keyed on normalized text plus a data version, or at the deterministic tool layer, keyed per student and data snapshot.

### Gaps
- No Anthropic/Vercel/LangChain agent-latency posts were fetched within the tool budget. The guidance above is primarily OpenAI's guide plus OpenRouter docs.
- No quantitative source was found for the latency benefit of HTTP connection reuse against OpenRouter.

## 5. Cost control: token budgets, history truncation, max_tokens

### Takeaway
Input tokens are cheap when cached, at $0.003–0.006/1M on DeepSeek first-party or 0.1x via OpenRouter. Output and reasoning tokens drive cost: $0.60–1.20/1M at DeepSeek, and up to $1.20 at OpenRouter hosts. So:
- disable reasoning
- cap `max_tokens`
- keep answers terse
- truncate history from the **end-stable side**: drop the oldest turns in large blocks rather than rewriting the prefix every turn, which would destroy cache hits

### Cited Findings
- Pricing asymmetry for `deepseek-flash`: cache hit $0.003/$0.006, miss $0.15/$0.30, output $0.60/$1.20 per 1M (off-peak/peak) — [DeepSeek pricing](https://api-docs.deepseek.com/quick_start/pricing)
- V4.1 Flash 1017 is verbose in reasoning mode: 174M output tokens on the AA index run vs a 104M median, costing $0.60 per index task — [AA V4.1 Flash 1017](https://artificialanalysis.ai/models/deepseek-v4-1-flash-1017)
- Reasoning tokens count against `max_tokens`, so a small budget can leave no room for visible output. `exclude: true` still bills reasoning tokens — [OpenRouter reasoning tokens](https://openrouter.ai/docs/use-cases/reasoning-tokens)
- `max_tokens` limits routing to providers that support that output length. `max_price` is a hard per-request price ceiling — [OpenRouter provider routing](https://openrouter.ai/docs/features/provider-routing)
- Use `max_tokens`/stop tokens and request brevity. Shorten structured-output field names — [OpenAI latency optimization](https://developers.openai.com/api/docs/guides/latency-optimization)
- Per-request `cost` and `cost_details.upstream_inference_cost` are returned in usage, which allows per-chat cost accounting without extra calls — [OpenRouter usage accounting](https://openrouter.ai/docs/use-cases/usage-accounting)
- `:floor` / `sort: "price"` routes to the cheapest provider, but it bypasses Auto Exacto tool-quality ordering — [OpenRouter provider routing](https://openrouter.ai/docs/features/provider-routing); [Auto Exacto docs](https://openrouter.ai/docs/guides/routing/auto-exacto)

### Inferences
- Truncating history every turn with a sliding window shifts the prefix and turns cached input into misses. On DeepSeek pricing a miss costs 50x a hit, so naive sliding windows can raise cost even as token count falls. Better options:
  - append-only history until a threshold, then truncate or summarize once, accepting one miss
  - keep tool results compact (IDs plus short summaries) so history grows slowly
- Log `prompt_tokens`, `cached_tokens`, `completion_tokens`, `reasoning_tokens` and `cost` per call. A cached ratio near 0 on follow-up turns signals a prefix-instability bug or provider hopping.
- A sensible `max_tokens` for chat answers with reasoning off is in the hundreds to low thousands. With reasoning on, the cap must include the reasoning budget.

### Gaps
- No published study found quantifying answer-quality impact of history truncation for tool-calling assistants in 2025–2026.
- Whether OpenRouter's `cost` reflects DeepSeek's off-peak discount when routed to DeepSeek first-party was not verified.

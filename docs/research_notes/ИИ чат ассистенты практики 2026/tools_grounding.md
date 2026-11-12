# Tool-calling reliability, structured outputs and grounding for a rule-based assistant (BYTAN, deepseek/deepseek-v4.1-flash via OpenRouter)

Research date: 2026-11-12. Fewer than 15 tool calls. Sources are vendor docs, one Anthropic engineering post, OWASP, two arXiv papers, and some third-party aggregators. The aggregators are marked as such.

## 1. Tool design: naming, descriptions, schemas, tool count, result shape, error messages

### Takeaway
Build a few task-shaped tools, not one tool per endpoint. Give them distinct purposes, unambiguous parameter names and enum-constrained arguments, and stay under about 20 tools. Return compact, human-readable results, and return errors that say what to fix. Nobody publishes a standard `ok / insufficient_data / error` envelope, but that shape follows directly from the "actionable errors" and "meaningful context" advice.

### Cited Findings
- Anthropic (Sep 11, 2025): don't just wrap API endpoints. Build a few tools for high-impact workflows, and merge related operations (e.g. `list_users` + `list_events` + `create_event` → `schedule_event`; prefer `get_customer_context` over separate lookups). — [Anthropic, Writing effective tools for agents](https://www.anthropic.com/engineering/writing-tools-for-agents)
- Anthropic: avoid overlapping tools, because each tool needs "a clear, distinct purpose". Namespace related tools with a shared prefix (`asana_search`, `asana_projects_search`), and test prefix vs suffix with your own model because results vary. — [Anthropic](https://www.anthropic.com/engineering/writing-tools-for-agents)
- Anthropic: return human-readable fields (names, types) instead of UUIDs or MIME types. Resolving identifiers to natural language, or using 0-indexed IDs, reduced hallucinations in retrieval tasks. A `response_format` enum (concise/detailed) lets the agent choose verbosity. — [Anthropic](https://www.anthropic.com/engineering/writing-tools-for-agents)
- Anthropic: add pagination, filtering and truncation with sensible defaults. Claude Code caps tool responses at 25,000 tokens by default. When you truncate, tell the agent how to narrow the query. — [Anthropic](https://www.anthropic.com/engineering/writing-tools-for-agents)
- Anthropic: make error messages actionable. Say what to fix and give a correctly formatted example, not opaque codes or tracebacks. — [Anthropic](https://www.anthropic.com/engineering/writing-tools-for-agents)
- Anthropic: write descriptions as if briefing a new hire, and use unambiguous parameter names (`user_id`, not `user`). Small description edits have large effects: a search tool kept appending "2025" to queries until its description was fixed. — [Anthropic](https://www.anthropic.com/engineering/writing-tools-for-agents)
- Anthropic: evaluate with realistic multi-call tasks that have verifiable outcomes. Track accuracy, runtime, number of tool calls, tokens and tool errors, read transcripts, and keep a held-out set. — [Anthropic](https://www.anthropic.com/engineering/writing-tools-for-agents)
- OpenAI: the "intern test" (could a person use the function correctly from the description alone?). Use enums and object structure to make invalid states unrepresentable. Don't ask the model for values your code already has. Merge functions that always run in sequence. — [OpenAI function calling guide](https://developers.openai.com/api/docs/guides/function-calling)
- OpenAI: aim for fewer than 20 functions available at the start of a turn, and test different counts. Tool definitions count against context and are billed as input tokens. Use the system prompt to say when to call each function and when not to. — [OpenAI](https://developers.openai.com/api/docs/guides/function-calling)
- OpenAI: few-shot examples fix recurring failures but may hurt performance on reasoning models. — [OpenAI](https://developers.openai.com/api/docs/guides/function-calling)

### Inferences
- For BYTAN this suggests roughly 5–8 workflow tools, such as `check_eligibility(course_code)`, `explain_lock(course_code)`, `find_conflicts(section_ids)`, `build_timetable(constraints)` and `recommend_courses(...)`. The student's ID and term come from the server session, never from the model ("offload known values").
- A consistent result envelope `{status: "ok"|"insufficient_data"|"error", data, missing: [...], hint}` is the natural way to apply the "actionable error" and "tell the agent how to narrow" advice. Use `hint` to name the next valid call or the data the student must provide.
- Return course codes plus titles (human-readable), not internal DB IDs, to reduce the chance the model invents or swaps IDs.

### Gaps
- I found no published benchmark comparing envelope formats (status codes vs exceptions) for tool results. The envelope is an engineering inference, not a measured result.
- I found no DeepSeek-specific guidance on the optimal tool count.

## 2. Reliability: strict schemas, validation and retry, tool_choice, round limits, parallel calls; DeepSeek and OpenRouter specifics

### Takeaway
Strict schema mode exists both in OpenAI's API and in DeepSeek's own API (Beta, `https://api.deepseek.com/beta`). OpenRouter's tool-calling docs do not document a `strict` passthrough. Through OpenRouter, treat arguments as untrusted: validate them server-side (Pydantic), feed validation errors back as a tool result, limit retries and rounds, and force or restrict tools with `tool_choice`. Pin providers, because tool-call error rates differ by provider.

### Cited Findings
- OpenAI strict mode: every object needs `additionalProperties: false`, every property must be in `required`, and an optional field is expressed as `["string","null"]`. A noncompliant schema with `strict: true` is rejected. Chat Completions defaults to non-strict. — [OpenAI](https://developers.openai.com/api/docs/guides/function-calling)
- OpenAI `tool_choice`: `auto` (default; zero, one or many calls), `required` (one or more), a forced specific function, `none`, and `allowed_tools`. `allowed_tools` restricts the callable subset without changing the tool list, which keeps prompt caching working. — [OpenAI](https://developers.openai.com/api/docs/guides/function-calling)
- OpenAI: `parallel_tool_calls: false` guarantees zero or one call per turn. For fine-tuned models, strict mode is disabled when several functions are called in one turn. `gpt-4.1-nano-2025-04-14` can emit duplicate parallel calls, so OpenAI recommends disabling parallel calls for it. — [OpenAI](https://developers.openai.com/api/docs/guides/function-calling)
- DeepSeek strict mode (Beta): set `base_url="https://api.deepseek.com/beta"` and `"strict": true` on every function. The server validates the schema and errors on unsupported features. It works in thinking and non-thinking mode. Supported: object (all properties required, `additionalProperties: false`), string (`pattern`, `format` email/hostname/ipv4/ipv6/uuid; **no** `minLength`/`maxLength`), number/integer (`minimum`/`maximum`/`multipleOf`…), array (**no** `minItems`/`maxItems`), enum, anyOf, `$ref`/`$def`. — [DeepSeek API docs, Tool Calls](https://api-docs.deepseek.com/guides/tool_calls)
- DeepSeek docs: the examples write `$def` (the JSON Schema standard is `$defs`), and the docs don't say whether unsupported keywords error or are silently ignored. The page doesn't cover `tool_choice` or parallel calls. Tool use in thinking mode is supported from V3.2 onward. — [DeepSeek API docs](https://api-docs.deepseek.com/guides/tool_calls) (spelling ambiguity noted by me on reading; verify against the live API)
- Third-party guide (independent, "not affiliated with DeepSeek", last reviewed Nov 7, 2026): DeepSeek's reference warns that function arguments may contain invalid JSON or undefined parameters. The guide recommends buffering streamed argument fragments and parsing only after the call completes. It maps the API alias `deepseek-flash` to DeepSeek-V4.1-Flash-1017. It publishes no measured reliability numbers. — [en.chat-deep.ai](https://en.chat-deep.ai/docs/deepseek-tool-calls/)
- A web search summary mentioned a third-party July 2026 live test in which a valid Beta strict request returned HTTP 200 with truncated arguments. **Unverified**: the page I fetched contained no such test. — [search result, chat-deep.ai](https://chat-deep.ai/docs/deepseek-tool-calls/)
- OpenRouter: `tools` must be sent on every request, including the one carrying tool results. `tool_choice` accepts `auto`/`none`/a forced function. `parallel_tool_calls` defaults to true and `false` serializes calls. OpenRouter tracks a per-provider **"Tool Call Error Rate"** (model Performance tab), which drives "Auto Exacto" provider ordering for tool-calling requests. — [OpenRouter tool calling docs](https://openrouter.ai/docs/guides/features/tool-calling)
- OpenRouter: when continuing after tool calls, pass back all output items in order. Some providers require the reasoning and assistant items as context when sending tool results. Interleaved thinking raises tokens and latency. — [OpenRouter](https://openrouter.ai/docs/guides/features/tool-calling)
- The OpenRouter tool-calling page does not describe a `strict` flag or `require_parameters`. — [OpenRouter](https://openrouter.ai/docs/guides/features/tool-calling)
- OpenRouter's `deepseek/deepseek-v4.1-flash` page lists `tools`, `tool_choice`, `parallel_tool_calls`, `reasoning`, `reasoning_effort` and `response_format` as accepted. No `structured_outputs` parameter is listed. It shows many providers (29 names), with prices from $0.022/$0.40 to $3/$12 per M tokens. — [OpenRouter model page](https://openrouter.ai/deepseek/deepseek-v4.1-flash)
- **Conflict on model metadata:** a search snippet of the OpenRouter listing says the model was released Sep 10, 2026, with a 1,048,576-token context, $0.30/$1.20 per M, and 1–3 providers. The fetched page showed 29 providers and no release date. LLM Reference says DeepSeek replaced it on its own API with "V4.1 Flash 1017" on Oct 17, 2026. — [OpenRouter](https://openrouter.ai/models/deepseek/deepseek-v4.1-flash); [LLM Reference](https://www.llmreference.com/model/deepseek-v4.1-flash)

### Inferences
- Through OpenRouter, BYTAN cannot count on DeepSeek's Beta strict mode, because that is a DeepSeek-endpoint feature and OpenRouter docs don't document a passthrough. Server-side Pydantic validation of every tool argument is the main guarantee. On failure, return `{status:"error", hint:"course_code must match ^[A-Z]{2,4} ?\\d{3}$, e.g. INF 451"}` as the tool result, and allow at most 1–2 repair attempts.
- Pin a provider (OpenRouter provider routing) or rely on Auto Exacto. With 29 heterogeneous hosts, quantization and template differences between providers are a plausible source of malformed calls (not measured here).
- `parallel_tool_calls: false` plus a hard cap of about 4–6 rounds per user turn is a cheap determinism win for a domain where calls are sequential (eligibility → conflicts → timetable).
- Use `tool_choice` forcing on turns where the router already knows the intent (e.g. "build my timetable" → force `build_timetable`). This removes a model decision entirely.
- Express length and count limits (course-code length, max sections) in `pattern`/`enum` or in server validation, because DeepSeek strict mode doesn't support `minLength`/`maxItems`.
- If reasoning mode is on, keep `reasoning_content` and assistant items in the history when sending tool results, or some providers will break.

### Gaps
- No primary-source reliability numbers (malformed-argument rate, tool-call error rate) for deepseek-v4.1-flash. The OpenRouter Performance tab value wasn't visible in the fetch.
- Unconfirmed whether OpenRouter forwards `strict: true` to DeepSeek or other providers for this model.
- Unconfirmed whether `tool_choice: "required"` or forced functions are honored by every provider hosting this model.
- The model identity is unclear: the Sep 2026 weights vs DeepSeek's own Oct 17 "1017" update. Different OpenRouter providers may serve different snapshots.

## 3. Grounding: every factual claim must come from a tool result

### Takeaway
The strongest control is architectural. Render the facts (eligibility, conflicts, timetable, scores) in UI cards straight from tool data, and let the model write only short explanatory text. Then add a cheap deterministic post-check: every course code, number or time in the text must appear in this turn's tool results. Otherwise fall back to a template. LLM-judge or NLI checks add latency and the same-model loop problem.

### Cited Findings
- OWASP LLM01:2025 mitigations include defining and validating output formats with deterministic code, requesting source citations, and evaluating responses for groundedness and relevance. — [OWASP LLM01:2025](https://genai.owasp.org/llmrisk/llm01-prompt-injection/)
- Practitioner write-up (anecdotal): reject any response that contains a numeric claim not supported by tool data, regenerate with stricter instructions, and after two failures fall back to a template built from the structured data. Embedding-similarity checks catch attribute claims. — [DEV Community, production booking system](https://dev.to/adamo_software/how-we-reduced-llm-hallucination-to-under-1-in-a-production-booking-system-24ce) (vendor blog; the "<1%" figure is unverified)
- Sentence-level support checks use NLI entailment or an LLM judge with constrained rubrics. Using the same LLM to generate and verify forms a closed loop, so cross-model or external checks are preferable. — [tianpan.co, Hallucination detection pipeline (Apr 2026)](https://tianpan.co/blog/2026-04-10-hallucination-detection-pipeline-production)
- A mean groundedness score (e.g. 0.92) can hide a much higher per-claim hallucination rate, so measure at claim level. — [GMI Cloud blog](https://www.gmicloud.ai/en/blog/reducing-hallucination-in-production-llm-apps-grounding-citations-and-faithfulness-scoring) (vendor; its meta-analysis claim is unverified)
- Artificial Analysis (Jul 31, 2026): DeepSeek V4 Flash 0731 has an AA-Omniscience hallucination rate of 84% (down from about 96%) and 37% accuracy. That means it usually answers rather than abstains when it lacks knowledge. — [Artificial Analysis](https://artificialanalysis.ai/articles/deepseek-v4-flash-0731-scores-50-on-the-artificial-analysis-intelligence-index-10-points-above-previous-deepseek-v4-flash) (this is the V4 Flash 0731 snapshot, **not** V4.1 Flash)
- Anthropic: resolving IDs to readable names reduced hallucinations in retrieval tasks. — [Anthropic](https://www.anthropic.com/engineering/writing-tools-for-agents)

### Inferences
- A high parametric hallucination tendency in the Flash family (AA-Omniscience) means BYTAN should never let the model answer course facts from memory. With `insufficient_data`, the model must say what is missing (e.g. "transcript not imported") instead of guessing.
- Latency trade-off. A regex/set-membership check of course codes, credits, times and section IDs against the turn's tool payloads costs milliseconds. An NLI or LLM-judge pass adds a full model round trip, likely hundreds of ms to seconds (not measured here). Use the deterministic check on every turn, and the judge only in offline evals.
- Answer template: verdict first (from data), then "why" composed from the tool's `reasons[]` codes, then the next step. The model paraphrases reason codes but never adds new ones.
- With streaming (BYTAN streams over WebSocket), a post-check can only veto after the fact. Either stream the explanation and replace it on failure, or buffer short explanations.

### Gaps
- No peer-reviewed, 2025–2026 measured comparison of post-hoc claim checking vs UI-card rendering was found. The evidence is practitioner blogs.
- No hallucination or faithfulness numbers specific to deepseek-v4.1-flash.

## 4. Prompt injection and data boundaries when tool results carry external text

### Takeaway
Course titles and descriptions scraped from the SDU portal are untrusted data that enters the model through tool results (indirect injection). Because BYTAN's tools are read-only and the deterministic services decide, the impact is bounded to misleading text. Keep it that way: no write tools, label external text as data, minimize free text in tool results, and validate outputs in code.

### Cited Findings
- OWASP LLM01:2025: indirect prompt injection happens when an LLM takes input from external sources such as websites or files. Mitigations: constrain model behavior, define and validate output formats, filter input and output, least privilege (handle extended functions in code), human approval for high-risk actions, segregate and label external content, adversarial testing. — [OWASP](https://genai.owasp.org/llmrisk/llm01-prompt-injection/)
- "Design Patterns for Securing LLM Agents against Prompt Injections" (arXiv 2506.08837, June 2025; authors from Google, Microsoft, IBM, ETH Zurich, EPFL and others) proposes six patterns: action-selector, plan-then-execute, LLM map-reduce, dual LLM, code-then-execute and context-minimization. Plan-then-execute fixes the set of tool calls before reading untrusted data, but injected content can still change the call *arguments*. — [arXiv 2506.08837](https://arxiv.org/pdf/2506.08837); [Simon Willison summary](https://simonwillison.net/2025/Jun/13/prompt-injection-design-patterns/)

### Inferences
- BYTAN largely matches the "action-selector" and "context-minimization" patterns already: read-only tools, decisions in code, and invariant 6 (no live-portal registration). The remaining risk is that injected course text sways the explanation or the next tool's arguments, e.g. a fake course code. Server-side validation of arguments against the catalog closes the second.
- Return descriptions only when explicitly asked, wrap them in a labeled field (`"untrusted_description": ...`), and strip or escape markup. Never put student identifiers into prompts (also a CLAUDE.md §11 rule).

### Gaps
- No published injection incidents specific to course-catalog or university assistants were found.

## 5. Evidence and benchmarks: BFCL, τ-bench, cheap models, DeepSeek positions

### Takeaway
Benchmarks show that even strong models are inconsistent across repeated trials of policy-following tool tasks (τ-bench pass^k). Third-party numbers for DeepSeek V4 Flash conflict wildly. I found no verified BFCL or τ²-bench figure for deepseek-v4.1-flash, so BYTAN needs its own eval set.

### Cited Findings
- τ-bench (arXiv 2406.12045, June 2024, **older**): simulates user-agent conversations with domain API tools and policy rules, and judges success by the final DB state against the goal state. GPT-4o succeeds on <50% of tasks, and pass^8 is <25% in retail. The paper introduces pass^k for reliability across repeated trials. — [arXiv 2406.12045](https://arxiv.org/abs/2406.12045)
- BFCL (third-party mirror, data version 20260808/20260922): DeepSeek-V3.2-Exp (Prompt+Thinking) ranks #14 at 56.73 overall, and DeepSeek-V3.2-Exp (FC) ranks #19 at 54.12. Claude-Opus-4-5 (FC) is on top. — [Datalearner BFCL mirror](https://www.datalearner.com/en/leaderboards/external/berkeley-fc). The official board is [gorilla.cs.berkeley.edu/leaderboard](https://gorilla.cs.berkeley.edu/leaderboard); the cached copy reached was from Dec 2025. **No V4 or V4.1 entry was verified.** An aggregator lists "DeepSeekV4P" at 70.6%, but the page was garbled. — [benchmarklist](https://benchmarklist.com/benchmarks/bfcl_v4/)
- τ²-bench, DeepSeek V4 Flash: BenchLM (citing Artificial Analysis) gives 95.6% (High) and 95% (Max). modelgrep gives 31.1%. The sources conflict, probably because of different setups or domains. — [BenchLM τ²-bench](https://benchlm.ai/benchmarks/tau2-bench); [modelgrep](https://modelgrep.com/best/tool-calling/deepseek)
- Artificial Analysis (Jul 31, 2026), DeepSeek V4 Flash 0731: τ³-Bench Banking 31% (+8), Terminal-Bench 2.1 79% (+17), GDPval-AA Elo 1559, price $0.14/$0.28 per M tokens with cache hit at $0.0028/M. — [Artificial Analysis](https://artificialanalysis.ai/articles/deepseek-v4-flash-0731-scores-50-on-the-artificial-analysis-intelligence-index-10-points-above-previous-deepseek-v4-flash)

### Inferences
- A τ² telecom/retail score near 95% next to τ³ Banking at 31% suggests policy-heavy, multi-step domains are still hard for this model family. BYTAN's design, where deterministic services decide, is the right hedge.
- Measure pass^k on BYTAN's own scenarios (e.g. 20 registration questions × 5 runs), not single-run accuracy. τ-bench shows single-run success overstates consistency.

### Gaps
- **Nothing verified for deepseek-v4.1-flash specifically** on BFCL, τ-bench/τ²/τ³, or tool-call error rate. All DeepSeek figures above are for V3.2-Exp, V4 Flash or V4 Flash 0731.
- The official BFCL V4 leaderboard couldn't be read live, so the rankings come from a mirror.
- Benchmark harnesses usually call DeepSeek's own API. Results via arbitrary OpenRouter providers may differ.

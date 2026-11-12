# Context engineering and conversation memory for production LLM chat assistants (2025–2026)

Scope: what goes into the model's context each turn, for a domain assistant (SDU course registration) whose model calls deterministic tools (eligibility, timetable build, conflict detection) and whose chat accumulates state (timetable variants, saved plan, preferences, earlier tool results). Research date: 2026-11-12. Older (pre-2025) material is flagged.

## 1. What is "context engineering" (Anthropic, LangChain, Manus, Cognition)?

### Takeaway
All four sources describe the same discipline: each model call gets a deliberately chosen, minimal, high-signal set of tokens rather than "all history". The main tools are structured state outside the window, just-in-time retrieval through tools, compaction, and isolation. Long raw history is treated as a cost and a liability, not a free asset.

### Cited Findings
- Anthropic (Sep 29, 2025) defines context engineering as curating and maintaining "the optimal set of tokens" during inference, re-done on every model call. Its guiding principle: find the smallest set of high-signal tokens that maximizes the chance of the desired outcome — [Anthropic, Effective context engineering for AI agents](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents)
- Anthropic introduces the "attention budget": every token spends finite attention, because transformers have n² pairwise token relationships and training data contains fewer long sequences. "Context rot" means recall degrades gradually as the window fills; there is no hard cliff — [Anthropic](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents)
- System prompts should sit at the "right altitude", between brittle hard-coded if/else logic and vague guidance. Organize them with XML tags or Markdown headers. Start minimal on the best model, then add instructions only for observed failures. Prefer a few diverse canonical examples to long lists of edge-case rules — [Anthropic](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents)
- Tools should be self-contained, robust to errors, clearly scoped with minimal overlap, and token-efficient in output. "Bloated tool sets" are named as a common failure. The test: if a human engineer cannot say which tool to use, the agent cannot either — [Anthropic](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents)
- Just-in-time retrieval: keep lightweight references (IDs, paths, stored queries) and load data at runtime through tools. The hybrid approach loads some data up front for speed (as Claude Code does with CLAUDE.md) and explores the rest on demand — [Anthropic](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents)
- Long-horizon techniques: compaction (summarize near the limit; tune for recall first, then precision), tool-result clearing (the "lightest" form of compaction), structured note-taking (persistent notes outside the window), and sub-agents that return condensed 1,000–2,000-token summaries. Compaction fits long back-and-forth conversations; notes fit milestone work; sub-agents fit parallel research — [Anthropic](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents)
- LangChain (Jul 2, 2025) frames the context window as the LLM's "RAM" and groups strategies as **Write** (scratchpads, memories), **Select** (pull in memories, tools, knowledge), **Compress** (summarize, trim) and **Isolate** (sub-agents, sandboxes, state). Under Isolate: "A schema can store tool outputs in fields the LLM doesn't see every turn" — [LangChain, Context engineering for agents](https://www.langchain.com/blog/context-engineering-for-agents)
- LangChain repeats Drew Breunig's four failure modes: context **poisoning** (a hallucination enters the context), **distraction** (context overwhelms training), **confusion** (superfluous context changes the answer), **clash** (parts of the context disagree) — [LangChain](https://www.langchain.com/blog/context-engineering-for-agents)
- Claude Code auto-compacts after 95% of the context window is used (as reported by LangChain, Jul 2025) — [LangChain](https://www.langchain.com/blog/context-engineering-for-agents)
- Manus (Jul 18, 2025) treats KV-cache hit rate as the single most important production metric. Its average input:output token ratio is about 100:1, and cached vs uncached Claude Sonnet input then cost $0.30 vs $3 per MTok (10x) — [Manus, Context Engineering for AI Agents](https://manus.im/blog/Context-Engineering-for-AI-Agents-Lessons-from-Building-Manus)
- Manus lessons: keep the prefix stable (a second-precision timestamp at the top of the system prompt kills the cache); make context append-only with deterministic serialization (JSON key order); mask tools with logits or a state machine instead of adding or removing them mid-task; make compression restorable (drop content, keep the URL or path); recite goals in a todo.md so the plan stays in recent attention (about 50 tool calls per task); keep failed actions and errors in context so the model can adapt; add controlled variation to avoid few-shot "ruts" — [Manus](https://manus.im/blog/Context-Engineering-for-AI-Agents-Lessons-from-Building-Manus)
- Cognition (Jun 12, 2025): "Share context, and share full agent traces, not just individual messages". Its argument is that actions carry implicit decisions, and conflicting decisions produce bad results. For long histories, Cognition uses a separate (fine-tuned) LLM to compress actions and conversation into key details, events and decisions, and calls this "hard to get right" — [Cognition, Don't Build Multi-Agents](https://cognition.com/blog/dont-build-multi-agents)

### Inferences
- For BYTAN, the consensus maps to one rule: domain truth (eligibility, conflicts, built timetables) lives in server state and deterministic services, and the model sees a compact, server-rendered view of it plus a short recent-message window. This matches CLAUDE.md invariant 3 ("deterministic services decide; the LLM explains").
- Cognition's "single agent, shared context" view supports keeping BYTAN as one assistant loop with tools, not a multi-agent system.

### Gaps
- No primary source gives a quantified "optimal" system-prompt length for a chat assistant; the guidance is qualitative.

## 2. Multi-turn state patterns: state summary, tool-result clearing, compaction, windows, UI question cards

### Takeaway
Production practice combines (a) a full history stored server-side, (b) a per-turn context that is trimmed or compacted, (c) old tool results cleared once they have been used, and (d) durable structured state (notes, a todo list, schema fields) re-injected near the end of the context. Both Anthropic and OpenAI now ship server-side compaction and clearing primitives; a small server can do the same by hand.

### Cited Findings
- Anthropic tool-result clearing (`clear_tool_uses_20250919`, beta header `context-management-2025-06-27`): when the prompt exceeds `trigger` (default 100,000 input tokens), the oldest tool results are replaced with a placeholder, and the most recent `keep` (default 3) tool use/result pairs stay. `clear_at_least` sets a minimum number of tokens to clear, so a cache miss is worth it. `exclude_tools` protects named tools. `clear_tool_inputs` also removes the call parameters. The client keeps the full unmodified history; clearing happens server-side — [Claude docs, Context editing](https://platform.claude.com/docs/en/build-with-claude/context-editing)
- Clearing invalidates the cached prefix at the clearing point, so you pay a cache write each time; `clear_at_least` exists to offset this. The docs' token-count example drops 70,000 original tokens to 25,000 — [Claude docs, Context editing](https://platform.claude.com/docs/en/build-with-claude/context-editing)
- Paired with the memory tool, Claude gets an automatic warning to save important information before tool results are cleared. The docs say server-side compaction is the primary strategy for most cases and context editing gives finer control — [Claude docs, Context editing](https://platform.claude.com/docs/en/build-with-claude/context-editing)
- OpenAI Responses API: either replay history manually (append prior `output` items; for reasoning models, replay the full output unchanged), chain turns with `previous_response_id`, or use the Conversations API (a durable conversation object that stores messages, tool calls and tool outputs). `previous_response_id` does not reduce cost: all prior input tokens are billed. Responses are stored for 30 days by default (`store: false` disables this); conversation objects have no 30-day TTL. For long conversations, use compaction, either server-side via `context_management` / `compact_threshold` or with the `/responses/compact` endpoint — [OpenAI docs, Conversation state](https://developers.openai.com/api/docs/guides/conversation-state)
- LangGraph separates short-term memory (thread-scoped state persisted by a checkpointer) from long-term memory (a cross-thread store). It recommends trimming or summarizing history before it overflows and removing stale content — [LangChain docs, Memory concepts](https://docs.langchain.com/oss/python/concepts/memory)
- Structured state that the LLM does not see every turn is one of LangChain's "Isolate" patterns — [LangChain blog](https://www.langchain.com/blog/context-engineering-for-agents)
- Manus recitation: rewriting a todo list at the end of the context keeps goals in recent attention and reduces "lost-in-the-middle" drift — [Manus](https://manus.im/blog/Context-Engineering-for-AI-Agents-Lessons-from-Building-Manus)
- Manus: keep errors in context, and make compression restorable by dropping bulky content while keeping a handle (URL or path) the agent can re-fetch — [Manus](https://manus.im/blog/Context-Engineering-for-AI-Agents-Lessons-from-Building-Manus)
- Anthropic's "Programmatic Tool Calling" example shows the payoff of returning derived results instead of raw data: about 1 KB of results reached the context instead of about 200 KB of raw expense data, and average tokens fell from 43,588 to 27,297 (−37%) on complex research tasks (Nov 24, 2025) — [Anthropic, Advanced tool use](https://www.anthropic.com/engineering/advanced-tool-use)
- Multi-turn degradation: Laban et al. (arXiv May 2025, ICLR 2026) found that top LLMs average a 39% drop across six generation tasks when an instruction is spread over turns (about 65% vs 90% single-turn). The loss is mostly unreliability (+112%) rather than aptitude (−16%). Models commit to early assumptions and "get lost" without recovering, and agent-style recaps and lower temperature did not fix it. An early v1 caption said −35% — [Laban et al., LLMs Get Lost In Multi-Turn Conversation](https://arxiv.org/abs/2505.06120)

### Inferences (implementable in a small Python server)
- **Per-turn context assembly** (one function, deterministic):
  ```python
  def build_context(chat, user_msg):
      return [
          {"role": "system", "content": STATIC_SYSTEM_PROMPT},          # stable, cacheable
          *recent_messages(chat, budget_tokens=6000),                    # sliding window by tokens, newest kept
          {"role": "system", "content": render_state(chat.state)},     # volatile, near the end
          {"role": "user", "content": user_msg},
      ]
  ```
  `render_state` emits a compact, deterministic block (sorted keys, stable ordering), for example:
  ```
  <state as_of="turn 14">
  term: 2026-Spring | saved_plan: variant B (5 courses, 17 ECTS, 0 conflicts)
  variants: A(conflict: CSS 301 x INF 451 Tue 10:00) B(ok) C(ok, Fri free)
  preferences: no_classes=Fri; avoid_before=09:00; max_credits=18
  pending_question: card#q7 "Keep Friday free?" -> answered: yes
  locked_courses: CSS 401 (prereq CSS 301 not passed)
  </state>
  ```
  This is the "recitation" pattern (Manus) with server-owned truth (LangChain "state" isolation). The block is regenerated from the DB each turn, so it cannot drift the way a summary can.
- **Tool results:** keep the raw result only for the current turn plus the last N (Anthropic default `keep=3`). Replace older ones with a one-line placeholder carrying a handle, for example `[timetable variant B built: 0 conflicts — id=tt_42; call get_timetable(tt_42) for detail]`. This is restorable compression (Manus) plus just-in-time retrieval (Anthropic). Do not clear error results that explain why a course is locked unless the state block already carries that fact.
- **Sliding window by token budget**, not by message count: walk messages newest-to-oldest, add until the budget is reached, and never split a tool_call/tool_result pair. Only when total history exceeds a threshold, summarize the dropped prefix once and store the summary (compaction). Because the server state block holds the facts that matter, the summary can be short (decisions and user intent only).
- **UI question cards:** record the answer as a normal user turn in history (for example `"[answer to q7 'Keep Friday free?']: yes"`) **and** write it into structured state (preferences or the decision log). The history entry keeps the dialogue coherent; the state entry survives trimming. This follows from the LangGraph short/long split and the "state not in raw history" pattern; it is an inference, not a vendor-documented pattern.
- Given the Laban et al. result, BYTAN should re-state the consolidated requirements (the state block) every turn instead of relying on the model to integrate constraints scattered over many turns.

### Gaps
- No vendor documents a canonical format for representing answers to structured UI question cards in history; the recommendation above is an inference.
- No measured A/B result was found that compares an injected state block with raw history for task accuracy in chat assistants specifically.

## 3. Long-term / user memory: patterns, when it pays off, risks

### Takeaway
Long-term memory (profile facts, preferences) is a separate store that is selectively injected. It is worth it when facts recur across sessions and are cheap to verify. It brings real risks: stale facts, wrong memory selection, persistent prompt-injection ("memory poisoning"), and privacy accumulation. Mitigations are provenance, user visibility, expiry and scoped namespaces.

### Cited Findings
- LangGraph memory types: **semantic** (facts, stored as a profile or a collection), **episodic** (past experiences used as few-shot examples), **procedural** (instructions/prompt). A **profile** is one continuously updated JSON document: unified, but updates become error-prone as it grows. A **collection** is many small documents: higher recall, but harder update/delete, and models may over-insert. Writing on the **hot path** is immediate and visible but adds latency; **background** writing removes latency but needs a trigger policy. Use namespaces such as `(user_id, app_context)` — [LangChain docs, Memory](https://docs.langchain.com/oss/python/concepts/memory)
- Anthropic memory tool (`memory_20250818`, stable): client-side; Claude issues view/create/str_replace/insert/delete/rename on `/memories`, and the app maps it to its own storage (per-user dir or DB keys). Security guidance: strip sensitive data before writing, cap file sizes, periodically delete files that have not been accessed in a long time, and validate every path against traversal (`../`, URL-encoded) — [Claude docs, Memory tool](https://platform.claude.com/docs/en/agents-and-tools/tool-use/memory-tool)
- Memory selection can go wrong: Simon Willison reported ChatGPT pulling his location from memory into an unrelated image request (as cited by LangChain) — [LangChain blog](https://www.langchain.com/blog/context-engineering-for-agents)
- Memory poisoning: persistent memory is a long-term attack surface across future conversations ("sleeper" memory poisoning, ICML 2026) — [Hidden in Memory, ICML 2026](https://icml.cc/virtual/2026/67842). A 2026 survey says single-session prompt-injection defenses do not cover persistence, and calls for storage-time provenance, versioning and policy-aware retention — [Survey on Long-Term Memory Security in LLM Agents (arXiv 2604.16548)](https://arxiv.org/pdf/2604.16548)
- Reported ChatGPT incidents: a crafted link made ChatGPT write attacker-supplied instructions into saved memory, and the fix reportedly took months (secondary press source) — [WebProNews](https://www.webpronews.com/a-single-hyperlink-broke-chatgpts-memory-and-openai-took-months-to-fix-it/)
- Mem0 (vendor blog) claims LLM-based detectors miss 66% of poisoned memory entries and that MINJA needs only normal user access. **Secondary/vendor claims, not verified against the papers** — [Mem0 blog](https://mem0.ai/blog/ai-memory-security-best-practices)
- Privacy (2024, older): most users studied did not know long-term memory existed, and aggregating individually harmless memories can expose sensitive information — [Ghost of the past, arXiv 2410.14931](https://arxiv.org/pdf/2410.14931)

### Inferences
- For BYTAN, most "memory" is **already structured domain data** (saved plan, preferences, passed courses), so it belongs in DB tables owned by the app and rendered into the state block, not in free-text model-written memory. Model-written memory adds poisoning and staleness risk with little benefit here.
- If preferences are learned from chat, use a small typed profile (for example `free_days`, `earliest_start`, `max_credits`) written by deterministic code from confirmed UI answers. Show it to the user and let them edit or clear it. Attach `updated_at` and the term; expire or re-confirm preferences at the start of a new registration term (stale-memory guard).
- Never let tool outputs or SDU-portal text write into memory directly (provenance: only user-confirmed values).

### Gaps
- No controlled study found that quantifies the accuracy gain from long-term user memory in a narrow domain assistant.
- MINJA and "66% missed" figures were not checked against primary papers.

## 4. Placement for caching: stable prefix first, volatile state last

### Takeaway
All major providers cache exact prefixes, so the order must be static tools → static system prompt → append-only history → volatile state and the new user message last. A dynamic state block placed at the end costs only its own tokens uncached; placed at the top, it invalidates everything after it on every turn.

### Cited Findings
- Anthropic: the cache prefix order is `tools` → `system` → `messages`; a change at one level invalidates that level and every level after it. Changing tool definitions invalidates everything. Up to 4 breakpoints; automatic caching moves the breakpoint to the last cacheable block. Reads look back up to 20 blocks. Place the breakpoint "on the last block that is identical across requests"; a timestamp in a cached block means no hits. On supported models, appending a `{"role":"system"}` message mid-conversation avoids invalidating the cache. Pricing: 5-minute write 1.25x, 1-hour write 2x, read 0.1x (0.05x on Opus/Sonnet 5.5). Minimum cacheable length is 512–4,096 tokens depending on model. Default TTL is 5 minutes, refreshed on read — [Claude docs, Prompt caching](https://platform.claude.com/docs/en/build-with-claude/prompt-caching)
- OpenAI: put stable content (instructions, tool definitions, reference material) first and dynamic content (timestamps, user-specific details) at the end. Append messages rather than rewriting earlier turns, because summarization, compaction or truncation can reset cache reuse. Minimum is 1,024 tokens (GPT-5.6+). Cached input can be discounted up to 95%; on GPT-5.6+, reads cost 0.1x and writes cost 1.25x (30 min) or 2.5x (12 h) — [OpenAI docs, Prompt caching](https://developers.openai.com/api/docs/guides/prompt-caching)
- OpenRouter/DeepSeek (relevant: BYTAN's redesign uses OpenRouter with a DeepSeek model by default): DeepSeek caching is automatic, reads cost 0.1x input and writes cost the normal input price. OpenRouter keeps requests sticky to the caching provider (sessions expire after 60 minutes idle). Pass `session_id` (body or `x-session-id`) in multi-turn workflows. Cached tokens are reported in `usage.prompt_tokens_details.cached_tokens` — [OpenRouter docs, Prompt caching](https://openrouter.ai/docs/guides/best-practices/prompt-caching)
- Manus: deterministic serialization (stable JSON key order), an append-only context, and no tool add/remove mid-task (mask instead) to keep the KV-cache valid — [Manus](https://manus.im/blog/Context-Engineering-for-AI-Agents-Lessons-from-Building-Manus)

### Inferences
- Trade-off: a regenerated state block of, say, 300–800 tokens placed **after** the history costs those tokens at full price every turn, but keeps the whole prefix (system + tools + history) cacheable. Placing it in the system prompt would make every turn a full cache miss. Prefer the tail position. An alternative with a similar cost profile is a trailing system message.
- Compaction or tool-result clearing breaks the cache once at the edit point. So do it rarely and in big steps (Anthropic's `clear_at_least` idea): for example, compact only when history exceeds a threshold, then remain append-only until the next threshold.
- Concrete checks for a small server: `json.dumps(state, sort_keys=True, ensure_ascii=False)`; no `datetime.now()` in the system prompt (put the date in the tail block if it is needed); a fixed tool list per deployment; log `cached_tokens` per request to verify hit rates.

### Gaps
- No source quantifies the hit-rate loss from a tail-placed dynamic block versus alternatives; the reasoning above follows from prefix-matching semantics.
- DeepSeek's minimum cacheable length and TTL were not confirmed in a primary DeepSeek source in this pass.

## 5. Measured effects: context rot, lost in the middle, too many tools

### Takeaway
Degradation with longer inputs is consistent across models and grows with distractors and semantic (non-literal) matching. Focused ~300-token prompts beat ~113k-token full histories on a conversational-memory benchmark. Tool-selection accuracy drops as tool catalogs grow; vendor guidance starts deferring or searching tools at about 10+ tools, keeping 3–5 always loaded.

### Cited Findings
- Chroma "Context Rot" (Jul 14, 2025): 18 LLMs (Anthropic, OpenAI, Google, Alibaba). Performance degraded with input length in every experiment; lower needle-question similarity accelerated the decline; one distractor reduced accuracy and four compounded it; shuffled haystacks beat logically structured ones across all 18 models. On LongMemEval (306 prompts), all models did significantly better with focused prompts (~300 tokens) than with full prompts (~113k tokens) — [Chroma, Context Rot](https://www.trychroma.com/research/context-rot)
- NoLiMa (Feb 2025, ICML 2025): 13 LLMs claiming ≥128K context. At 32K tokens, 11 of 13 fall below 50% of their short-context baseline; GPT-4o drops from 99.3% to 69.7%. The degradation appears when the question and the relevant text share no literal words, and reasoning/CoT does not fix it — [NoLiMa, arXiv 2502.05167](https://arxiv.org/abs/2502.05167)
- "Lost in the Middle" (Liu et al., 2023/TACL 2024, **older than 2025**): accuracy is U-shaped by position, highest when relevant info is at the start or end of the context and lowest in the middle — [Liu et al., arXiv 2307.03172](https://arxiv.org/abs/2307.03172)
- Multi-turn: average 39% drop when information is sharded across turns — [Laban et al., arXiv 2505.06120](https://arxiv.org/abs/2505.06120)
- Anthropic advanced tool use (Nov 24, 2025): 58 tools across 5 MCP servers ≈ 55K tokens before the conversation starts; definitions have reached 134K tokens. With the Tool Search Tool (deferred loading), MCP-eval selection accuracy rose from 49% to 74% (Opus 4) and from 79.5% to 88.1% (Opus 4.5), with an 85% token reduction. Recommendation: use it when there are 10+ tools or definitions above 10K tokens; it is less useful with fewer than 10 tools; keep the 3–5 most-used tools always loaded. Tool use examples raised complex-parameter accuracy from 72% to 90% (internal). Note: one figure in the article (191,300 vs 122,800 tokens preserved) is inconsistent with its other estimates — [Anthropic, Advanced tool use](https://www.anthropic.com/engineering/advanced-tool-use)
- "How Many Tools Should an LLM Agent See?" (arXiv May/Jun 2026): with Claude Sonnet 4.6, adaptive shorter tool lists gave 93.1% selection accuracy vs 87.1% when always shown 5. On medium-difficulty queries the gap was 76.8% vs 60.9%. On BFCL (370 tools), a learned policy showing about 7 tools on average nearly matched showing 50 (90.3% vs 90.8% coverage) — [arXiv 2605.24660](https://arxiv.org/abs/2605.24660)
- LangChain cites papers reporting about a 3x improvement in tool-selection accuracy from RAG over tool descriptions — [LangChain blog](https://www.langchain.com/blog/context-engineering-for-agents)
- Counter-evidence: FullStory reports Gemini 3 Flash at 100% accuracy from 1 to 100 tools on a two-step task (less clean on 5-step) — vendor blog, single task — [FullStory](https://www.fullstory.com/blog/benchmarking-geminis-tool-calling-limits/)
- Commonly repeated figures (RAG-MCP 13.62% → 43.13%; BFCL calendar 43% → 2% from 4 to 51 tools; "10–20 tools safe zone") come via blogs and were **not verified against primaries** — [StackOne blog](https://www.stackone.com/blog/agent-tool-count-ceiling/), [tianpan.co](https://tianpan.co/blog/2026-04-19-over-tooled-agent-problem)

### Inferences
- BYTAN's tool set (eligibility, timetable build, conflict check, course search, plan save, and similar) is likely under 10 tools, so tool search/deferral is unnecessary. Focus instead on non-overlapping names, clear descriptions, and a fixed tool list (for caching).
- Put the state block and the latest user message at the **end** (high-attention position per lost-in-the-middle and Manus recitation). Keep raw tool dumps out: they act as distractors (Chroma).
- Tool results should be derived and small: return "3 conflicts: X×Y Tue 10:00…", not full section catalogs.

### Gaps
- No study specific to education/registration assistants was found.
- The "lost in the middle" effect on 2025–2026 frontier models specifically was not measured in a primary source found here; Chroma and NoLiMa are the closest current evidence.

## 6. Keeping personal data minimal in context (derived facts, not raw records)

### Takeaway
The sources support sending derived, task-relevant facts rather than raw records, for both quality (less distraction, fewer tokens) and safety (less exposure in prompts, logs, provider retention and memory). There is little primary guidance written specifically about PII minimization in LLM context; most of the support is indirect.

### Cited Findings
- Anthropic memory tool guidance: add validation that strips sensitive data before writing memory; expire unused memory files — [Claude docs, Memory tool](https://platform.claude.com/docs/en/agents-and-tools/tool-use/memory-tool)
- OpenAI stores Responses for 30 days by default unless `store: false`; Conversation objects are not subject to the 30-day TTL. This is relevant to what personal data persists at the provider — [OpenAI docs, Conversation state](https://developers.openai.com/api/docs/guides/conversation-state)
- OpenAI cache retention defaults to `24h` on earlier models unless Zero Data Retention is enabled (then in-memory) — [OpenAI docs, Prompt caching](https://developers.openai.com/api/docs/guides/prompt-caching)
- Aggregating individually harmless memories can expose sensitive information (2024) — [arXiv 2410.14931](https://arxiv.org/pdf/2410.14931)
- Anthropic's programmatic tool calling example returned ~1 KB of computed results instead of ~200 KB of raw records to the model — [Anthropic, Advanced tool use](https://www.anthropic.com/engineering/advanced-tool-use)
- Distractors and longer inputs lower accuracy, so irrelevant raw fields cost quality as well — [Chroma](https://www.trychroma.com/research/context-rot)

### Inferences (concrete for BYTAN)
- Tools return derived facts: `{"course":"CSS 401","eligible":false,"reason":"prereq CSS 301 not passed"}` instead of the full transcript; `passed_courses_count`, `remaining_credits`, and a list of relevant passed course codes rather than grades, GPA history, student ID or name.
- Do not put a student ID, full name, email or SDU session tokens in prompts. Use an opaque internal user key server-side only. The state block should contain only what the next answer needs. This matches CLAUDE.md section 11 ("LLM prompts, logs and traces must not carry identifying student data").
- Turn off provider-side storage where it is offered (`store: false` on OpenAI; check OpenRouter/DeepSeek data policies), and log rendered prompts with identifiers redacted.

### Gaps
- No 2025–2026 primary vendor guide focused specifically on PII minimization in LLM context assembly was found in this pass. OpenRouter/DeepSeek data-retention terms were not checked.

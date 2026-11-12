# Evaluation, observability, privacy and safety for production LLM chat assistants (2025–2026)

Context: a 5-person student team running a course-registration assistant (FastAPI, OpenRouter, DeepSeek model, deterministic tools) on real SDU student data (transcripts, grades, enrolled courses). Research date: 2026-11-12. About 18 tool calls; some vendor pages (DeepEval, Inspect, Braintrust, LangSmith, Helicone) were not fetched and are listed under Gaps.

## 1. Evals for tool-using chat agents

### Takeaway
Current guidance (Anthropic, January 2026) is to start with 20–50 tasks taken from real failures. Grade the final outcome or state with code wherever possible, and use LLM judges only for open-ended qualities such as explanation quality. Those judges must be calibrated against humans, because LLM judges have documented position, length/conciseness and self-preference biases. For a customer-facing agent, consistency (pass^k, from tau-bench) matters more than a best-of-k score. promptfoo already ships tool-call and trajectory assertions that fit a small team.

### Cited Findings
- Anthropic, "Demystifying evals for AI agents" (published 2026-01-09): "20-50 simple tasks drawn from real failures is a great start." Seed the set from manual pre-release checks and user-reported bugs. Each task should be one that two domain experts would grade the same way, and should have a reference solution that passes all graders — [Anthropic Engineering](https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents)
- The same guide names three grader types:
  - Code-based (string matching, unit tests, outcome and tool-call checks): fast, cheap, objective and reproducible, but brittle.
  - Model-based (rubrics, natural-language assertions, pairwise comparison): flexible, but non-deterministic and in need of calibration against humans.
  - Human: the gold standard, used to calibrate the others, but slow and expensive.
  — [Anthropic Engineering](https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents)
- Transcript vs. outcome: the transcript is the full record of a trial and the outcome is the final state of the environment. "grade what the agent produced, not the path it took". Transcript checks are for constraints such as turn count or token use — [Anthropic Engineering](https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents)
- pass@k is the chance of at least one success in k tries. pass^k is the chance that all k tries succeed, which suits customer-facing agents. Example: 75% per-trial success gives about 42% pass^3 — [Anthropic Engineering](https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents)
- Capability evals start at a low pass rate and give the team something to climb. Regression evals should sit near 100% and guard against backsliding. A capability eval that saturates "graduates" into the regression suite — [Anthropic Engineering](https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents)
- Advice on LLM judges from the same guide:
  - Calibrate the judge against human experts.
  - Give the judge an "Unknown" escape option.
  - Use one isolated judge per dimension.
  - Read transcripts regularly.
  - A 0% pass rate across many trials usually means the task is broken.
  - Rigid graders mislead: Opus 4.5 scored 42% on CORE-Bench until grading fixes (for example, a grader that rejected "96.12" against an expected "96.124991…") raised the score to 95%.
  — [Anthropic Engineering](https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents)
- tau-bench (Yao et al., arXiv 2406.12045, June 2024 — **older than the 2025 cutoff, but still the reference design**):
  - Setup: an LLM-simulated user talks to an agent that has domain API tools and policy guidelines.
  - Scoring: the database state at the end of the conversation is compared with an annotated goal state.
  - Metric: the paper introduces pass^k.
  - Results: gpt-4o succeeds on fewer than 50% of tasks, and pass^8 is below 25% in the retail domain.
  — [arXiv](https://arxiv.org/abs/2406.12045)
- promptfoo assertions relevant to tool-using agents:
  - `is-valid-openai-tools-call` ("Ensure all tool calls match the tools JSON schema")
  - `tool-call-f1` (an F1 threshold on tool names)
  - `trajectory:tool-used`
  - `trajectory:tool-args-match` ("Ensure traced tool calls used the expected arguments")
  - `trajectory:tool-sequence`
  - `trajectory:step-count`
  - `trajectory:goal-success` (an LLM judge)
  - `llm-rubric`, `g-eval`, and custom `javascript`/`python` assertions
  - Assertions can run against saved outputs: `promptfoo eval --assertions asserts.yaml --model-outputs outputs.json`
  — [promptfoo docs](https://www.promptfoo.dev/docs/configuration/expected-outputs/)
- LLM-as-judge biases:
  - Position bias is stronger in pairwise judging. GPT-4 tends to favor the first position and ChatGPT the second — [Survey on LLM-as-a-Judge, arXiv 2411.15594](https://arxiv.org/pdf/2411.15594)
  - Judges show self-preference — [Self-Preference Bias, arXiv 2410.21819](https://arxiv.org/pdf/2410.21819)
  - The CALM framework (ICLR 2025, "Justice or Prejudice?") catalogs 12 bias types, including authority bias and fallacy-oversight — [ICLR 2025](https://proceedings.iclr.cc/paper_files/paper/2025/file/fdca08d371e4b6c031397909e20043bd-Paper-Conference.pdf)
  - A 2026 paper finds judges prefer concise answers rather than showing simple verbosity bias, and that position-swap mitigation can increase verbosity bias — [arXiv 2604.23178](https://arxiv.org/html/2604.23178). Only search snippets were read, not the full paper.

### Inferences
- BYTAN's domain rules (eligibility, conflicts, timetables, scoring) are already deterministic. Most evals can therefore be code graders: did the model call `check_eligibility` with the right course code, and does the final answer cite the tool result? This is cheaper and more reliable than judge-based scoring.
- A realistic starter suite:
  - About 30 golden single- and multi-turn conversations on synthetic fixtures.
  - Check tool selection and arguments with promptfoo `trajectory:*` assertions or plain pytest over recorded tool calls.
  - Add one `llm-rubric` per dimension (faithfulness to tool output, clarity), spot-checked by a human.
- Run the regression subset in CI only on PRs that touch `backend/app/ai/`, with a fixed model and temperature, to keep cost bounded. Each run should report pass^k (for example k=3), not a single pass.
- Use a judge model from a different family than DeepSeek to reduce self-preference bias.
- Multi-turn simulation in the tau-bench style (an LLM plays the student) is feasible later. For now, scripted multi-turn conversations give most of the value.

### Gaps
- Not fetched: current pricing and feature details for DeepEval, Inspect (UK AISI), Braintrust and LangSmith. A cost comparison needs those vendor pages.
- No 2025–2026 primary source was found on tool-argument accuracy benchmarks such as BFCL v3/v4 or tau2-bench. They were not researched in this session.

## 2. Observability

### Takeaway
The OpenTelemetry GenAI semantic conventions are the vendor-neutral schema for spans of the form `chat` → `execute_tool`. They are still marked **Development** (unstable), and they say message content should **not** be captured by default. Langfuse Cloud's free Hobby tier (50k units per month, 30-day retention, EU region available) or self-hosted Langfuse is enough for a student team.

### Cited Findings
- The GenAI semantic conventions moved out of the main spec into a dedicated repository, open-telemetry/semantic-conventions-genai — [opentelemetry.io](https://opentelemetry.io/docs/specs/semconv/gen-ai/gen-ai-spans/); [GitHub](https://github.com/open-telemetry/semantic-conventions-genai)
- The spans document carries "Status: Development". Its `gen_ai.operation.name` values include `chat`, `embeddings`, `execute_tool`, `generate_content` and `text_completion`. `gen_ai.provider.name` takes values such as `openai`. Inference and execute-tool details are defined in separate documents (client-inference.md and execute-tool.md) — [semconv-genai spans doc](https://raw.githubusercontent.com/open-telemetry/semantic-conventions-genai/main/docs/gen-ai/gen-ai-spans.md)
- Content capture rules:
  - "OpenTelemetry instrumentations SHOULD NOT capture them by default, but SHOULD provide an option for users to opt in."
  - `gen_ai.output.messages` is "likely to contain sensitive information including user/PII data."
  - The environment variable `OTEL_INSTRUMENTATION_GENAI_CAPTURE_CONTENT` takes `NO_CONTENT` (the default), `SPAN_ONLY`, `EVENT_ONLY` or `SPAN_AND_EVENT`.
  - `gen_ai.tool.definitions` is opt-in.
  — [semconv-genai spans doc](https://raw.githubusercontent.com/open-telemetry/semantic-conventions-genai/main/docs/gen-ai/gen-ai-spans.md)
- Langfuse Cloud plans:
  - Hobby: free, 50k units per month, 30-day data access, 2 users, no overage (usage stops at the limit).
  - Core: $29 per month, 100k units, 90 days.
  - Pro: $199 per month, 3 years.
  - Overage on Core and Pro is $8 per 100k units.
  - Regions: US, EU or Japan, hosted on AWS.
  - Free to self-host with Docker Compose or Kubernetes.
  — [Langfuse pricing](https://langfuse.com/pricing)
- OpenRouter stores request metadata such as token counts and latency for every request, and that metadata "does not include the content of your prompts or responses". Optional "Private Input & Output Logging" (off by default) shows prompts and completions in OpenRouter's logs — [OpenRouter data collection](https://openrouter.ai/docs/guides/privacy/data-collection)

### Inferences
- Minimal metric set:
  - Per turn: TTFT, total latency, input and output tokens, cached tokens, cost.
  - Per conversation: number of tool calls.
  - Rates: tool error rate (exceptions or validation failures), fallback rate (provider or model fallback, from the response's provider field), refusal or out-of-scope rate, thumbs up/down.
- Use OTel-shaped attribute names even when logging to plain structured logs or Postgres, so a later move to Langfuse or OTLP costs nothing.
- Keep content capture off by default. Log tool names, argument shapes, course codes and ids, and hashed pseudonymous student ids — not transcripts or grades.
- Leave OpenRouter's Private Input & Output Logging off.

### Gaps
- Not verified this session: the exact attribute names for tokens, cached tokens, `gen_ai.conversation.id` and the tool-call id/arguments, and the names of TTFT metrics such as `gen_ai.server.time_to_first_token`. client-inference.md and execute-tool.md were not fetched.
- Helicone's docs and pricing, and the fields of OpenRouter's generation and usage-stats API, were not fetched.

## 3. Privacy

### Takeaway
OpenRouter keeps no prompts by default and lets you route only to providers that do not collect data (`provider.data_collection: "deny"`) or only to ZDR endpoints (`provider.zdr: true`, or account-wide). DeepSeek's **first-party** API stores data in the PRC and its policy lists model training as a purpose, so BYTAN should route to non-DeepSeek hosts of the open-weight model under ZDR or deny. Kazakhstan's Law 94-V (amended, in force 25 Aug 2026) requires personal data to be stored in a database located in Kazakhstan, restricts cross-border transfer, and limits automated decisions. Sending identifiable student data to any foreign LLM is therefore legally sensitive. Pseudonymization and minimization are the practical answer.

### Cited Findings
- OpenRouter default behavior: "OpenRouter does not store your prompts or responses" (CSAM-flagged content is the exception). It "has never sold or licensed prompt data". Two settings are opt-in: Private Logging, and "OpenRouter Use of Inputs/Outputs", which comes with a 1% discount — [OpenRouter data collection](https://openrouter.ai/docs/guides/privacy/data-collection)
- ZDR:
  - Per request: `"provider": {"zdr": true}`. It is additive and cannot override an account-level ZDR setting.
  - Account-wide: in privacy settings, globally or per model group.
  - Endpoint list: `https://openrouter.ai/api/v1/endpoints/zdr`.
  - Implicit in-memory prompt caching is allowed under ZDR.
  - "Safety Retention" endpoints may keep data for abuse prevention (not training) unless the account is set to "ZDR only".
  - CSAM screening applies to ZDR traffic from 2026-10-27.
  - ZDR covers inference routing only; plugins such as web search have their own policies.
  — [OpenRouter ZDR](https://openrouter.ai/docs/features/zdr)
- `provider.data_collection`: the default is `"allow"`, which includes providers that may store data and train on it. `"deny"` restricts routing to providers that do not collect user data. Related fields: `only`, `ignore`, `order`, `allow_fallbacks` (default true), `require_parameters` and `max_price` — [OpenRouter provider selection](https://openrouter.ai/docs/guides/routing/provider-selection)
- "If you opt out of training in your account settings, OpenRouter will not route to providers that train." Providers fall into three tiers: ZDR, Safety Retention, and retain-for-period (possibly training) — [OpenRouter provider logging](https://openrouter.ai/docs/guides/privacy/provider-logging)
- DeepSeek privacy policy (last update 2026-02-10):
  - "we directly collect, process and store your Personal Data in People's Republic of China".
  - Purposes include "to train and improve our technology, such as our machine learning models"; opt-out is by email.
  - Data is kept "for as long as you have an account".
  - The controller is Hangzhou DeepSeek Artificial Intelligence Co., Ltd.
  - End-user data inside developers' downstream apps is "not covered by this privacy policy". How API traffic is handled is therefore not clearly stated.
  — [DeepSeek Privacy Policy](https://cdn.deepseek.com/policies/en-US/deepseek-privacy-policy.html)
- Secondary sources say PRC authorities may access data on DeepSeek's servers, and that self-hosting or using non-PRC hosts of the open-weight model keeps data out of China. These are commentary, not primary sources — [VentureBeat](https://venturebeat.com/ai/is-deepseek-really-sending-data-to-china-lets-decode/)
- Kazakhstan, from a secondary law-firm-style summary that is not an official text:
  - Localisation: Law 94-V Art. 12(2) requires storage "in a database … located in Kazakhstan", with no exemption by category or volume.
  - Cross-border transfer (Art. 16): free to states that "ensure protection". There is no official list of such states, so subject consent is the practical basis. Consent to transfer does **not** remove the localisation duty.
  - Consent: no "legitimate interests" basis exists. Processing must stop within 15 working days of consent being withdrawn.
  - Automated decisions: Art. 19-1 prohibits automated processing that creates, changes or ends a person's rights unless the person consents or a law permits it.
  - Algorithmic systems: Digital Code Art. 43 gives the rights to know an algorithmic system was used, to get an explanation of its key factors, and to request human review.
  - Breaches: notify the authorised body within one working day.
  - Fines: Administrative Code Art. 79, up to 2,000 MCI (about KZT 8.65M).
  - Size classes: small controller up to 10,000 data subjects.
  — [UPPERSETUP 2026 summary](https://uppersetup.com/en/blog/personal-data-and-localisation-in-kazakhstan-in-2026-law-no)
- Baker McKenzie confirms the amending law was signed 2026-06-24, with the personal data provisions in force on 2026-08-25. Other points:
  - Controller size classes: small up to 10k, medium 10k–500k, large 500k+.
  - A breach register will be created.
  - Required security measures include encrypted transmission, encryption at rest and database event logs.
  - The full name and IIN are defined as identifiers.
  — [Baker McKenzie, July 2026](https://www.bakermckenzie.com/en/insight/publications/2026/07/kazakhstan-new-amendments-to-personal-data-legislation)
- Conflicting signals on direction: AmCham (May 2026) says the Digital Code (No. 255-VIII, 9 Jan 2026) and the AI Law (No. 230-VIII, 17 Nov 2025) *strengthen* localization — [AmCham KZ brief](https://amcham.kz/wp-content/uploads/2026/05/2026-05-15_AmCham_DataLocalization_Issue-Brief_ENG_v5.pdf). A Q4 2025 firm update says localization "continues to be enforced actively" — [VLO Law Firm](https://vlolawfirm.com/legal-updates/kazakhstan-2025-q4-data-protection)

### Inferences
- **Model routing:** call DeepSeek through OpenRouter with `provider: {zdr: true}` or `data_collection: "deny"`, and add `ignore: ["deepseek"]` to exclude the first-party PRC endpoint. Enable account-level ZDR / training opt-out as a backstop. Check `/api/v1/endpoints/zdr` to confirm which DeepSeek hosts qualify.
- **Minimization:** the LLM never needs the student's name, IIN, student ID or login.
  - Pass a pseudonymous session handle.
  - Send only the fields a tool result needs (course codes, credits, pass/fail, maybe a GPA band rather than per-course grades).
  - Keep the full transcript server-side and let tools read it by handle.
- **Localization:** BYTAN's own DB holding SDU data should sit on a server physically in Kazakhstan, which matters given Art. 12(2). The prod host location should be checked. Sending pseudonymized fragments abroad to an LLM is still arguably a cross-border transfer. Explicit, specific consent at SDU sign-in, naming the LLM processing and foreign hosting, is the safest basis.
- **Explainability:** the "LLM explains, domain decides" design plus "the student always decides" fits Art. 19-1 and Digital Code Art. 43 well. The assistant recommends and never changes rights automatically.
- **Retention:** set a short default for chat transcripts (for example 30–90 days, with a delete-my-chats control). Never log raw SDU responses, cookies or passwords. Make the retention of observability tools (Langfuse Hobby: 30 days) at most the app's own.
- Not legal advice. A student project should frame this as "principles applied" and get the university's or a supervisor's view.

### Gaps
- No official Adilet text of Law 94-V was read. Article numbers and quotes come from secondary summaries that admit they could not verify every official text.
- It is unclear whether academic grades or transcripts count as "restricted-access personal data" under KZ law, which raises the controller class by one level. No source was found.
- Which OpenRouter providers serving DeepSeek models are ZDR or no-training was not checked; the provider table rows were not returned.
- No source was found on how DeepSeek handles first-party API traffic as distinct from consumer app data.

## 4. Safety

### Takeaway
OWASP Top 10 for LLM Applications 2025 frames the four risks that matter here: LLM01 Prompt Injection (via user input *and* tool outputs or fetched content), LLM02 Sensitive Information Disclosure, LLM06 Excessive Agency, and LLM10 Unbounded Consumption. The strongest mitigation for a registration assistant is architectural: no write or registration tool exists at all.

### Cited Findings
- OWASP LLM Top 10 2025 list: LLM01 Prompt Injection; LLM02 Sensitive Information Disclosure; LLM03 Supply Chain; LLM04 Data and Model Poisoning; LLM05 Improper Output Handling; LLM06 Excessive Agency ("more autonomy or permissions than they need"); LLM07 System Prompt Leakage; LLM08 Vector and Embedding Weaknesses; LLM09 Misinformation; LLM10 Unbounded Consumption — [OWASP GenAI](https://genai.owasp.org/llm-top-10/)
- tau-bench shows agents break domain policies inconsistently: pass^8 is below 25% in retail. Prompt-only policy enforcement is unreliable — [arXiv 2406.12045](https://arxiv.org/abs/2406.12045)

### Inferences
- **Excessive agency (LLM06):** give the model only read tools plus "propose a timetable". Registration stays a human click in the real SDU portal. This keeps project invariant 6 in code, not only in the prompt.
- **Indirect injection (LLM01):** course descriptions, instructor notes or anything scraped from SDU are data. Wrap them in delimited tool-result fields, never let them choose tools, and validate tool arguments server-side against the student's own scope (the student id comes from the session, never from model arguments).
- **Disclosure (LLM02/LLM07):** authorize every tool by session, so a prompt like "show Aigerim's grades" cannot work. Assume the system prompt will leak, so put no secrets in it.
- **Unbounded consumption (LLM10):** apply per-user rate limits (requests per minute, tokens per day), a max-turns and max-tool-calls cap per turn, a `max_price` provider setting, and an input length cap.
- **Out-of-scope:** use a short scope statement plus regression evals for the refusal cases (homework solving, other students' data, "register me now").

### Gaps
- The OWASP page fetch returned only teaser text. The detailed mitigations for each entry (including the direct and indirect injection taxonomy) were not read.
- No 2025–2026 empirical source on prompt-injection success rates against tool-using agents (for example the AgentDojo or InjecAgent benchmarks) was fetched.

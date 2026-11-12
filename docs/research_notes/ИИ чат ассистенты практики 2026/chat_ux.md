# Streaming and Conversation UX Patterns for AI Chat Assistants (2025–2026)

Scope: UX patterns applicable to BYTAN's student course-registration assistant (React, WebSocket text deltas, tool progress events, rich cards: course, timetable variant, conflict, question-with-options). Research date: 2026-11-12. Source quality flags: NN/g and vendor docs (Vercel AI SDK, OpenAI Apps SDK) are primary; tianpan.co, Upstash, and similar are single-author practitioner blogs.

## Streaming UX: latency, progress, smooth rendering, markdown, auto-scroll

### Takeaway
The first visible output is the latency users feel: practitioners target roughly 200–500 ms TTFT, measured at the client when usable content renders. Separate network arrival from on-screen pacing. Use a markdown renderer that tolerates incomplete syntax. Auto-scroll only while the user is at the bottom, and NN/g specifically warns against scrolling past the start of a new response.

### Cited Findings
- Practitioner TTFT targets for chat cluster around 200–500 ms. One source says users notice delay above roughly 200–300 ms; another says to keep it under 500 ms and that delays beyond 1 s feel unresponsive. No standards body or peer-reviewed source backs these exact numbers. Widely repeated claims that streaming "feels 40–60% faster" cite no named study. — [Redis: TTFT meaning](https://redis.io/blog/ttft-meaning.md); [Tian Pan, "TTFT Is the Only Latency Metric Your Users Actually Feel" (2026-04-16)](https://tianpan.co/blog/2026-04-16-streaming-ttft-latency-perception); [Kunal Ganglani, LLM Latency Benchmark Methodology (2026)](https://www.kunalganglani.com/blog/llm-latency-benchmark-methodology)
- Streaming only helps after the first token. With a 3 s TTFT, users see a blank screen and then a burst. Measure "first output" when usable content renders in the UI. If markdown renders only at end of message, perceived first output equals end-of-message time. — [Tian Pan (2026-04-16)](https://tianpan.co/blog/2026-04-16-streaming-ttft-latency-perception); [Kunal Ganglani (2026)](https://www.kunalganglani.com/blog/llm-latency-benchmark-methodology)
- Vercel AI SDK `useChat` exposes four statuses: `submitted` ("sent to the API and we're awaiting the start of the response stream"), `streaming`, `ready`, and `error`. The docs suggest a spinner during `submitted`, a Stop button during `submitted` and `streaming`, and a disabled submit button unless `ready`. — [AI SDK UI: Chatbot](https://ai-sdk.dev/docs/ai-sdk-ui/chatbot)
- `useChat` publishes UI updates on every chunk by default. The `throttle` option (for example 50 ms) batches re-renders while stream processing continues immediately. — [AI SDK UI: Chatbot](https://ai-sdk.dev/docs/ai-sdk-ui/chatbot)
- Smooth streaming means "decoupling network streaming from visual streaming": buffer the incoming chunks and reveal them at a steady pace. The AI SDK's `smoothStream` transform defaults to a 10 ms delay with word chunking (line chunking also available). The author's custom hook animates about 5 ms per character (~200 chars/s) using `requestAnimationFrame`, animates assistant messages only, and is wrapped in `memo`. Rationale: bursty text is harder to read, and pacing blends multiple tool outputs smoothly. (Aug 18 2025) — [Upstash: Smooth Text Streaming in AI SDK v5](https://upstash.com/blog/smooth-streaming)
- Do not stream structured content such as tables cell by cell, because "it's unreadable". — [search summary of practitioner guides, e.g. Syncfusion streaming UX patterns](https://www.syncfusion.com/blogs/?p=247922) (snippet only; not fetched)
- Vercel's Streamdown is a drop-in replacement for react-markdown. Its `remend` engine auto-completes unterminated bold, italic, code, links and headings mid-stream. `parseIncompleteMarkdown` defaults to true. `isAnimating` maps to the chat hook's status. It powers the Message component in Vercel AI Elements. assistant-ui also integrates it. Plain react-markdown renders incomplete elements wrongly or not at all. No official stability statement was found. — [assistant-ui: Streamdown](https://www.assistant-ui.com/docs/ui/streamdown); [Mintlify: vercel/streamdown](https://www.mintlify.com/vercel/streamdown)
- Auto-scroll: `use-stick-to-bottom` (StackBlitz) keeps a streaming chat pinned to the bottom. It sets `escapedFromLock` immediately (no debounce) when the user scrolls up and uses a 70 px "near bottom" threshold. MUI X Chat likewise pauses auto-scroll beyond a pixel buffer and resumes inside it. — [use-stick-to-bottom README](https://cdn.jsdelivr.net/npm/use-stick-to-bottom@1.1.6/README.md); [MUI X Chat scrolling](https://mui.com/x/react-chat/behavior/scrolling/)
- NN/g guideline 7: "Don't autoscroll past the start of a response". Keep the scroll position at the top of new messages. In NN/g's study, bots that scrolled to the end while streaming forced users to scroll back up to read. (Apr 24 2026) — [NN/g: 10 Guidelines for Designing Your Site's AI Chatbots](https://www.nngroup.com/articles/ai-chatbots-design-guidelines/)
- Streaming long responses can feel overwhelming. Keep answers short and scannable, with paragraphs of 2–3 sentences, and give the essential answer first (a "truncated pyramid") with follow-ups for detail. (Apr 17 2026) — [NN/g: Less Chat, More Answer](https://www.nngroup.com/articles/less-chat-more-answer/)
- Tool and step visibility: Shape of AI's "Stream of Thought" pattern shows the AI's logic, tool use and decisions so users can oversee and audit them. — [Shape of AI](https://www.shapeof.ai/)
- Counterpoint on reasoning displays: NN/g says step-by-step walkthroughs are often "rationalizations generated after the fact". It advises against step displays that imply certainty or transparency and prefers sources plus clear statements of limitations. (Dec 12 2025) — [NN/g: Explainable AI in Chat Interfaces](https://www.nngroup.com/articles/explainable-ai/)

### Inferences
- For BYTAN, show tool progress as factual status lines ("Checking prerequisites…", "Building 3 timetable variants…") driven by real tool events. These are footprints of deterministic work, not LLM "reasoning". This satisfies Stream of Thought without the after-the-fact rationalization NN/g warns about.
- Render cards (timetable, conflicts) whole, once the tool output is complete, and show a skeleton during the tool's running state. Do not stream card contents incrementally, for the same reason tables shouldn't stream cell by cell.
- A text-delta buffer with rAF pacing plus a ~50 ms render throttle is a cheap win for WebSocket deltas. The two concerns are separate.
- The two auto-scroll guidances combine: stick to the bottom while the user hasn't scrolled away, but when a new assistant turn starts, anchor the turn's top in view rather than chasing the tail of a long answer.

### Gaps
- No primary source found for TTFT thresholds; the numbers are practitioner consensus.
- Did not find documented internal ChatGPT, Claude or Gemini streaming rates or animation specs.
- No official source on skeleton-vs-spinner choice for tool-running states specific to chat.

## Generative UI: structured results as components; cards vs text

### Takeaway
The industry pattern is that the model calls a tool, the tool returns typed data, and the client maps each tool and state to a pre-built component. OpenAI's Apps SDK sets concrete limits: inline cards for one decision or small data, carousels of 3–8 items, at most two actions per card, no nested scrolling, and no duplicated text alongside the card.

### Cited Findings
- AI SDK generative UI: tool calls appear as message `parts` typed `tool-${toolName}`, with states `input-streaming`, `input-available` (tool running, so show a loading UI), `output-available` (render the component with the output as props), and `output-error` (show `errorText`). Each tool gets its own render branch, and text parts render as text. — [AI SDK UI: Generative User Interfaces](https://ai-sdk.dev/docs/ai-sdk-ui/generative-user-interfaces)
- OpenAI Apps SDK display modes:
  - Inline card (default; appears before the model's response) for "a single action or decision, small structured data, or a self-contained widget". Cards "should not contain multiple drill-ins, tabs, or deeper navigation".
  - Inline carousel: 3–8 similar items, each with at most one CTA, and metadata of about 2 lines (the doc also says 3 max).
  - Fullscreen for rich tasks such as maps and editors (the composer stays visible).
  - Picture-in-picture for parallel live activities.
  — [OpenAI Apps SDK UI guidelines](https://developers.openai.com/apps-sdk/concepts/ui-guidelines)
- More Apps SDK rules:
  - "Support up to two actions maximum, with one primary CTA and one optional secondary CTA."
  - "No nested scrolling. Cards should auto fit their content."
  - Don't recreate the host's features, such as the composer, inside a card.
  - Follow-up text should not repeat what the card shows.
  - Use system colors for text; reserve brand accent for badges, icons and primary buttons.
  - Inherit the system font.
  - WCAG AA contrast, alt text, and text resizing without breaking layout.
  — [OpenAI Apps SDK UI guidelines](https://developers.openai.com/apps-sdk/concepts/ui-guidelines)
- NN/g: participants liked product visuals in carousels. A text-only recommendation forced click-through. Use progressive disclosure, expanding details in place, because Amazon Rufus instead appended a new message and pushed the product list out of view. (Apr 2026) — [NN/g: 10 Guidelines](https://www.nngroup.com/articles/ai-chatbots-design-guidelines/)
- Accessibility constraint for generated UI: constrain output to a library of pre-audited components and validate generated semantics. Freeze layout after first render (interactive elements should not reorder while in use), and deliver a better structure as a new turn. — [Tian Pan, "When Streaming Tokens Meet the Screen Reader" (2026-06-29)](https://tianpan.co/blog/2026-06-29-streaming-tokens-meet-the-screen-reader)

### Inferences
- BYTAN's card set maps directly onto these patterns:
  - Course card or conflict card → inline card, max 2 actions.
  - Timetable variants → carousel or tabs-free side-by-side set. Prefer 2–4 variants, within the 3–8 carousel bound.
  - Full week grid → expand or fullscreen.
- The assistant's prose after a card should add the "why" (the explanation from deterministic services), not restate card fields.
- Each tool event type (progress, output, error) maps to a component state, mirroring the AI SDK's `input-available` / `output-available` / `output-error` split.

### Gaps
- Did not fetch Anthropic Artifacts documentation or CopilotKit docs; no sourced claims on them here.
- No quantitative study found on cards-vs-text task performance.

## Conversation controls: stop, regenerate, edit, branch, retry, copy, feedback, suggestions, clarifying questions, empty state

### Takeaway
A standard per-message action set has emerged: copy, regenerate, edit, feedback, branch picker, and resume. Two controls carry specific guidance:
- Suggested prompts must be clickable buttons shown both at start and after answers.
- Clarifying questions should be sparing: ask one only when ambiguity would cause a wrong answer.

A "stop" that only closes the connection does not stop server work.

### Cited Findings
- assistant-ui ActionBar primitives:
  - Copy (with `copiedDuration`), Reload (regenerate), and Resume (answer again after a run stopped before writing anything).
  - RefreshRun, Edit, Speak/StopSpeaking, FeedbackPositive/FeedbackNegative, and ExportMarkdown.
  - Visibility options: `autohide` (`always` / `not-last` / `never`) and `hideWhenRunning`.
  — [assistant-ui ActionBar API](https://www.assistant-ui.com/docs/api-reference/primitives/action-bar)
- assistant-ui has dedicated guides for branching, attachments, voice, tool UI and generative UI. — [assistant-ui docs](https://www.assistant-ui.com/docs)
- AI SDK: `regenerate()` replaces the last response and is enabled in `ready` or `error`, so it doubles as Retry. `stop()` aborts the in-flight request. `setMessages` allows deleting or editing history. — [AI SDK UI: Chatbot](https://ai-sdk.dev/docs/ai-sdk-ui/chatbot)
- Stop semantics: a client abort (`stop()`, closing the tab, refresh) only closes the connection, and "the generation keeps running". A real stop needs a stop endpoint that:
  1. Persists the partial message.
  2. Cancels the producer.
  3. Clears the active stream ID if it still matches.

  Do not auto-reconnect after an explicit stop. — [AI SDK: Resume streams](https://ai-sdk.dev/docs/ai-sdk-ui/chatbot-resume-streams)
- Shape of AI catalogs these patterns:
  - Regenerate.
  - Branches: iterate while keeping visibility of the original.
  - Controls: pause or stop mid-stream to adjust the prompt.
  - Suggestions: address the blank canvas.
  - Follow up: the AI asks for more information when the prompt is unclear.
  - Action plan, Verification, Citations.
  - Caveat, Disclosure and Memory, under trust builders and governors.
  — [Shape of AI](https://www.shapeof.ai/)
- NN/g guideline 4: offer suggested questions as buttons, not text, at the start and after answers. A bot that dropped clickable prompts mid-conversation, and one whose follow-ups were plain text, both hurt users. Irrelevant or repeated follow-ups feel pushy. (Apr 2026) — [NN/g: 10 Guidelines](https://www.nngroup.com/articles/ai-chatbots-design-guidelines/)
- NN/g guideline 3: state capabilities clearly in the opening, naming the topics and tasks covered. Make page awareness and memory explicit, because users won't assume them. — [NN/g: 10 Guidelines](https://www.nngroup.com/articles/ai-chatbots-design-guidelines/)
- NN/g on prompt suggestions: they must be contextually relevant, personalized, and specific to the task and the user's experience level. Prompt controls increase discoverability, educate, set constraints and facilitate follow-ups. — [NN/g: Designing AI Products and Features study guide](https://www.nngroup.com/articles/designing-ai-study-guide/)
- Clarifying questions "add friction", so use them sparingly and ask when a query is ambiguous. A missing detail made one bot return the wrong answer. When the bot can't help, say so in the first sentence. Remove pleasantries and sycophancy. Users typed short, keyword-like queries and did not equate longer answers with better ones (9 participants, 8 site chatbots). (Apr 17 2026) — [NN/g: Less Chat, More Answer](https://www.nngroup.com/articles/less-chat-more-answer/)
- Claude Code's multiple-choice clarifier (AskUserQuestion) was tuned in 2026 to ask less often, reserving it for decisions the model cannot make itself. In Claude Cowork, users complained that the clickable question widget interrupts them before they finish reading the response. (GitHub issue mirrors; anecdotal) — [claudeissues: AskUserQuestion threshold docs](https://claudeissues.com/issue/63294-docs-askuserquestion-docs-missing-multiple-choice-prompt-decision-threshold); [claudeissues: Cowork widget interrupts](https://claudeissues.com/issue/87807-feature-cowork-multi-choice-question-widget-askuserquestion-interrupts-user-befo)
- ChatGPT deep research presents its research plan as a regular text message and asks for feedback before running, rather than using a multiple-choice widget (2025 comparison). — [Deep Research UIs comparison](https://dev.to/franciscomoretti/deep-research-uis-perplexity-vs-manus-vs-chatgpt-vs-gemini-5cc2)

### Inferences
- BYTAN's question card with options matches the "Follow up" pattern. Per NN/g and the Claude complaints:
  - Show it only for genuinely blocking ambiguity, such as which semester or which elective track.
  - Render it below the finished text, not over it.
  - Always keep the free-text composer usable as an escape hatch.
- Follow-up chips after each answer should come from state (for example "Show conflict-free variants" after a conflict card), not generic prompts.
- Regenerate on a deterministic result (eligibility) is mostly meaningless. Retry on error is what matters. "Edit and resend" plus branching is valuable for "what if" timetable exploration.

### Gaps
- No primary OpenAI or Anthropic docs found describing consumer ChatGPT or Claude edit/branch UI behaviour.
- No data found on thumbs-feedback usage rates or effectiveness.

## Mobile chat UX and accessibility (aria-live, keyboard)

### Takeaway
Never pipe streamed tokens into a live region. Announce a short status ("Generating…", "Response ready") from a live region outside the transcript, and keep the response body as normal structured content. On mobile, keep the composer above the virtual keyboard. A `dvh` flex column is the mainstream approach, with `visualViewport` as the iOS fallback.

### Cited Findings
- Updating a live region per token causes constant announcements. With `aria-atomic="true"`, the whole response can be re-read on every token. — [azukiazusa: accessible streaming chat UI](https://azukiazusa.dev/en/blog/accessible-streaming-chat-ui); [Tian Pan (2026-04-17)](https://tianpan.co/blog/2026-04-17-ai-accessibility-streaming-screen-readers)
- Tian Pan (2026-06-29), live regions:
  - Use `aria-busy="true"` while streaming. Support varies, so don't rely on it alone.
  - Announce once on completion via a `polite` region. For very long answers, debounce announcements every 2–3 s.
  - Keep the live region outside the scrolling transcript (a Bot Framework WebChat bug resulted from putting it inside).
  - Create the live region empty first, then inject content.
  - Reserve `assertive` or `role="alert"` for errors.
  — [Tian Pan: When Streaming Tokens Meet the Screen Reader](https://tianpan.co/blog/2026-06-29-streaming-tokens-meet-the-screen-reader)
- Same source, focus management:
  - Don't move focus when passive content arrives. Provide a skip link or shortcut to the latest message.
  - Move and trap focus only for blocking interactions, such as confirmation dialogs, and return it on close.
  - Test with NVDA, JAWS and VoiceOver during streaming, not just in the final state.
  — [Tian Pan (2026-06-29)](https://tianpan.co/blog/2026-06-29-streaming-tokens-meet-the-screen-reader)
- MUI X Chat uses `role="log"` with `aria-live="polite"` on the scroller so complete new messages are announced. — [MUI X Chat accessibility](https://mui.com/x/react-chat/accessibility/)
- One author reports from VoiceOver testing (anecdotal) that ChatGPT's response body has no `aria-live` or `aria-busy`, and that Claude keeps the streaming body out of live regions and uses a separate status element. Atlassian Rovo has an open bug: "Dynamically updating content not announced for screen reader users". — [search summary of tianpan.co / dev.to sources](https://tianpan.co/blog/2026-04-17-ai-accessibility-streaming-screen-readers); [Atlassian ROVO-978](https://jira.atlassian.com/browse/ROVO-978)
- W3C WAI live-region guidance (`polite`, `aria-atomic="false"`) is advisory, and no standard covers streaming specifically. — [Tian Pan (2026-04-17)](https://tianpan.co/blog/2026-04-17-ai-accessibility-streaming-screen-readers)
- NN/g recommends voice input (some users with motor impairments would leave without it) and resizable chat windows for rich content. — [NN/g: 10 Guidelines](https://www.nngroup.com/articles/ai-chatbots-design-guidelines/)
- Mobile keyboard handling:
  - The 2025 consensus is a flex column with an `h-dvh` root and the composer in normal flow (Chrome 108+, Safari 15+).
  - A dissenting write-up says `dvh` doesn't track the keyboard and syncs `visualViewport.height` to a CSS variable instead.
  - iOS Safari is the weak spot: the viewport can stay reduced after the keyboard closes.
  - Pad the composer with `env(safe-area-inset-bottom)`.
  - Firefox sometimes delays `visualViewport` updates.
  — [Moretti: fix mobile keyboard overlap](https://dev.to/franciscomoretti/fix-mobile-keyboard-overlap-with-visualviewport-3a4a); [Hashnode: VisualViewport fix](https://hashnode-hub.vercel.app/posts/68ac363b814b3b9825cdd574); [WebKit bug 230225](https://bugs.webkit.org/show_bug.cgi?id=230225); [LittleBoatPoll PR](https://github.com/willianpm/LittleBoatPoll/pull/81)
- Apps SDK guidance applies to mobile: no nested scrolling inside cards, cards auto-fit their content, and layouts must support text resizing. — [OpenAI Apps SDK UI guidelines](https://developers.openai.com/apps-sdk/concepts/ui-guidelines)

### Inferences
- Wide timetable grids on 375 px screens should collapse to a per-day list, or open in a fullscreen view, rather than scrolling horizontally inside a card. This follows from the no-nested-scroll rule.
- Keyboard basics:
  - Enter sends and Shift+Enter adds a newline.
  - Esc stops generation.
  - Option buttons on question cards must be reachable by Tab and act as a radio group or plain buttons.

  These are common conventions, not sourced here.

### Gaps
- No primary source found for keyboard shortcut conventions in ChatGPT or Claude.
- No mobile-specific usability study of AI chat found.

## Error, offline, reconnect, and resuming streams

### Takeaway
Show a generic error with a Retry action, and never leak server details. For WebSocket drops:
- Reconnect with exponential backoff plus jitter, and stop retrying on auth or 4xx-class closes.
- Resume by sequence number or event ID with server-side replay.
- Fall back to re-fetching the conversation over HTTP when replay is impossible.

### Cited Findings
- AI SDK recommends a generic error message ("Something went wrong.") so server information doesn't leak, paired with a Retry button that calls `regenerate()`. — [AI SDK UI: Chatbot](https://ai-sdk.dev/docs/ai-sdk-ui/chatbot)
- AI SDK resumable streams:
  - `resume: true` makes the client call `GET /api/chat/[id]/stream` on mount and when the page becomes visible after a disconnect.
  - The server keeps an `activeStreamId` per chat in the database, backed by Redis plus `resumable-stream`. GET returns 204 when no stream is active.
  - Resumes are full replays by default (`resumeStreamIsReplay`).
  - Caveats: Redis streams expire; multiple clients may attach; both endpoints need auth; clear the stale `activeStreamId` on a new stream; use full replay on reload.
  — [AI SDK: Chatbot Resume Streams](https://ai-sdk.dev/docs/ai-sdk-ui/chatbot-resume-streams)
- WebSocket reconnection practice:
  - Exponential backoff, for example a 1 s start, doubling, a 30 s cap and ±20% randomization, reset after a successful connection. Use full jitter on mobile to avoid synchronized retries.
  - The server tags messages with sequence or event IDs, the client persists the last seen ID and sends it on reconnect, and the server replays the gap. Acks clear the pending queue to prevent duplicate sends.
  - Re-verify state via REST after reconnecting.
  - Stop retrying on non-recoverable close codes such as auth failures and show a clear message.
  — [websocket.org: Reconnection guide](https://websocket.org/guides/reconnection/); [OneUptime: WebSocket reconnection (2026-01)](https://oneuptime.com/blog/post/2026-01-27-websocket-reconnection/view); [DEV: reconnection strategies](https://dev.to/hexshift/robust-websocket-reconnection-strategies-in-javascript-with-exponential-backoff-40n1)
- Some streams are not replayable, so anything missed during the disconnect is lost. — [Kite forum](https://kite.trade/forum/discussion/16245/handling-websocket-disconnects-and-reconnections-for-live-tick-data-best-practices)
- NN/g: when the bot can't help, state it in the first sentence. — [NN/g: Less Chat, More Answer](https://www.nngroup.com/articles/less-chat-more-answer/)

### Inferences
- For BYTAN, the simplest robust design is:
  - Each WS event carries `(turn_id, seq)`.
  - On reconnect the client sends the last seq. If the server can't replay, the client re-fetches the persisted chat over HTTP and shows the final message.
  - A partial message gets an inline "Connection lost — Retry" state rather than a silent stall.
- Distinguish three error classes in the UI:
  - Network or reconnecting: a transient banner, with automatic recovery.
  - Model or tool failure: an inline error with Retry.
  - Data unavailable (SDU portal down): an honest first-sentence statement plus the synthetic or cached fallback.

### Gaps
- No chat-specific source found on how ChatGPT or Claude present "reconnecting" states.
- Offline-first behavior (queued sends) is not covered by any source found.

## Trust patterns: sources, why, confidence, "the student decides"

### Takeaway
NN/g (Dec 2025) finds that users rarely click citations. It also finds that step-by-step "reasoning" is often after-the-fact rationalization, and that confident tone and anthropomorphism inflate trust. Recommended alternatives:
- Prominent, claim-adjacent, descriptive citations.
- Plain-language limitations placed near the input.
- Neutral wording that names the basis of an answer.

### Cited Findings
- NN/g on citations:
  - Citations can be "hallucinated and point to nonexistent URLs" or fail to support the claim, and "people rarely click citation links".
  - Make them prominent, place them next to the claim, link to the specific passage, and use descriptive labels instead of "Source".
  — [NN/g: Explainable AI in Chat Interfaces (Megan Chan, 2025-12-12)](https://www.nngroup.com/articles/explainable-ai/)
- NN/g on disclaimers: users skim or skip them, especially in footers, behind icons, or when vaguely worded. Use plain language, pair the warning with a specific action, place it near the input box, and introduce it during onboarding. — [NN/g: Explainable AI](https://www.nngroup.com/articles/explainable-ai/)
- NN/g on tone: chatbots "confidently present their outputs", which leads to "undeserved trust". Names, personalities and first-person framing "inflate trust". Prefer factual wording about which source an answer is based on. — [NN/g: Explainable AI](https://www.nngroup.com/articles/explainable-ai/)
- Shape of AI trust builders: Caveat (inform users of limitations and risks), Disclosure (mark AI-delivered content), Consent, Data ownership, Footprints, and Incognito. Governors include Citations, Verification, Action plan and Draft mode. — [Shape of AI](https://www.shapeof.ai/)
- Microsoft HAX: 18 Guidelines for Human-AI Interaction, organized by phase: initially, during interaction, when wrong, over time. **Older source (CHI 2019)**; the individual guidelines were not retrievable from the page fetched. — [Microsoft HAX Toolkit](https://www.microsoft.com/en-us/haxtoolkit/ai-guidelines/)
- NN/g: include only what was asked plus the caveats needed for accuracy. Use helpful ranges or estimates when exact figures aren't available. — [NN/g: Less Chat, More Answer](https://www.nngroup.com/articles/less-chat-more-answer/)

### Inferences
- BYTAN can make trust concrete rather than performative, because its decisions come from deterministic services.
  - The "why" on a locked course should cite the specific rule and data, for example "Requires CSS 201 — not in your transcript", with a link to the data view. Do not use an LLM-generated rationale.
  - This is the claim-adjacent, descriptive citation NN/g recommends.
- Put the "BYTAN never registers you, you decide" message where the action happens: on the timetable card's primary CTA (for example "Copy to SDU portal" or "Open in portal") and once in onboarding near the composer. Do not bury it in a footer.
- Avoid numeric "confidence" for deterministic results; they are either true or data-missing. Show data freshness ("Sections updated 10 min ago") instead.

### Gaps
- The Google PAIR People + AI Guidebook pattern page returned no content on fetch, so it is not cited here.
- The individual HAX guidelines are not listed, because the page did not render them.
- No 2025–2026 study found on confidence indicators in chat specifically.

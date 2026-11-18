# Assistant dialogue fixes implementation plan

> **For agentic workers:** Use superpowers:subagent-driven-development. The user explicitly requested Luna implementation and approved the prior audit fixes; no additional approval is needed for this scoped correction.

**Goal:** Correct remaining dialogue mutation errors on the current server and protect them with offline production-path tests.

**Architecture:** Keep the existing v1/v2 paths and deterministic tools. Correct local intent/preferences parsing and use existing edit_plan/set_preferences operations. Preserve current frontend and HTTP/WebSocket contracts.

**Tech Stack:** Python, FastAPI, Pydantic, PostgreSQL, pytest.

**Spec:** `docs/design/assistant-dialogue-fixes.md`

## Global Constraints

- Work only in this worktree on codex/assistant-dialogue-fixes, from ba14f18.
- `server/` is authoritative; do not modify archived `backend/`.
- No domain rules in prompts, invented eligibility or registration actions.
- Preserve existing confirmation and undo semantics; no flag flips.
- Never read secrets, use DATABASE_URL, call real SDU or invoke a paid model.
- Tests use BYTAN_TEST_DB_URL=postgresql+psycopg://bytan:bytan@127.0.0.1:55440/bytan_dialogue_fixes_test.
- Python executable: /Users/tileuzhan/vsCode/BYTAN-INF-451/backend/.venv/bin/python. Run from server with env -u DATABASE_URL BYTAN_LLM_API_KEY= OPENROUTER_API_KEY= BYTAN_LIVE_EVALS=0.
- No commits/push/PR by implementer; orchestrator handles final review and delivery. No nested agents.

## Review Focus

- Negated edits must not execute their positive counterparts.
- Replacing/removing one free day must retain unrelated free days and time wishes.
- Ambiguous instructions must not mutate plan or undo unrelated changes.
- Russian, English and Kazakh requests must preserve action direction and hard/soft meaning.
- Offline tests must not use credentials inherited from the environment; explicit live evals remain possible.

### Task 1: Fix current assistant dialogue mutations and test isolation

**Files:** `server/bytan/assistant/fallback_v2.py`, an optional focused parser helper in the same directory, `fallback.py` if the same destructive ambiguity applies, `templates.py`, `prompts/system_v2.md` only as necessary; tests in `server/tests/test_assistant_dialogue.py`, existing eval/assistant tests, and `server/tests/conftest.py` for global credential isolation.

**Interfaces:** Reuse existing `TurnState`, `fallback_v2.run(ts, text)`, `execute`, `SetPreferencesIn`, existing clear/edit/undo operations, and `tests.assistant_v2.run_turn`. Do not introduce a public DTO.

- [ ] Revalidate the old audit against current main and record existing capabilities vs remaining defects in the task report.
- [ ] Add failing behavioral tests before implementation. Cover ordinary removal (retaining other courses, mandatory confirmation where applicable) and `не удаляй INF271` / `do not remove INF271`; negated build must not build or edit.
- [ ] Cover free-day replacement (`сделай свободным вторник вместо пятницы`, `Tuesday instead of Friday`), addition (`and Monday free too`), cancellation (`не хочу свободную пятницу`), and Kazakh `жұма күні сабақ болмасын`. Assert plan preferences and preservation of unrelated values.
- [ ] Cover `убери ограничение до 18:00`, clear earliest start, clear all wishes, and ambiguous `не хочу после 10` (clarify/no new constraint). Distinguish removing a preference from undoing the previous entire change.
- [ ] Implement only corrections proven necessary, using deterministic intent parsing with explicit operation direction. When unable to reliably parse, return a localized clarification/help and make no changes. Avoid a growing monolithic regex with unrelated actions mixed together.
- [ ] Verify plain recommendation requests in ru/en/kk route to existing grounded recommendation/elective tools. Do not invent new scoring or eligibility.
- [ ] Isolate ordinary tests from inherited provider keys before config import; preserve explicit live_llm/BYTAN_LIVE_EVALS=1 behavior. Include a regression proving ambient keys cannot call a provider in ordinary tests.
- [ ] Run affected tests, then the full server suite with the specified isolated database and `-m 'not live_llm' -q -o addopts=''`. Run `git diff --check`.
- [ ] Write a report with changed files, reproduced failures, exact verification outcomes, obsolete findings, and remaining limitations. Leave the diff uncommitted for independent review.

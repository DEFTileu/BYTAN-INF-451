# Offline Sprint 4 demo procedure

This is a prepared script. No demo attendance or outcome is asserted.

**Pre-check, 2026-10-28.** API steps 1, 2, 5 and 6 were run with FastAPI's test client against
`main` at `789ab85`, and step 3 against the PR #103 head `5c4203e`, using the committed synthetic
fixture. The outputs quoted below are from those runs. The UI steps (4 and 7) were **not** run in a
browser.

**What can be shown from `main`:** stories #13, #14 and #16 (backend). Story #15 needs the PR
[#103](https://github.com/DEFTileu/BYTAN-INF-451/pull/103) branch
(`story/BYTAN-26-alternative-sections`) until it is merged.

## Setup

Follow the repository README: `make setup`, then `make backend` and `make frontend` in two
terminals. The API docs are at `http://localhost:8000/docs`. Anonymous API calls use the committed
`fixtures/synthetic/` dataset, so steps 1, 2, 3, 5 and 6 need no SDU credentials or live portal access.

Record the checked commit, fixture revision, tester and date before running the script.

## Demonstration

1. **Conflict found (#13).** `POST /api/v1/timetable/conflicts` with
   `{"section_ids": ["INF271-01N", "INF451-01N"]}`. Expected: `has_conflict: true` and
   "INF271-01N (monday 09:00–10:50) overlaps INF451-01N (monday 09:00–10:50)".
2. **No false conflict (#13).** The same call with `["INF351-01N", "INF351-01N"]` returns
   `has_conflict: false` — a section listed twice does not clash with itself. An unknown id
   (`["NOPE-01N"]`) returns 404, not "no conflicts". Back-to-back slots are covered by the domain
   tests (`tests/domain/test_timetable.py`); show them rather than inventing data.
3. **Alternative sections (#15, PR #103 branch only).** Repeat step 1 on the PR branch. Expected:
   an `alternatives` list in which INF271-01N gets INF271-02N (Tuesday 14:00, 48 free seats) and
   INF451-01N gets an empty list, meaning no other INF451 lecture fits.
4. **Alternatives in the UI (#15, PR branch, not pre-checked).** Sign in, open the registration
   canvas, save a draft with INF271-01N and INF451-01N and open "Draft checks". Expected: the
   conflict alert, then "Alternative sections" with "Instead of INF271-01N: INF271-02N (…)" and
   "no other INF451 lecture section fits this selection". Set Tuesday as a required free day and
   check again: INF271-02N must disappear. Record what is actually shown.
5. **Candidate pool feeds ranking (#14).** `GET /api/v1/recommendations`. Expected first five:
   INF271 (22), INF351 (15), INF372 (13), MAT271 (10), INF361 (3). INF451 is absent: its
   prerequisite INF351 is not passed, so the pool excludes it before ranking. INF351's reasons say
   passing it "would make INF451 … available". Show `tests/domain/test_candidate_pool.py` for the
   retake, not-offered and co-requisite-chain cases.
6. **Preferences drive the builder (#16).** `POST /api/v1/timetable/build` with
   `{"course_codes": ["INF271","INF351","MAT271","INF372"], "preferences":
   {"earliest_start": "10:00", "preferred_free_days": ["friday"]}, "limit": 2}`. Expected:
   `found: true` and per-timetable scores (`earliest_start`, `free_friday`, `compactness`) that say
   which preference was met. With `required_free_days` Monday–Wednesday the same request returns
   `found: false` and lists the courses with no remaining section. `GET /api/v1/account/preferences`
   without a session returns 401; the saved-profile path needs a signed-in account (see
   `tests/api/test_account.py`).
7. **Preferences in the UI (#16, not pre-checked).** In the registration canvas, edit the draft's
   preferences and rebuild. Say plainly that this is per-draft, not the account profile from
   story #16; the Product Owner decides whether that is acceptable.

BYTAN never submits a registration. Say so when showing any "selected" timetable.

## Record after the demo

TODO(team): tester/date/commit, scenarios executed, actual observations, failures, accessibility
checks, audience, Product Owner decision and follow-up issue references. Copy actual results to
the US13QATest–US16QATest execution fields. Preserve any failure and its recovery steps.

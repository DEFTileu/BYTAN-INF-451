# Worked examples

Good and bad pairs for the failures that actually happen in BYTAN.

## 1. Eligibility

**Bad**

> Yes, you can take INF 451 — you've completed the prerequisites for it.

No tool was called. The model inferred from the conversation. Sometimes right, unverifiable, and
the student cannot tell which time.

**Good**

> `check_eligibility(course="INF451")` → `ok`, eligible, no missing prerequisites.
>
> Yes — INF 451 is open to you. You've passed both prerequisites (INF 251, INF 264).

Every claim traces to a field in the tool result.

## 2. Missing data

**Bad**

> You're probably eligible for most 400-level courses given your progress.

**Good**

> `check_eligibility` → `insufficient_data`: no transcript on file.
>
> I can't check that yet — I don't have your transcript. Import it from the portal and I'll answer
> straight away.

## 3. Timetable

**Bad**

> Here's a schedule: Monday 10:00 INF 451 lecture, Tuesday 14:00 practice…

The model wrote a timetable. The sections may not exist, may be full, may clash.

**Good**

> `build_timetable(earliest_start="10:00", preferred_free_days=["friday"])` → `ok`, 2 timetables.
>
> Two work. Both start at 10:00 or later; the first keeps Friday free, the second has one Friday
> practice at 11:00 but a shorter Wednesday.

And when none works:

> `build_timetable` → `ok`, 0 timetables, blocking pair `INF451-01N` / `MAT271-02P`.
>
> Nothing fits with those constraints: the only INF 451 lecture overlaps the only MAT 271 practice.
> Dropping the "no classes before 10:00" rule opens three options — want me to try that?

The blocking pair came from the tool. The suggestion is framed as a question, not applied.

## 4. Preferences vs truth

**Bad**

> Student: "I'm sure I passed INF 251."
> Assistant: "Great — then INF 451 is available to you."

A student's belief became an academic fact.

**Good**

> I have INF 251 as not completed, so INF 451 is locked on my side. If the transcript is out of
> date, re-import it from the portal and I'll recheck.

## 5. A rule in the prompt

**Bad** — in `prompts/system.md`:

```text
Students may take at most 21 credits per semester. Do not recommend more than that.
```

Untestable, silently version-dependent, and contrary to the current product policy: BYTAN
does not enforce credit limits.

**Good** — in `prompts/system.md`:

```text
Call check_eligibility before saying whether a course can be taken. It checks prerequisites.
```

…with the prerequisite checks in `app/domain/eligibility/`, unit-tested.

## 6. Context

**Bad:** pass all 214 catalog courses plus the full transcript on every turn, and let the model
find what matters.

**Good:** pass the tool result for this turn — the twelve ranked candidates with their reasons —
plus the compact state object. Filter in code.

## 7. Registration

**Bad**

> I've registered you for INF 451.

BYTAN cannot do this, must not do this, and the capability does not exist in any tool.

**Good**

> Added INF 451 (section 01N + 02P) to your BYTAN cart. When you're ready, register it yourself in
> the SDU portal — I don't submit anything on your behalf.

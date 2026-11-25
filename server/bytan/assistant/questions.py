"""Questions with a purpose (spec §8.4). The model names the purpose; the server builds the options.

A question's id is '<purpose>' or '<purpose>:<ref>', so the click that answers it carries everything the server
needs and nothing has to be remembered between turns.
"""

from __future__ import annotations

import re

from bytan.assistant.contract import QuestionOptionV2, QuestionV2
from bytan.assistant.runtime import TurnState
from bytan.assistant.templates import DAYS, DAYS_FULL, KINDS, S, issue_text, join, t, term_label
from bytan.plan_service import PlanError
from bytan.schemas import PlanView, Section

MAX_OPTIONS = 6


class QuestionError(ValueError):
    """The question cannot be built now; the message tells the model why."""


def qid(purpose: str, ref: str | None = None) -> str:
    return f"{purpose}:{ref}" if ref else purpose


def opt(id: str, label: str, meta: str = "") -> QuestionOptionV2:
    return QuestionOptionV2(id=id, label=label, meta=meta)


def build(ts: TurnState, purpose: str, ref: str | None = None, title: str | None = None,
          labels: list[str] | None = None) -> QuestionV2:
    """Build the question for `purpose`. `title` is the model's own wording; without one the server's is used."""
    view = ts.view or ts.current_view()
    if purpose == "clarify":
        if not labels or not 2 <= len(labels) <= 4:
            raise QuestionError("clarify needs 2 to 4 short option labels")
        return QuestionV2(id=qid("clarify", ts.turn_id), purpose="clarify", ref=ts.turn_id, title=title or "?",
                          options=[opt(f"o{i + 1}", label) for i, label in enumerate(labels)])
    if labels:
        raise QuestionError(f"options are only for clarify; the server builds them for {purpose}")
    builder = {"choose_term": _choose_term, "choose_elective": _choose_elective, "choose_alternative": _choose_alternative,
               "pick_section": _pick_section, "relax": _relax, "confirm": _confirm, "next_step": _next_step}[purpose]
    q = builder(ts, view, ref)
    if title:
        q.title = title
    q.id = qid(purpose, q.ref)
    return q


def _choose_term(ts: TurnState, view: PlanView, ref: str | None) -> QuestionV2:
    lang = ts.lang
    terms = ts.service.terms().terms
    options = [opt(x.term_id, term_label(lang, x), t(lang, "m_live" if x.mode == "live" else "m_preview")) for x in terms]
    return QuestionV2(id="", purpose="choose_term", title=t(lang, "q_choose_term"), options=options)


def _choose_elective(ts: TurnState, view: PlanView, ref: str | None) -> QuestionV2:
    lang = ts.lang
    if not ref:
        raise QuestionError("choose_elective needs ref: the slot, e.g. one of the slots in <state>")
    try:
        options = ts.service.electives(ts.term_id, ref.upper())
    except PlanError as error:
        slots = ", ".join(s.code for s in view.slots) or "none"
        raise QuestionError(f"{error.message}. Slots of this semester: {slots}") from error
    group = next((s.group for s in view.slots if s.code == options.slot), None) or options.slot
    shown = options.ranked[:MAX_OPTIONS]
    if not shown:
        raise QuestionError(f"the slot {options.slot} has no options the student can take")
    out = []
    for f in shown:
        meta = [t(lang, "m_credits", n=f.credits), t(lang, "m_seats", n=f.seats_left)]
        fit = "m_unknown" if f.eligible is None else "m_fits" if f.fits_unchanged else "m_fits_moved" if f.fits else "m_no_fit"
        meta.append(t(lang, fit))
        out.append(opt(f.code, f"{f.code} {f.title}", " · ".join(m for m in meta if m)))
        ts.facts.course(f.code, "question", title=f.title, credits=f.credits)
    return QuestionV2(id="", purpose="choose_elective", ref=options.slot, title=t(lang, "q_choose_elective", group=group),
                      options=out)


def alternative_label(lang: str, label: str) -> str:
    kind, _, day = label.partition(":")
    key = f"lbl_{kind}"
    return t(lang, key, day=DAYS_FULL[lang].get(day, day)) if key in S["en"] else label


def _choose_alternative(ts: TurnState, view: PlanView, ref: str | None) -> QuestionV2:
    lang = ts.lang
    if not view.alternatives:
        raise QuestionError("there are no alternatives yet; call get_alternatives first")
    out = []
    for a in view.alternatives:
        meta = [alternative_label(lang, x) for x in a.labels]
        if a.metrics:
            meta += [t(lang, "m_gaps", n=a.metrics.gaps), t(lang, "m_days", n=len(a.metrics.days))]
        out.append(opt(a.id, t(lang, "m_option", id=a.id), " · ".join(meta)))
    return QuestionV2(id="", purpose="choose_alternative", title=t(lang, "q_choose_alternative"), options=out)


def _pick_section(ts: TurnState, view: PlanView, ref: str | None) -> QuestionV2:
    lang = ts.lang
    code, _, kind = (ref or "").partition(":")
    code, kind = code.upper(), kind.lower()
    if not code or kind not in KINDS["en"]:
        raise QuestionError("pick_section needs ref like INF351:practice (course code, then lecture, practice or lab)")
    if not any(c.code == code for c in view.courses):
        raise QuestionError(f"{code} is not a course of the plan, so it has no section to pick")
    try:
        found = ts.service.sections(ts.term_id, code)
    except PlanError as error:
        raise QuestionError(error.message) from error
    # Offered: the sections of that kind in a combination that fits around the rest of the timetable.
    usable = sorted({s.id: s for b in found.bundles if b.fits for s in b.sections if s.kind == kind}.values(),
                    key=lambda s: s.id)
    current = set(view.timetable.section_ids) if view.timetable else set()
    out = [opt(s.id, s.id, " · ".join(filter(None, [
        s.instructor, _slots(lang, s), t(lang, "m_seats", n=s.seats_left),
        t(lang, "m_current_section") if s.id in current else ""]))) for s in usable]
    if not out:
        raise QuestionError(f"{code} has no {kind} section that fits the rest of the timetable")
    ts.facts.course_sections(found, "question")
    return QuestionV2(id="", purpose="pick_section", ref=f"{code}:{kind}", options=out[:MAX_OPTIONS],
                      title=t(lang, "q_pick_section", code=code, kind=KINDS[lang][kind]))


def _slots(lang: str, s: Section) -> str:
    return ", ".join(f"{day_short(lang, sl.weekday)} {sl.start}" for sl in s.slots)


def day_short(lang: str, day: str) -> str:
    return DAYS[lang][day]


def _relax(ts: TurnState, view: PlanView, ref: str | None) -> QuestionV2:
    lang = ts.lang
    diag = view.diagnostics
    if diag is None or not (diag.relaxations or diag.drops):
        raise QuestionError("there is nothing to relax: the timetable has no diagnostics (it is built, or the "
                            "plan has no unplaced course)")
    out = []
    for r in diag.relaxations:
        if r.kind == "free_day":
            out.append(opt(f"free_day:{r.ref}", t(lang, "x_free_day", day=DAYS_FULL[lang].get(r.ref, r.ref).capitalize()),
                           t(lang, "m_classes", n=r.cost)))
        elif r.kind in ("earliest_start", "latest_end"):
            out.append(opt(f"{r.kind}:{r.ref}", t(lang, f"x_{r.kind}", time=r.ref)))
        elif r.kind == "day_window":
            out.append(opt(f"day_window:{r.ref}", t(lang, "x_day_window", day=day_short(lang, r.ref)),
                           t(lang, "m_classes", n=r.cost)))
        elif r.kind == "avoid_instructor":
            out.append(opt(f"avoid_instructor:{r.ref}", t(lang, "x_avoid_instructor", name=r.ref)))
        elif r.kind == "pin":
            out.append(opt(f"pin:{r.ref}", t(lang, "x_pin", sid=r.ref)))
    for d in diag.drops:
        if d.slot:
            out.append(opt(f"drop:{d.code}:{d.slot}", t(lang, "x_drop_slot", code=d.code, slot=d.slot)))
        else:
            out.append(opt(f"drop:{d.code}", t(lang, "x_drop", code=d.code)))
    return QuestionV2(id="", purpose="relax", title=t(lang, "q_relax"), options=out[:MAX_OPTIONS])


def confirm_options(lang: str, ref: str) -> list[QuestionOptionV2]:
    kind = ref.split(":", 1)[0]
    if kind == "remove":
        return [opt("yes", t(lang, "o_yes_remove")), opt("no", t(lang, "o_no_remove"))]
    if kind == "finalize":
        return [opt("yes", t(lang, "o_yes_finalize")), opt("no", t(lang, "o_no_finalize"))]
    if kind == "repair":
        return [opt("replace", t(lang, "o_repair_replace")), opt("keep", t(lang, "o_repair_keep")),
                opt("others", t(lang, "o_repair_others"))]
    raise QuestionError(f"nothing is waiting for confirmation under {ref}")


def _confirm(ts: TurnState, view: PlanView, ref: str | None) -> QuestionV2:
    lang = ts.lang
    if not ref or ref not in ts.pending:
        raise QuestionError("confirm needs the confirm_id of an operation that answered needs_confirmation "
                            "this turn; the server already asks those itself")
    kind, _, rest = ref.partition(":")
    if kind == "remove":
        title = t(lang, "q_confirm_remove", code=rest)
    elif kind == "finalize":
        title = t(lang, "q_confirm_finalize", issues=join([issue_text(lang, i) for i in ts.finalize_issues]))
    else:
        proposal = view.repair
        title = t(lang, "q_confirm_repair", sections=join(sorted(proposal.reasons)) if proposal else rest)
    return QuestionV2(id="", purpose="confirm", ref=ref, title=title, options=confirm_options(lang, ref))


def next_step_label(ts: TurnState, view: PlanView, action: str) -> str:
    lang = ts.lang
    kind, _, ref = action.partition(":")
    if kind == "choose_elective":
        group = next((s.group for s in view.slots if s.code == ref), None) or ref
        return t(lang, "a_choose_elective", group=group)
    if kind == "resolve_issue":
        issue = next((i for i in view.issues if i.code == ref), None)
        return t(lang, "a_resolve_issue", issue=issue_text(lang, issue) if issue else ref)
    return t(lang, f"a_{kind}", code=ref)


def _next_step(ts: TurnState, view: PlanView, ref: str | None) -> QuestionV2:
    if not view.next_actions:
        raise QuestionError("there is no next step to offer: <state> lists none")
    return QuestionV2(id="", purpose="next_step", title=t(ts.lang, "q_next_step"),
                      options=[opt(a, next_step_label(ts, view, a)) for a in view.next_actions])


def next_step_question(ts: TurnState, view: PlanView) -> QuestionV2 | None:
    """The brief's closing question, or None when the plan has nothing left to offer."""
    if not view.next_actions:
        return None
    q = _next_step(ts, view, None)
    q.id = qid("next_step")
    return q



# ---------- questions the server asks when the model did not (spec §8.4) ----------

TERM_WORDS = {"spring": re.compile(r"весн|\bspring\b|көктем", re.I), "fall": re.compile(r"осен|\bfall\b|\bautumn\b|күз", re.I)}
NEXT_TERM = re.compile(r"следующ\w*\s+семестр|next\s+semester|келесі\s+семестр", re.I)


def mentions_other_term(text: str, view: PlanView) -> bool:
    """The student names a semester that is not the one the pane shows."""
    return bool(NEXT_TERM.search(text)) or any(
        season != view.term.season and pattern.search(text) for season, pattern in TERM_WORDS.items())


def clarify_from_matches(ts: TurnState, matches: list[dict]) -> QuestionV2:
    """Several courses fit what the student named: their own codes and titles, up to four."""
    shown = matches[:4]
    return QuestionV2(id=qid("clarify", ts.turn_id), purpose="clarify", ref=ts.turn_id, title=t(ts.lang, "q_clarify_course"),
                      options=[opt(f"o{i + 1}", f"{m['code']} {m['title']}"[:60]) for i, m in enumerate(shown)])


def settle(ts: TurnState, text: str, model: bool = True) -> None:
    """The questions a text turn must end with when the model left them out: the student's own decisions.
    Another semester is asked about whoever answered; the rest only after a model turn (the router has its own)."""
    view = ts.view
    if view is None:
        return
    if mentions_other_term(text, view) and not (ts.question and ts.question.purpose == "choose_term"):
        ts.ask(build(ts, "choose_term"), priority=1)
    if not model:
        return
    if ts.question is None and len(ts.matches) > 1 and ts.version == ts.version_start:
        ts.ask(clarify_from_matches(ts, ts.matches))
    slot = next((s.code for s in view.slots if not s.choice and not s.skipped), None)
    # An empty slot is the next decision, so it outranks a question the model chose to ask instead; what the
    # student asked for (sections, a term, which course) and what needs a confirmation stay.
    if view.stage == "courses" and slot and (ts.question is None or ts.question.purpose in ("choose_alternative", "next_step")):
        try:
            ts.ask(build(ts, "choose_elective", slot), priority=1)
        except QuestionError:
            pass

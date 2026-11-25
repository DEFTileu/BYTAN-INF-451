"""The click path and the greeting (spec §8.2): the student's button presses are mapped by `purpose` to a
`PlanService` operation and answered from templates. No model call, except `clarify`, whose answer goes back
to the model as the student's words.
"""

from __future__ import annotations

from dataclasses import dataclass

from bytan.assistant import questions, templates
from bytan.assistant.contract import ActionV2, GREETING, PURPOSES
from bytan.assistant.runtime import TurnState
from bytan.assistant.templates import join, t, term_label
from bytan.assistant.tools_v2 import (
    Nothing, _changed, _record, finalize_plan, refresh_seats, StaleVersion,
)
from bytan.plan_service import PlanError
from bytan.schemas import (
    AddOp, ChooseElectiveOp, ClearElectiveOp, DayWindowInput, DismissRepairOp, FreeDayPref, PinOp, PlanOp, PlanView, RemoveOp,
    SetPreferencesOp, TimeInput, UnpinOp,
)


class ClickError(ValueError):
    """A click the server cannot read; it becomes an `error` frame."""

    def __init__(self, error: str, message: str):
        super().__init__(message)
        self.error, self.message = error, message


@dataclass
class Click:
    line: str  # what history shows the model, e.g. "[click: chose INF361 for slot INF3XX]"
    label: str  # what the chat shows as the student's side
    model_text: str | None = None  # clarify only: the words the model is given


def brief(ts: TurnState, view: PlanView) -> None:
    """The term's opening summary, from the plan view alone (§8.2)."""
    lang = ts.lang
    rows = {r.code: r.grade for r in ts.ctx().rows if r.grade and not r.in_progress}
    ts.say(t(lang, "brief_live" if view.term.mode == "live" else "brief_preview", label=term_label(lang, view.term)))
    ts.say(t(lang, "brief_plan", n=len(view.courses), credits=view.credits, limit=view.credit_limit))
    open_slots = [s.group or s.code for s in view.slots if not s.choice and not s.skipped]
    if open_slots:
        ts.say(t(lang, "brief_slots", groups=join(open_slots)))
    for c in [c for c in view.candidates if c.kind == "retake"][:2]:
        ts.say(t(lang, "brief_retake", code=c.code, title=c.title, grade=rows.get(c.code, "F")))
    if view.repair:
        ts.say(t(lang, "brief_repair"))
    if view.final:
        ts.say(t(lang, "brief_final_old" if view.final.outdated else "brief_final"))
    blocking = [i for i in view.issues if i.severity == "blocking"]
    if blocking:
        ts.say(t(lang, "brief_blocked", issues=join([templates.issue_text(lang, i) for i in blocking])))
    q = questions.next_step_question(ts, view)
    if q:
        ts.ask(q)


def _student_ops(ts: TurnState, ops: list[PlanOp]) -> PlanView:
    """Apply what the student clicked. A click always works on the newest plan, so there is no version to expect."""
    result = ts.service.apply(ts.term_id, ops, "student", None, ts.turn_id)
    ts.set_view(result.view)
    _record(ts, ops, result.results, _changed(result))
    ts.say(templates.render_tail(ts.lang, result.view))
    return result.view


def _option(action: ActionV2) -> str:
    if not action.option_ids:
        raise ClickError("invalid", "The click carries no option.")
    return action.option_ids[0]


def run(ts: TurnState, action: ActionV2, previous_question=None) -> Click:
    """Answer one click. The reply goes into `ts` (sentences, a question, the plan view); a `ClickError` means
    the click made no sense."""
    purpose, _, ref = action.question_id.partition(":")
    if purpose != GREETING and purpose not in PURPOSES:
        raise ClickError("invalid", "That question is not one the assistant asked.")
    view = ts.current_view()

    if purpose == GREETING:
        brief(ts, view)
        return Click("[opened the chat]", "")

    if purpose == "clarify":
        option = _option(action)
        label = next((o.label for o in (previous_question.options if previous_question else []) if o.id == option), option)
        return Click(f'[click: chose "{label}"]', label, model_text=f"The student chose: {label}")

    option = _option(action)
    try:
        click = _dispatch(ts, purpose, ref, option, view)
    except StaleVersion as stale:  # tools reached from a click (finalize, refresh) work on the newest plan too
        ts.set_view(stale.view)
        raise ClickError("version_conflict", "The plan changed; try again.") from stale
    except PlanError as error:
        raise ClickError(error.error, error.message) from error
    except questions.QuestionError as error:  # e.g. a confirm id nothing is waiting under
        raise ClickError("invalid", str(error)) from error
    if previous_question and previous_question.id == action.question_id and click.label == option:
        click.label = next((o.label for o in previous_question.options if o.id == option), option)
    return click


def _dispatch(ts: TurnState, purpose: str, ref: str, option: str, view: PlanView) -> Click:
    lang = ts.lang
    if purpose == "choose_term":
        terms = {x.term_id: x for x in ts.service.terms().terms}
        if option not in terms:
            raise ClickError("unknown_term", f"{option} is not a semester you can plan now")
        ts.term_id = option
        ts.view, ts.version_start = None, None
        brief(ts, ts.current_view())
        return Click(f"[click: switched to {option}]", term_label(lang, terms[option]))

    if purpose == "choose_elective":
        after = _student_ops(ts, [ChooseElectiveOp(slot=ref.upper(), code=option.upper())])
        # The next empty slot is the next decision, as after a text turn (questions.settle).
        slot = next((s.code for s in after.slots if not s.choice and not s.skipped), None)
        if after.stage == "courses" and slot:
            try:
                ts.ask(questions.build(ts, "choose_elective", slot))
            except questions.QuestionError:
                pass
        return Click(f"[click: chose {option} for slot {ref}]", option)

    if purpose == "choose_alternative":
        result = ts.service.select(ts.term_id, option.upper(), None, ts.turn_id, "student")
        ts.set_view(result.view)
        r = result.results[0]
        ts.ops_log.append(f"select:{r.ref}:{r.status}")
        ts.say(templates.render_op(lang, None, r), f"variant {r.ref}" if r.status == "applied" else None)
        ts.say(templates.render_tail(lang, result.view))
        return Click(f"[click: chose alternative {option}]", option)

    if purpose == "pick_section":
        _student_ops(ts, [PinOp(section_id=option.upper())])
        return Click(f"[click: pinned {option}]", option)

    if purpose == "relax":
        _student_ops(ts, [_relaxation(view, option)])
        return Click(f"[click: relaxed {option}]", option)

    if purpose == "confirm":
        return _confirm(ts, ref, option, view)

    return _next_step(ts, option, view)


def _relaxation(view: PlanView, option: str) -> PlanOp:
    kind, _, rest = option.partition(":")
    prefs = view.preferences
    if kind == "free_day":
        return SetPreferencesOp(free_days=[FreeDayPref(day=f.day, hard=False if f.day == rest else f.hard)
                                           for f in prefs.free_days])
    if kind in ("earliest_start", "latest_end"):
        return SetPreferencesOp(**{kind: TimeInput(time=rest, hard=False)})
    if kind == "day_window":
        return SetPreferencesOp(day_windows=[DayWindowInput(day=w.day, earliest_start=w.earliest_start, latest_end=w.latest_end,
                                                            bias=w.bias, hard=False if w.day == rest else w.hard)
                                             for w in prefs.day_windows])
    if kind == "avoid_instructor":
        return SetPreferencesOp(avoid_instructors=[n for n in prefs.avoid_instructors if n != rest])
    if kind == "pin":
        return UnpinOp(section_id=rest)
    if kind == "drop":
        code, _, slot = rest.partition(":")
        return ClearElectiveOp(slot=slot) if slot else RemoveOp(code=code)
    raise ClickError("invalid", "That is not an option of the question.")


def _confirm(ts: TurnState, ref: str, option: str, view: PlanView) -> Click:
    lang = ts.lang
    kind, _, rest = ref.partition(":")
    labels = {o.id: o.label for o in questions.confirm_options(lang, ref)}
    if option not in labels:
        raise ClickError("invalid", "That is not an option of the question.")
    line, label = f"[click: {ref} -> {option}]", labels[option]
    if kind == "remove":
        if option == "yes":
            _student_ops(ts, [RemoveOp(code=rest.upper())])
        else:
            ts.say(t(lang, "no_changes"))
    elif kind == "finalize":
        if option == "yes":
            try:
                response = ts.service.finalize(ts.term_id, True, None)
            except PlanError as error:
                raise ClickError(error.error, error.message) from error
            ts.reload()
            ts.set_view(response.view)
            _after_finalize(ts, response)
        else:
            ts.say(t(lang, "no_changes"))
    elif kind == "repair":
        if option == "replace":
            result = ts.service.apply_repair(ts.term_id, rest, None, ts.turn_id, "student")
            ts.set_view(result.view)
            r = result.results[0]
            ts.say(templates.render_op(lang, None, r), "replaced sections" if r.status == "applied" else None)
            ts.say(templates.render_tail(lang, result.view))
        elif option == "keep":
            _student_ops(ts, [DismissRepairOp(proposal_id=rest)])
        else:
            _show_alternatives(ts)
    return Click(line, label)


def _after_finalize(ts: TurnState, response) -> None:
    lang, result = ts.lang, response.result
    rows = result.final.rows if result.final else []
    if result.status == "done":
        risky = next((r for r in rows if not r.registered and r.seats_left is not None), None)
        ts.say(t(lang, "fin_done", n=len(rows)), "finalized")
        if risky:
            ts.say(t(lang, "fin_risky", sid=risky.section_id, seats=risky.seats_left))
        ts.say(t(lang, "fin_portal"))
    else:
        ts.say(t(lang, "fin_blocked", issues=join([templates.issue_text(lang, i) for i in result.issues])))


def _show_alternatives(ts: TurnState) -> None:
    view = ts.set_view(ts.service.alternatives(ts.term_id))
    if view.alternatives:
        ts.ask(questions.build(ts, "choose_alternative"))
    else:
        ts.say(t(ts.lang, "alt_none"))


def _next_step(ts: TurnState, option: str, view: PlanView) -> Click:
    lang = ts.lang
    kind, _, ref = option.partition(":")
    label = questions.next_step_label(ts, view, option)
    line = f"[click: next step {option}]"
    if kind == "choose_elective":
        ts.ask(questions.build(ts, "choose_elective", ref))
    elif kind == "decide_retake":
        _student_ops(ts, [AddOp(code=ref.upper())])
    elif kind == "resolve_issue":
        diag = view.diagnostics
        if diag and (diag.relaxations or diag.drops):
            ts.ask(questions.build(ts, "relax"))
        else:
            ts.say(join([templates.issue_text(lang, i) for i in view.issues if i.code == ref]) + ".")
    elif kind == "show_timetable":
        ts.ui = "show_timetable"
        ts.say(t(lang, "ui_timetable"))
    elif kind == "show_alternatives":
        _show_alternatives(ts)
    elif kind == "finalize":
        finalize_plan(ts, Nothing())
    elif kind == "refresh_seats":
        refresh_seats(ts, Nothing())
    else:
        raise ClickError("invalid", "That is not an option of the question.")
    return Click(line, label)

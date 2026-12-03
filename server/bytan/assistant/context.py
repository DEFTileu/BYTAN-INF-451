"""What the model is given each turn (spec §8.5): the history, and the `<state>` block of the selected term."""

from __future__ import annotations

import math
import re
from datetime import datetime
from typing import Any

from bytan.assistant.runtime import TurnState
from bytan.db import MessageRow
from bytan.domain.plan import normalize_time
from bytan.schemas import PlanView

HISTORY_TURNS = 8  # §8.5: up to 8 turns, and 4 oldest go at a time so the cached prefix breaks less often
HISTORY_DROP = 4

STATUS_TEXT = {"available": "eligible", "provisional": "eligible (opens if its in-progress prerequisites pass)",
               "retake": "eligible (retake)", "no_sections": "no sections", "registered": "registered in the portal",
               "prereq_unknown": "prerequisites unconfirmed"}
VR_ROOM = re.compile(r"^VR\s*\d+\b", re.I)


def esc(text: str, limit: int = 2000) -> str:
    """Angle brackets are escaped, so a pasted `<state>` cannot pass for the real block; newlines are flattened."""
    return " ".join(text.split())[:limit].replace("<", "&lt;").replace(">", "&gt;")


def _names(refs) -> str:
    return ", ".join(f"{r.code} {esc(r.title, 60)}" for r in refs)


def _status(c) -> str:
    if c.status == "locked":
        return f"locked (needs {_names(c.missing)})" if c.missing else "locked"
    if c.status == "provisional" and c.provisional_for:
        return f"eligible (opens if {_names(c.provisional_for)} is passed)"
    return STATUS_TEXT.get(c.status, c.status)


def _ago(then: datetime, now: datetime) -> str:
    minutes = max(0, int((now - then).total_seconds() // 60))
    return f"{minutes} min ago"


def render_state(ts: TurnState, view: PlanView, other_terms: list[str]) -> str:
    ctx = ts.ctx()
    now = ts.env.clock()
    grades = {r.code: r.grade for r in ctx.rows if r.grade and not r.in_progress}
    account = ts.env.account
    year = account.year or math.ceil(view.term.semester / 2)
    earned = ctx.student.credits_earned
    seats = (f"seats refreshed {view.seats_checked_at:%H:%M} ({_ago(view.seats_checked_at, now)})"
             if view.seats_checked_at else "seats not refreshed")
    lines = [f'<state version="{view.version}" today="{ts.today().isoformat()}">',
             f"term: {view.term.label} · curriculum semester {view.term.semester} · mode={view.term.mode} · {seats}",
             f"student: {esc(ctx.student.program)} · year {year} · earned {earned} cr · "
             f"credit guide {view.credit_limit} (informational, never blocks)",
             f"reply_language: {ts.lang}",
             f"stage: {view.stage} · next: " + ("; ".join(a.replace(":", " ") for a in view.next_actions) or "none"),
             f"plan: {view.credits} cr"]
    chosen = {s.choice: s for s in view.slots if s.choice}
    for c in view.courses:
        if c.code in chosen:
            s = chosen[c.code]
            lines.append(f'  + slot {s.code} "{esc(s.group or "")}" · slot requirement: {s.credits} cr · '
                         f"chosen {c.code} {esc(c.title, 80)} · {c.credits} cr · {_status(c)}")
        else:
            lines.append(f"  + {c.code} {esc(c.title, 80)} · {c.credits} cr · {c.source} · {_status(c)}")
    for s in view.slots:
        if not s.choice:
            lines.append(f'  ! slot {s.code} "{esc(s.group or "")}" · {s.credits} cr · '
                         + ("left empty on purpose" if s.skipped else "not chosen"))
    for c in view.candidates[:6]:
        kind = f"retake candidate ({grades.get(c.code, '?')})" if c.kind == "retake" else f"{c.kind} candidate"
        lines.append(f"  ? {c.code} {esc(c.title, 80)} · {c.credits} cr · {kind} · not in plan")
    for e in view.excluded:
        lines.append(f"  - {e.code} {esc(e.title, 80)} · {e.credits} cr · removed from the plan")
    lines += [f"preferences: {_prefs(view)}", f"interests: {', '.join(view.interests) or 'none'}",
              f"timetable: {_timetable(view)}", f"alternatives: {_alternatives(view)} · repair proposal: {_repair(view)} · "
              f"final: {_final(view)} · issues: {_issues(view)}",
              f"other terms: {', '.join(other_terms) or 'none'}", "</state>"]
    return "\n".join(lines)


def _prefs(view: PlanView) -> str:
    p, out = view.preferences, []
    for f in p.free_days:
        out.append(f"{f.day} free ({'hard' if f.hard else 'soft'})")
    for key, pref in (("start >=", p.earliest_start), ("end <=", p.latest_end)):
        if pref:
            out.append(f"{key} {pref.time} ({'hard' if pref.hard else 'soft'})")
    out.extend(window_text(w) for w in p.day_windows)
    if p.avoid_instructors:
        out.append("avoid " + ", ".join(esc(n, 40) for n in p.avoid_instructors))
    if p.prefer_instructors:
        out.append("prefer " + ", ".join(esc(n, 40) for n in p.prefer_instructors))
    out.append("minimize gaps" if p.minimize_gaps else "gaps do not matter")
    return " · ".join(out)


def window_text(w: Any) -> str:
    """One day's window as <state> and the history say it: 'mon only: end <= 14:00 (soft), as early as possible'."""
    bounds = [f"{label} {normalize_time(raw) or raw}" for label, raw in (("start >=", w.earliest_start), ("end <=", w.latest_end)) if raw]
    out = f"{w.day} only: " + " and ".join(bounds) + (f" ({'hard' if w.hard else 'soft'})" if bounds else "")
    return out + (", " if bounds and w.bias else "") + (f"as {w.bias} as possible" if w.bias else "")


def _timetable(view: PlanView) -> str:
    tt = view.timetable
    if tt is None:
        return "none (preview: registration closed for this semester)" if view.term.mode == "preview" else "none yet"
    conflicts = sum(1 for i in view.issues if i.code == "timetable_conflict")
    out = ["incomplete (unplaced " + ", ".join(u.code for u in view.unplaced) + ")" if view.unplaced else "complete",
           f"{conflicts} conflicts", f"{tt.metrics.gaps} gaps", "days " + " ".join(tt.metrics.days)]
    if view.pins:
        out.append("pinned " + ", ".join(view.pins))
    registered = {sid for ids in view.registered.values() for sid in ids}
    vr = [f"{m.weekday} {m.section_id} {m.start}–{m.end} room {esc(m.room, 40)}"
          + (" (registered)" if m.section_id in registered else "")
          for m in tt.meetings if VR_ROOM.match(m.room.strip())]
    if vr:
        out.append("VR room labels: " + ", ".join(vr))
    occupied = occupied_hard_free_days(view)
    if occupied:
        out.append("hard free days still occupied: " + ", ".join(
            f"{m['day']} {m['section']}" + (" (registered)" if m["registered"] else "") for m in occupied))
    return " · ".join(out)


def occupied_hard_free_days(view: PlanView) -> list[dict[str, str | bool]]:
    if view.timetable is None:
        return []
    hard_days = {f.day for f in view.preferences.free_days if f.hard}
    registered = {sid for ids in view.registered.values() for sid in ids}
    return [{"day": day, "section": sid, "registered": sid in registered}
            for day, sid in dict.fromkeys((m.weekday, m.section_id)
                                          for m in view.timetable.meetings if m.weekday in hard_days)]


def _alternatives(view: PlanView) -> str:
    return ", ".join(f"{a.id} ({'/'.join(a.labels)})" for a in view.alternatives) or "none"


def _repair(view: PlanView) -> str:
    r = view.repair
    return "none" if r is None else "; ".join(f"{old} -> {', '.join(new)}" for old, new in r.replaced.items()) or "open"


def _final(view: PlanView) -> str:
    f = view.final
    return "none" if f is None else "built, outdated" if f.outdated else f"built ({len(f.rows)} sections)"


def _issues(view: PlanView) -> str:
    return ", ".join(f"{i.code}{' ' + i.ref if i.ref else ''}" for i in view.issues if i.severity != "info") or "none"


def user_content(state: str, text: str) -> str:
    return f"{state}\n<message>{esc(text)}</message>"


# ---------- history ----------

def action_line(payload: dict[str, Any]) -> str:
    actions = (payload.get("v2") or {}).get("actions") or []
    return f"[actions: {'; '.join(actions)}]" if actions else ""


def asked_line(payload: dict[str, Any]) -> str:
    """A clarify question the model asked is shown on a card, not in the reply text; the click that answers it
    ('The student chose: ...') only makes sense when the model can see what was asked."""
    q = (payload.get("v2") or {}).get("question")
    if not q or q.get("purpose") != "clarify":
        return ""
    return f"[asked: {esc(q['title'], 160)} options: {' | '.join(esc(o['label'], 60) for o in q['options'])}]"


def history(messages: list[MessageRow]) -> list[dict[str, str]]:
    """The earlier turns as chat messages. A turn is a user message and the reply to it. Over 8 turns, the 4
    oldest go (and 4 more each time the window fills again), so the prefix changes rarely."""
    turns: list[list[MessageRow]] = []
    for m in messages:
        if m.role == "user" or not turns:
            turns.append([])
        turns[-1].append(m)
    if len(turns) > HISTORY_TURNS:
        turns = turns[HISTORY_DROP * math.ceil((len(turns) - HISTORY_TURNS) / HISTORY_DROP):]
    out = []
    for turn in turns:
        for m in turn:
            if m.role == "user":
                out.append({"role": "user", "content": ((m.payload or {}).get("v2") or {}).get("click") or m.text})
            else:
                lines = [m.text, action_line(m.payload or {}), asked_line(m.payload or {})]
                out.append({"role": "assistant", "content": "\n".join(x for x in lines if x)})
    return out

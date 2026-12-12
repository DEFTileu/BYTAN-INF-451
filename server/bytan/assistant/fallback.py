"""Keyword router for turns without an OpenRouter key. It picks the same tools the LLM would and
fills a templated answer from their results. English answers only for now; ru/kk keywords route,
but the sentences stay English."""

import re
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

from bytan.assistant.tools import ToolResult

# Step arguments: a dict, None (skip this step), or a function of the results so far.
Args = dict[str, Any] | Callable[[dict[str, ToolResult]], dict[str, Any] | None] | None


@dataclass
class Plan:
    intent: str
    steps: list[tuple[str, Args]]
    code: str | None = None


CODE = re.compile(r"\b([A-Za-z]{3}\d{3})\b")
LOCKED = re.compile(r"why|locked|prereq|почему|неге")
ELIGIBLE = re.compile(r"eligible|can i take|могу ли")
PREFS = re.compile(r"before\s+\d|free\s+(?:mon|tue|wed|thu|fri|sat)|без пар")
BUILD = re.compile(r"timetable|schedule|расписан|кесте")
REPLACE = re.compile(r"instead of|rather than|replace|вместо|замен|исключ|(?:without|not|except|без)\s+[a-z]{3}\d{3}")
SUGGEST = re.compile(r"suggest|elective|recommend|посоветуй|ұсын")
PLAN = re.compile(r"\bplan\b|\bleft\b|осталось|remaining|(?:какие|какой).*(?:курс|предмет).*(?:доступ|можно)")


def _prefs(lower: str) -> dict[str, Any] | None:
    prefs: dict[str, Any] = {}
    if hour := re.search(r"before\s+(\d{1,2})", lower):
        prefs["earliest_start"] = f"{int(hour.group(1)):02d}:00"
    if days := re.findall(r"free\s+(mon|tue|wed|thu|fri|sat)", lower):
        prefs["free_days"] = list(dict.fromkeys(days))
    return prefs or None


def route(text: str) -> Plan:
    lower = text.lower()
    match = CODE.search(text)
    code = match.group(1).upper() if match else None
    course_codes = list(dict.fromkeys(m.upper() for m in CODE.findall(text)))
    build_args = {"course_codes": course_codes} if course_codes else {}

    if code and LOCKED.search(lower):
        return Plan("explain", [("explain_locked_course", {"code": code}),
                                ("get_prerequisites", {"code": code})], code=code)
    if code and ELIGIBLE.search(lower):
        return Plan("eligibility", [("check_eligibility", {"code": code})], code=code)
    if (BUILD.search(lower) or PREFS.search(lower)) and REPLACE.search(lower):
        return Plan("clarify_build", [])
    if PREFS.search(lower):
        return Plan("preferences", [("update_preferences", _prefs(lower)),
                                    ("build_timetable", build_args),
                                    ("ask_question", _ask_save)])
    if BUILD.search(lower):
        return Plan("build", [("build_timetable", build_args)])
    if SUGGEST.search(lower):
        return Plan("suggest", [("get_recommendation_candidates", {}),
                                ("recommend_courses", {"limit": 5}),
                                ("check_selection", _pick_sections)])
    if code:
        return Plan("details", [("get_course_details", {"code": code})], code=code)
    if PLAN.search(lower):
        return Plan("plan", [("get_student_context", {}), ("get_available_courses", {})])
    return Plan("help", [("get_student_context", {})])


def _ask_save(results: dict[str, ToolResult]) -> dict[str, Any] | None:
    built = results.get("build_timetable")
    if not built or not built.variants:
        return None
    return {"title": "Which timetable do you want to save?",
            "options": [{"id": v.id, "label": f"Variant {v.id}",
                         "meta": "no conflicts" if not v.conflicts else f"{len(v.conflicts)} conflicts"}
                        for v in built.variants]}


def _pick_sections(results: dict[str, ToolResult]) -> dict[str, Any] | None:
    picked = results.get("recommend_courses")
    ids = picked.data.get("section_ids", [])[:2] if picked else []
    return {"section_ids": ids} if ids else None


def _build_sentence(result: ToolResult | None) -> str:
    if result is None:
        return ""
    if result.variants:
        best = result.variants[0]
        state = "no conflicts" if not best.conflicts else f"{len(best.conflicts)} conflicts"
        return (f"I built {len(result.variants)} timetable variants; Variant {best.id} has {state}. "
                "Pick one in the timetable pane to save it.")
    return "I could not build a conflict-free timetable for your study plan."


def answer(plan: Plan, results: dict[str, ToolResult]) -> str:
    if any(r.status == "insufficient_data" for r in results.values()):
        return "I need your transcript for that. Sign in with SDU to import it, then ask again."

    if plan.intent == "clarify_build":
        return "Please send a new request like: Build a timetable for MAT271 and INF361, listing only the courses you want."

    if plan.intent == "explain":
        explain = results["explain_locked_course"]
        if explain.status != "ok":
            return explain.note
        if "grade" in explain.data:
            return f"You already passed {plan.code} with {explain.data['grade']}."
        check = explain.data.get("check", {})
        if check.get("eligible") is None:
            return (f"I can't tell whether {plan.code} is locked: SDU doesn't publish its prerequisites. "
                    "Check them in the SDU portal.")
        if explain.card and explain.card.kind == "locked":
            return f"{plan.code} is locked for you. {check.get('reason', '')}".strip()
        if check.get("eligible"):
            return f"{plan.code} is open for you. {check.get('reason', '')}".strip()
        return f"{plan.code}: {check.get('reason', explain.note)}"

    if plan.intent == "eligibility":
        eligible = results["check_eligibility"]
        if eligible.status != "ok":
            return eligible.note
        return f"{plan.code}: {eligible.data.get('check', {}).get('reason', eligible.note)}"

    if plan.intent == "preferences":
        saved = results.get("update_preferences")
        head = f"Saved your preferences ({saved.note}). " if saved and saved.status == "ok" else ""
        return head + _build_sentence(results.get("build_timetable"))

    if plan.intent == "build":
        return _build_sentence(results.get("build_timetable"))

    if plan.intent == "suggest":
        picked = results.get("recommend_courses")
        if not picked or not picked.card:
            return "No elective matches your transcript right now."
        items = picked.card.data["items"]
        names = ", ".join(i["code"] for i in items)
        reason = items[0]["reasons"][0] if items and items[0]["reasons"] else ""
        text = f"I suggest {names}. {reason}".strip()
        check = results.get("check_selection")
        if check and check.card and check.card.kind == "conflict":
            text += f" Taken together they conflict ({check.note})."
        return text

    if plan.intent == "details":
        card = results["get_course_details"].card
        if card is None:
            return results["get_course_details"].note
        c = card.data
        return f"{c['code']} {c['title']} is a {c['kind']} course worth {c['credits']} credits, from {c['department']}."

    if plan.intent == "plan":
        context = results["get_student_context"].card
        n = len(context.data["courses"]) if context else 0
        credits = context.data["credits"] if context else 0
        limit = context.data["credit_limit"] if context else 0
        available = results.get("get_available_courses")
        codes = available.data.get("codes", []) if available else []
        if results["get_student_context"].data.get("plan_status") == "demo_draft_not_registered":
            text = (f"Your demo draft has {n} suggested courses, {credits} of {limit} credits. "
                    "None are registered: you can choose courses when building your timetable.")
        else:
            text = f"You have {n} courses in your plan, {credits} of {limit} credits."
        return text + (f" Open to you next: {', '.join(codes)}." if codes else "")

    return ("I can check eligibility, explain locked courses, suggest electives and build timetables. "
            "Try: 'Build a conflict-free timetable' or 'Why is INF451 locked?'")

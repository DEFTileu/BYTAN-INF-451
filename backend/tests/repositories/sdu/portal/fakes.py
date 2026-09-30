"""A fake portal session and invented responses shaped like the real ones."""

from __future__ import annotations

import json
from typing import Dict, List, Mapping, Optional

from app.core.errors import DataUnavailableError

COURSE_REG_PAGE = (
    "<html><body><select id='selectTrack'>"
    "<option value='7'>Track A</option><option value='9' selected>Track B</option>"
    "</select><a href='logout.php'>Log out</a></body></html>"
)

LOGIN_PAGE = "<html><form action='loginAuth.php'><input name='u'></form></html>"

_BUTTON = (
    "<a class='button' onclick=\"ShowAvailableAllSections({{ sentFrom :'NewReqByProgram', "
    "dersKod:'{code}', progCode:1, progYear:2024, progTrack:'TRACK0'}}); return false;\">Choose</a>"
)
_ELECTIVE_BUTTON = (
    "<a class='button' onclick=\"ShowElectiveCoursesByElCode({ muf_sq_id:5, "
    "group_title:'Elective 1'}); return false;\">Choose</a>"
)


def row(
    code: str,
    name: str,
    credits: int,
    grade: str = "",
    requisites: str = "",
    style: str = "",
    button: str = "",
    elective: bool = False,
) -> str:
    marker = "<span title='Elective course'>*</span>" if elective else ""
    reqs = "".join(
        f"<span title='{part.strip()}'>{part.strip()}</span>"
        for part in requisites.split(",")
        if part.strip()
    )
    return (
        f"<tr style='{style}'><td class='clsTd'>1</td><td class='clsTd'>{code}</td>"
        f"<td class='clsTd'>{marker}{name}</td><td class='clsTd'></td>"
        f"<td class='clsTd'>2</td><td class='clsTd'>1+0</td>"
        f"<td class='clsTd'>{credits}</td><td class='clsTd'>5</td>"
        f"<td class='clsTd'>{grade}</td><td class='clsTd'>{reqs}</td>"
        f"<td class='clsTd'>{button}</td></tr>"
    )


def semester(number: int, *rows: str) -> str:
    return (
        f"<table><tr><td><div class='num'>{number}</div></td></tr><tr><td>"
        "<table class='clsTbl'><tr><td class='clsTd'>header</td></tr>"
        + "".join(rows)
        + "</table></td></tr></table>"
    )


def curriculum_html() -> str:
    passed = "color:#009900"
    return semester(
        1,
        row("ZZZ 101", "Fake Basics", 3, "A", style=passed),
        row("ZZZ 102", "Fake Maths", 4, "F"),
    ) + semester(
        2,
        row("ZZZ 201", "Fake Structures", 3, "IP", requisites="ZZZ 101"),
        row(
            "ZZZ 202",
            "Fake Systems",
            3,
            "",
            requisites="ZZZ 101",
            button=_BUTTON.format(code="ZZZ 202"),
        ),
        row(
            "ZZZ 203",
            "Fake Options",
            3,
            "",
            requisites="ZZZ 101 or ZZZ 102",
            button=_BUTTON.format(code="ZZZ 203"),
        ),
        row("ZZZ 3XX", "Elective slot", 3, "", button=_ELECTIVE_BUTTON, elective=True),
        row("ZZZ 301", "Fake Future", 3, ""),
    )


def search_response(code: str, section_id: str) -> str:
    node = {
        "DERS_SOBE_ID": section_id,
        "DERS_KOD": code,
        "SECTION": "01",
        "TYPE": "N",
        "TEACHER": "T. Teacher",
        "QUOTA": "30",
        "STUD_COUNT": "12",
        "SCHEDULE": "Пн 09:30–10:20",
    }
    body = {"CODE": "1", "DATA": "<div class='desc'>x</div>", "DATA2": [{section_id: node}]}
    return "﻿" + json.dumps(body, ensure_ascii=False, indent=1)


class FakePortal:
    """Records every request; answers from ``sections`` and the constants above."""

    def __init__(
        self,
        curriculum: Optional[str] = None,
        sections: Optional[Dict[str, str]] = None,
        error: Optional[Exception] = None,
    ) -> None:
        self.curriculum = curriculum if curriculum is not None else curriculum_html()
        self.sections = sections or {
            "ZZZ 202": search_response("ZZZ 202", "11"),
            "ZZZ 203": search_response("ZZZ 203", "12"),
        }
        self.error = error
        self.gets: List[Mapping[str, str]] = []
        self.posts: List[Mapping[str, str]] = []

    def get(self, params: Mapping[str, str]) -> str:
        self.gets.append(dict(params))
        if self.error is not None:
            raise self.error
        return COURSE_REG_PAGE

    def post(self, data: Mapping[str, str]) -> str:
        self.posts.append(dict(data))
        if self.error is not None:
            raise self.error
        if data["action"] == "ShowSearchTypesChanged":
            return "﻿" + json.dumps({"CODE": "1", "DATA": self.curriculum})
        return self.sections[data["dk"]]


def unreachable() -> DataUnavailableError:
    return DataUnavailableError("portal unreachable")

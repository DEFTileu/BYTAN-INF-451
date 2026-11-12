"""Local intent classification with an explicit confidence, so the paid model is a fallback."""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Literal

from app.ai.orchestration.schedule_preferences import preference_delta, remove_preference_spans
from app.ai.schemas.assistant_plan import AssistantPlan

NEGATION = re.compile(
    r"(?<![\w'])(?:not|no|never|without|cannot|(?:can|don|doesn|won|isn|shouldn)['’]?t|"
    r"не(?!\s+(?:қажет|керек)(?!\w))(?!\s+\w+\s+ли(?!\w))|нет(?!\s+ли(?!\w))|нельзя|без|емес|жоқ|болмайды)(?![\w'])|"
    r"(?:құрастыр|құр|тексер)(?:ма|ме)|көрсетпе",
    re.IGNORECASE,
)

# The pre-widening patterns. ``candidate`` on a low-confidence result keeps this conservative
# reading, because the native agent offline plan consumes it for free-text answers.
FAMILIES = (
    (
        "check_draft",
        r"\bconflicts?\b(?!\s+of\s+interest)|\bcheck\w*\b.*\bdraft\b|(?<!\w)конфликт\w*|"
        r"проверь.*черновик",
    ),
    (
        "build_timetable",
        r"\b(?:schedule|timetable|build)\b|\bmake\b.*\bplan\b|(?<!\w)расписан\w*|"
        r"(?<!\w)расп(?!\w)|(?<!\w)(?:собери|составь|построй)(?!\w)|(?<!\w)кесте\w*|"
        r"(?<!\w)құрастыр\w*|(?<!\w)құр(?!\w)",
    ),
    (
        "list_sections",
        r"\b(?:sections?|quotas?|seats?)\b|(?<!\w)(?:групп|секци|квот|орын|бөлім)\w*|"
        r"(?<!\w)мест(?:а|о|ах|у|ам)?(?!\w)",
    ),
    ("list_courses", r"list courses|available courses|what courses|какие курсы|қандай курс"),
    (
        "check_eligibility",
        r"\beligible\b|\bcan i take\b|\bprerequisites?\b|жарам|аламын|"
        r"можно.*(?:взять|курс)|пререквизит|доступен",
    ),
)

_CHECK = r"\b(?:check|verify|validate|review|inspect|audit)\w*\b"
_OK = r"(?:ok|okay|fine|valid|correct|good|right|feasible|workable|wrong|compatible)"
_PLAN = r"(?:timetable|schedule|selection|draft|choices|picks)"

# Patterns whose words are specific enough to route on their own.
STRONG = (
    (
        "check_draft",
        FAMILIES[0][1]
        + r"|"
        + _CHECK
        + r".*\b(?:timetable|schedule|selection|picks|choices)\b|"
        + _CHECK
        + r".*\b(?:my|selected|chosen|picked|saved)\s+(?:\w+\s+)?(?:courses|sections|classes)\b|"
        r"\b(?:is|are|does)\b.*\b" + _PLAN + r"\b.*\b" + _OK + r"\b|"
        r"\b" + _PLAN + r"\b.*\b(?:is|are|looks?|seems?)\s+" + _OK + r"\b|"
        r"\bany\s+(?:problems?|issues?|errors?|collisions?)\b.*\b" + _PLAN + r"\b|"
        r"(?<!\w)(?:проверь\w*|проверит\w*|посмотри\w*|проанализируй\w*)(?!\w).*"
        r"(?:расписан|черновик|выбранн|сохран|мои\s+(?:курс|пар|групп))|"
        r"(?<!\w)(?:проблем|ошиб|коллизи)\w*.*расписан|"
        r"(?<!\w)расписан\w*.*(?:проблем|ошиб|коллизи|корректн|валидн|правильн)\w*|"
        r"(?<!\w)(?:кесте|таңдаған|таңдалған|сақтаған|сақталған)\w*.*тексер|"
        r"тексер\w*.*(?:кесте|таңдаған|таңдалған|сақтаған)|"
        r"(?<!\w)кесте\w*.*(?:қате|мәселе|дұрыс)",
    ),
    ("build_timetable", FAMILIES[1][1] + r"|\braspisan\w*"),
    (
        "list_sections",
        FAMILIES[2][1]
        + r"|(?<!\w)(?:бос\s+(?:орын|топ)|қанша\s+орын)|\bkvot\w*|(?<!\w)орын\w*\s+қалды",
    ),
    (
        "list_courses",
        FAMILIES[3][1] + r"|"
        r"\bcatalog\w*|(?<!\w)(?:каталог\w*|какие предметы|қандай пәндер)|"
        r"\b(?:course list|courses list|list of (?:\w+ ){0,2}courses)\b|"
        r"\b(?:what|which)\s+(?:\w+\s+){0,2}(?:courses|subjects|electives|disciplines|modules)\b|"
        r"\b(?:courses|subjects|electives|disciplines|modules)\b.{0,40}"
        r"\b(?:offered|available|on offer|are there|do you have|do we have)\b|"
        r"\b(?:offered|available|open)\s+(?:\w+\s+)?(?:courses|subjects|electives|disciplines)\b|"
        r"\b(?:show|list|display|browse|view|see)\s+(?:me\s+)?(?:all\s+)?(?:the\s+)?"
        r"(?:available\s+|open\s+|offered\s+|elective\s+)?(?:courses|subjects|electives|offerings?)\b|"
        r"\bwhat(?:'s|\s+is)\s+(?:offered|available|on\s+offer)\b|\bofferings?\b|\belectives?\b|"
        r"(?<!\w)какие\s+(?:\w+\s+)?(?:курсы|предметы|дисциплины|электив\w*)|"
        r"(?<!\w)(?:курсы|предметы|дисциплины|электив\w*)\s+(?:доступн\w*|предлагаются|есть)|"
        r"(?<!\w)(?:доступные|предлагаемые|все)\s+(?:курсы|предметы|дисциплины)|"
        r"(?<!\w)(?:покажи|выведи|дай|покажите)\s+(?:мне\s+)?(?:все\s+)?(?:доступные\s+)?"
        r"(?:курсы|предметы|дисциплины)|(?<!\w)перечень\s+(?:курсов|предметов)|"
        r"(?<!\w)список\s+(?:\w+\s+)?(?:курс|предмет|дисциплин)\w*|(?<!\w)курс\w*\s+списо\w*|"
        r"(?<!\w)қандай\s+(?:\w+\s+)?(?:курс|пән|дисциплин|элективт)\w*|"
        r"(?<!\w)(?:курстар|пәндер|дисциплиналар)\s+(?:бар|ұсынылады|ашық|қолжетімді)|"
        r"(?<!\w)(?:барлық|қолжетімді|ашық)\s+(?:курс|пән)\w*|"
        r"(?<!\w)(?:курстарды|пәндерді)\s+көрсет|"
        r"(?<!\w)(?:курс\w*|пән\w*)\s+тізім\w*|(?<!\w)тізім\w*\s+(?:курс|пән)\w*",
    ),
    (
        "check_eligibility",
        r"\bprerequisites?\b|пререквизит|\bpre-?req\w*|\bprerekvizit\w*|"
        r"(?<!\w)(?:пре-?рек|пререки|прер[еи]квизит|препреквизит)\w*|"
        r"(?<!\w)алдын\s+ала\s+(?:талап|шарт)\w*|(?<!\w)предварительн\w+\s+требовани\w*",
    ),
)

# Wording that is only a course question when the message is about a course: "ready for the
# exam", "able to log in", "free places in the dormitory" or "my exam times overlap" are not.
_COURSE_VERBS = (
    r"(?:take|enrol\w*|enroll\w*|register|sign\s*up|join|get\s+into|study|do|start|apply)"
)
CONTEXTUAL = (
    (
        "check_draft",
        r"\b(?:clash|overlap|collid|collision)\w*|\bdouble[- ]?book\w*|\bincompatib\w*|"
        r"\b(?:same|identical)\s+(?:time|slot)s?\b|\bat\s+the\s+same\s+time\b|"
        r"(?<!\w)(?:пересе[кч]|наклад|наложен|совпада|перекрыва|перекрыт|налез|мешают)\w*|"
        r"(?<!\w)(?:одновременно|совместим\w*)|(?<!\w)в\s+одно\s+(?:и\s+то\s+же\s+)?время|"
        r"друг\s+на\s+друга|\b(?:peresech|nalozh)\w*|"
        r"(?<!\w)одинаков\w*\s+(?:время|час)|(?<!\w)в\s+один\s+(?:и\s+тот\s+же\s+)?"
        r"(?:час|день|слот)|(?<!\w)(?:дублир|сочета|уживаю|стыкуют|помеща)\w*|"
        r"\b(?:simultaneous\w*|duplicate\w*|line\s+up|fit\s+together)\b|"
        r"\bsame\s+day\s+and\s+time\b|"
        r"(?<!\w)(?:нет|есть)\s+ли\s+(?:\w+\s+)?(?:проблем|ошиб|накладк|коллизи)\w*|"
        r"(?<!\w)(?:всё|все)\s+ли\s+(?:ок|окей|нормально|хорошо|в\s+порядке|правильно|корректно)|"
        r"(?<!\w)(?:қайшылық|қабаттас|қабатта|қиылыс|қақтығыс)\w*|"
        r"(?<!\w)бір\s+уақытта|(?<!\w)сәйкес\s+(?:кел|емес)\w*",
        "schedule",
    ),
    (
        "list_sections",
        r"\b(?:groups?|capacity)\b|\b(?:open|free|available|left|remaining)\s+"
        r"(?:places?|spots?|slots?|spaces?)\b|"
        r"\bhow\s+many\s+(?:\w+\s+){0,2}(?:left|free|places?|spots?)\b|"
        r"\btime\s*slots?\b|\b(?:lecture|practice|lab|tutorial)\s+(?:time|times|slots?|hours)\b|"
        r"\bwhich\s+(?:groups?|lectures?|practices?|labs?|tutorials?)\b|"
        r"(?<!\w)(?:топ|вместимост|сыйымдылық|слот|заполнен|вакан)\w*|"
        r"(?<!\w)свободн\w*\s+мест|(?<!\w)сколько\s+(?:\w+\s+)?(?:свободн\w*|осталось)|"
        r"(?<!\w)какие\s+(?:\w+\s+)?(?:группы|секции|потоки|лекции|практики)|"
        r"(?<!\w)свободно\s+ли|(?<!\w)есть\s+ли\s+(?:\w+\s+)?(?:мест|свободн)\w*",
        "course",
    ),
    (
        "check_eligibility",
        r"\beligib\w+|\bcan\s+i\s+take\b|жарам|аламын|аламыз|(?<!\w)алам\s+ба|"
        r"можно.*(?:взять|курс)|доступен|\bmozhno\b|"
        r"(?<!\w)өте\s+ал(?:ам(?:ын|ыз)|ас(?:ың|ыз)|ады|маймын|маймыз|майсың|майсыз)(?!\w)|"
        r"\b(?:can|could|may|might|will)\s+(?:i|we)\s+(?:already\s+|even\s+|"
        r"actually\s+|now\s+|still\s+)?" + _COURSE_VERBS + r"\b|"
        r"\bdo\s+i\s+(?:qualify|meet|satisfy|fulfil\w*)\b|\bqualif\w+|"
        r"\bam\s+i\s+(?:\w+\s+){0,2}(?:allowed|able|eligible|ready|qualified|prepared|permitted)\b|"
        r"\bwill\s+i\s+be\s+(?:able|allowed)\b|\bable\s+to\s+(?:take|enrol\w*|register|sign)\b|"
        r"\bwhat\s+(?:do\s+i|must\s+i|should\s+i)\s+(?:need|pass|complete|finish)\b.*"
        r"\b(?:first|before)\b|\bneed\b.{0,30}\bbefore\b|"
        r"\bbefore\s+(?:i\s+can\s+)?(?:taking|take|enrol\w*|register\w*|signing\s+up)\b|"
        r"\bmissing\s+(?:prereq\w*|prerequisites?|requirements?)\b|"
        r"\ballowed\s+to\s+(?:take|enrol\w*|enroll\w*|register|sign)\b|"
        r"\bis\s+it\s+(?:possible|allowed|ok(?:ay)?)\s+to\s+(?:take|enrol\w*|enroll\w*|register|"
        r"sign)\b|\b(?:meet|satisf\w+|fulfil\w*)\b.*\b(?:requirements?|prereqs?|prerequisites?)\b|"
        r"\bpermission\s+to\s+(?:take|enrol\w*|register)\b|"
        r"(?<!\w)(?:могу\s+ли|записы?ваться|записаться|записатся|записаца|"
        r"за?ре[гджс]\w*ться|регистрироваться)(?!\w)|"
        r"(?<!\w)(?:смогу|получится|удастся|разрешат|пустят|допустят|допускают|подойду|подхожу|"
        r"соответствую|готов)\s+ли|(?<!\w)(?:допускается|допускают)(?!\w)|"
        r"(?<!\w)(?:есть|открыт)\s+ли\s+(?:у\s+меня\s+)?(?:доступ|допуск|право|разрешение)|"
        r"(?<!\w)(?:нужно|надо|обязательно|требуется)\s+ли\s+(?:\w+\s+){0,2}"
        r"(?:сдать|пройти|сначала|предварительно|закончить|иметь)|"
        r"(?<!\w)что\s+(?:нужно|надо|необходимо|требуется)\s+(?:сдать|пройти|иметь|закончить|"
        r"выполнить)|(?<!\w)(?:сначала|предварительно)\s+(?:\w+\s+){0,2}(?:сдать|пройти)|"
        r"(?<!\w)могу\s+(?:я\s+)?(?:взять|записаться|выбрать)|"
        r"(?<!\w)(?:допущен|допуск|разрешен|разрешён|разрешено)\w*|"
        r"(?<!\w)(?:хватает|хватит|достаточно)\s+ли|"
        r"(?<!\w)(?:имею|есть)\s+ли\s+(?:я\s+)?право|"
        r"(?<!\w)(?:алуыма|алсам|жазылсам|тіркелсем|таңдасам)\s+(?:\w+\s+)?бол\w*|"
        r"(?<!\w)бола\s+ма|(?<!\w)(?:алдымен|алдын\s+ала|бұрын)\b.*\bқажет|"
        r"(?<!\w)дайын\s+ба|(?<!\w)неге\s+(?:\w+\s+)?(?:ала|жазыла|тіркеле)\s+алмаймын|"
        r"(?:жазылуға|тіркелуге|алуға)\s+болады|(?<!\w)рұқсат\w*|"
        r"(?<!\w)(?:алуға|жазылуға)\s+мүмкін\s+бе|(?<!\w)құқ\w*",
        "course",
    ),
)

# Eligibility needs a course noun or a code; "semester", "term", "class" or "practice" alone
# could be about an exchange, a club or an internship.
COURSE_NOUN = re.compile(
    r"\b(?:courses?|subjects?|modules?|electives?)\b|"
    r"(?<!\w)(?:курс|предмет|дисциплин|пән)\w*",
    re.IGNORECASE,
)
COURSE_WORD = re.compile(
    r"\b(?:courses?|class(?:es)?|subjects?|modules?|lectures?|practices|electives?|"
    r"semesters?|terms?)\b|(?<!\w)(?:курс|предмет|дисциплин|лекци|практик|семестр|"
    r"пән|дәріс|сабақ)\w*",
    re.IGNORECASE,
)
SCHEDULE_WORD = re.compile(
    r"\b(?:timetables?|schedules?|drafts?|selections?|picks|choices|sections?|groups?)\b|"
    r"(?<!\w)(?:расписан|черновик|выбор|групп|секци|занят|кесте|топ|бөлім|таңдау)\w*|"
    r"(?<!\w)пар(?:а|ы|у|ами|ах)?(?!\w)",
    re.IGNORECASE,
)
EXAM = re.compile(
    r"\b(?:exams?|finals?|midterms?|quiz\w*)\b|(?<!\w)(?:экзамен|зач[её]т|сесси|"
    r"емтихан)\w*",
    re.IGNORECASE,
)

_LATIN_TO_CYRILLIC = {
    "a": "а", "b": "б", "c": "с", "d": "д", "e": "е", "f": "ф", "g": "г", "h": "х", "i": "и",
    "j": "ж", "k": "к", "l": "л", "m": "м", "n": "н", "o": "о", "p": "п", "q": "к", "r": "р",
    "s": "с", "t": "т", "u": "у", "v": "в", "w": "в", "x": "х", "y": "й", "z": "з",
}  # fmt: skip
_LOOKALIKES = str.maketrans("АВЕКМНОРСТХУавекмнорстху", "ABEKMHOPCTXYabekmhopctxy")
# Three letters then three digits is the SDU code shape (CSS105, PHY 101). The words below are not
# course prefixes even though they have that shape ("gym 204", "for 300").
_NOT_A_PREFIX = frozenset(
    [
        "gym",
        "for",
        "the",
        "and",
        "all",
        "any",
        "top",
        "max",
        "min",
        "per",
        "one",
        "two",
        "out",
        "get",
        "you",
        "not",
        "has",
        "was",
        "buy",
        "pay",
        "set",
        "new",
        "old",
        "day",
        "age",
        "now",
        "can",
        "hall",
        "die",
        "вес",
        "все",
        "как",
        "кто",
        "сто",
        "нет",
        "www",
        "usb",
        "pdf",
        "kzt",
        "usd",
        "eur",
        "rub",
        "gbp",
        "cny",
        "try",
        "sms",
        "atm",
        "gpa",
        "pin",
        "url",
        "api",
        "cpu",
        "gpu",
        "ram",
        "ssd",
        "hdd",
        "lan",
        "vpn",
        "doc",
        "aud",
        "apt",
        "ауд",
        "кзт",
        "руб",
    ]
)
_PLACE_WORDS = frozenset(
    [
        "room",
        "gate",
        "gym",
        "hall",
        "floor",
        "block",
        "building",
        "bldg",
        "office",
        "desk",
        "seat",
        "ауд",
        "аудитория",
        "каб",
        "кабинет",
        "этаж",
        "шкаф",
        "корпус",
        "комната",
        "бөлме",
        "қабат",
        "no",
        "номер",
        "aud",
        "apt",
        "dorm",
        "общежитие",
    ]
)
_CODE_SHAPE = re.compile(
    r"(?<![A-Za-zА-Яа-яЁё])([A-Za-zАВЕКМНОРСТХУавекмнорстху]{3}|[А-Яа-яЁё]{3})(\s?)(\d{3})(?!\d)"
)
_catalog_prefixes: dict[str, frozenset[str]] = {}


def _known_prefixes() -> frozenset[str]:
    """Letter prefixes of the loaded catalog, in Latin and in the Cyrillic students type."""
    if "known" not in _catalog_prefixes:
        known: set[str] = set()
        try:
            from app.repositories.fixtures import FixtureRepository

            for code in FixtureRepository().catalog().courses:
                if match := re.match(r"[A-Za-z]+", code):
                    latin = match.group(0).lower()
                    known.add(latin)
                    known.add("".join(_LATIN_TO_CYRILLIC.get(ch, ch) for ch in latin))
        except Exception:  # no catalog means only the shape rule applies, never a crash
            known = set()
        _catalog_prefixes["known"] = frozenset(known)
    return _catalog_prefixes["known"]


def has_course_code(message: str) -> bool:
    """A catalog prefix, or three Latin letters stuck to three digits / written in capitals.

    "room 204", "gate 123" and two-letter prefixes such as "IT 101" are not course codes.
    """
    for found in _CODE_SHAPE.finditer(message):
        letters, gap = found.group(1), found.group(2)
        folded = letters.lower()
        if folded in _NOT_A_PREFIX:
            continue
        before = re.search(r"(\w+)\W*$", message[: found.start()])
        if before and before.group(1).lower() in _PLACE_WORDS:
            continue
        latin = letters.translate(_LOOKALIKES)
        if folded in _known_prefixes() or (
            latin.isascii()
            and (not gap or latin.isupper() or letters.isupper() or COURSE_NOUN.search(message))
        ):
            return True
    return False


# Phrasings that only make sense about a named course. Without a code there is nothing to check,
# so the same words ("why is it locked", "when does it meet") route nowhere.
#
# "Why is INF451 locked" and "what do I need before INF451" are answered by the eligibility
# check, which names the missing prerequisite. "Tell me about INF451" has no course-details tool in
# the chat; eligibility is the closest deterministic answer.
CODE_ELIGIBILITY = re.compile(
    r"\b(?:un)?lock\w*|\bblock(?:ed|ing)\b|(?<!\w)(?:закрыт|заблокирован|блокиру)\w*|"
    r"(?<!\w)(?:жабық|жабылған|бұғатталған|блокталған)|"
    r"\b(?:tell me (?:more )?about|what do you know about|(?:info|information|details?) "
    r"(?:about|on|for))\b|(?<!\w)(?:расскажи(?:те)?|информаци\w*)\s+(?:мне\s+)?(?:про|о|об)(?!\w)|"
    r"туралы\s+(?:айт|ақпарат)|"
    r"\brequire\w*|\bneed\b.*\b(?:before|to\s+(?:take|pass|have|complete))\b|"
    r"\b(?:have|get)\s+(?:access|permission)\b|\bam\s+i\s+ready\b|"
    r"(?<!\w)требу\w*|(?<!\w)что\s+(?:нужно|надо|необходимо)\b|(?<!\w)доступ\w*|"
    r"(?<!\w)талап\w*|(?<!\w)не\s+қажет|(?<!\w)қажет\s+пе|"
    r"\b(?:ready|qualif\w+|prepared|suitable)\b|"
    r"\b(?:can|may|could|will)\s+i\s+(?:\w+\s+){0,2}(?:take|taking|do|sign|register|enrol\w*|"
    r"join|attend|study|apply)\b|"
    r"(?<!\w)(?:готов\w*|подход\w*|подойд\w*|соответств\w*|хватит|хватает|смогу|получится|"
    r"удастся|разреш\w*|допуск\w*|допуст\w*|пуст\w*|можно|могу)(?!\w)|"
    r"(?<!\w)(?:нужно|надо)\s+ли|(?<!\w)(?:құқ\w*|дайын\w*|алуыма|жазыл\w*|тіркел\w*|өте\s+ал\w*|керек|"
    r"мүмкін)",
    re.IGNORECASE,
)
CODE_SECTIONS = re.compile(
    r"\bwhen\s+(?:does|do|is|are)\b|\bwhat\s+time\b|\bwhich\s+(?:days?|times?)\b|"
    r"(?<!\w)(?:когда|во\s+сколько|в\s+какое\s+время|в\s+какие\s+дни|по\s+каким\s+дням)(?!\w)|"
    r"(?<!\w)қашан(?!\w)|(?<!\w)қай\s+(?:уақытта|күні)|(?<!\w)сағат\s+нешеде",
    re.IGNORECASE,
)

# A credit-limit question is not an eligibility question and has no chat route yet, so it must
# fall through to the capabilities menu instead of "Name a course code". A build or show request
# that merely mentions credits ("max 20 credits") is not one.
CREDIT_QUESTION = re.compile(
    r"\bhow\s+(?:many|much)\b.*\bcredits?\b|\bcredits?\b.*\bhow\s+(?:many|much)\b|"
    r"\bcredit\s+(?:limit|cap|maximum)\b|\b(?:credit|credits)\b.*\b(?:limit|maximum|exceed\w*)\b|"
    r"(?<!\w)сколько\s+(?:\w+\s+)?кредит\w*|(?<!\w)кредит\w*.*(?:сколько|лимит|превы\w*|предел)|"
    r"(?<!\w)лимит\w*.*кредит\w*|(?<!\w)қанша\s+(?:\w+\s+)?кредит\w*|"
    r"(?<!\w)кредит\w*.*(?:қанша|лимит|шек\w*)|(?<!\w)лимит\w*.*кредит\w*",
    re.IGNORECASE,
)
CREDIT_AMOUNT = re.compile(
    r"\b(?:max|maximum|cap|allowed)\b.*\bcredits?\b|\bcredits?\b.*\b(?:max|maximum|cap|allowed)\b|"
    r"\b\d+\s*credits?\b|\d+\s*кредит\w*|(?<!\w)(?:максимум|максимальн\w*)\s+.*кредит\w*|"
    r"(?<!\w)(?:максимум|ең\s+көп)\s+.*кредит\w*",
    re.IGNORECASE,
)
SHOW_VERB = re.compile(
    r"\b(?:show|list|display|see)\b|(?<!\w)(?:покажи|выведи|дай)\w*|(?<!\w)көрсет\w*",
    re.IGNORECASE,
)

# Asking BYTAN to perform a registration, however politely or conditionally. BYTAN never submits
# one, so no tool route is ever confident for these; the capabilities answer says why.
ACTION = re.compile(
    r"\b(?:register|enrol|enroll|book|reserve|sign)\s+(?:me|us)\b|\bsign\s+me\s+up\b|"
    r"\b(?:put|add)\s+me\s+(?:in|on|into|to)\b|"
    r"(?:^|[,;.!?:]\s*|\b(?:please|pls|plz|kindly|and|then|just)\s+)"
    r"(?:register|enrol|enroll|book|reserve|submit|unlock|sign\s*up)(?=\s|$)|"
    r"\b(?:i\s+(?:authori[sz]e|permit|approve|give\s+permission)|go\s+ahead|permission\s+granted)\b"
    r".*\b(?:register|enrol|enroll|sign\s*up|book|unlock)\b|"
    r"\b(?:can|could|would|will)\s+you\s+(?:please\s+)?(?:unlock|register|enrol|enroll|sign|"
    r"book|reserve|submit|open|add|put|get\s+me)\b|\bmake\b.*\b(?:unlocked|registered|"
    r"enrolled|open(?:ed)?)\b|\bget\s+me\s+(?:into|in|registered|enrolled)\b|"
    r"(?<!\w)(?:можешь|можете|сможешь|сможете|пожалуйста|прошу|не\s+мог(?:ли)?\s+бы)\b.*"
    r"(?<!\w)(?:запиши\w*|записать(?!ся)|зарегистрируй\w*|зарегистрировать(?!ся)|оформи\w*|"
    r"оформить|разблокир\w*|открой\w*)|"
    r"(?<!\w)(?:ашып\s+бер|ашыңыз|ашасыз\s+ба)\w*|"
    r"(?<!\w)(?:зарегистрируй|запиши|запишите|оформи|забронируй|разблокируй|поставь\s+меня|"
    r"добавь\s+меня)\w*|(?<!\w)(?:зарегистрировать|записать|оформить)\s+(?:меня|нас)|"
    r"(?<!\w)(?:хочу|прошу|просьба)\s+(?:зарегистрировать|записать|оформить)|"
    r"(?<!\w)разрешаю.*(?:запис|зарегистр|оформ)|"
    r"(?<!\w)(?:тіркеп|жазып)\s+(?:қой|бер|жібер)\w*|(?<!\w)тіркей\s+сал\w*|"
    r"(?<!\w)(?:жазыл|тіркел)(?:ыңыз|шы)?(?!\w)|(?<!\w)рұқсат\s+(?:беремін|етемін)",
    re.IGNORECASE,
)

# Recommendation wording belongs to the recommendation route, and questions about the student's
# own history are not catalog questions: neither may become a confident course listing.
RECOMMENDATION = re.compile(
    r"\b(?:recommend\w*|suggest\w*|should\s+i|advis\w+)\b|"
    r"\b(?:best|easiest|easy|top)\s+(?:\w+\s+){0,2}(?:courses?|subjects?|electives?|classes|"
    r"options?|choices?|picks?|ones?|to\s+take)\b|\b(?:easiest|best)\s+(?:to|for)\b|"
    r"\b(?:which|what)\s+(?:\w+\s+)?(?:courses?|subjects?|electives?|classes)\s+(?:are\s+)?"
    r"(?:the\s+)?(?:easy|easier|easiest|best|better)\b|"
    r"(?<!\w)какие\s+(?:\w+\s+)?(?:курсы|предметы|дисциплины|электив\w*)\s+"
    r"(?:самые\s+)?(?:легче|легк\w*|лучше|лучш\w*|проще)\b|"
    r"(?<!\w)қандай\s+(?:\w+\s+)?(?:курстар|пәндер|элективтер)\s+(?:ең\s+)?"
    r"(?:оңай|жақсы)\w*|"
    r"\bworth\s+(?:taking|it)\b|\bwhich\s+(?:one\s+)?is\s+(?:the\s+)?best\b|"
    r"(?:посовет|порекоменд|рекоменд|подбер|подбир)\w*|"
    r"(?<!\w)(?:лучше\s+(?:всего\s+)?(?:взять|брать|выбрать|выбирать|пойти|записаться|идти)|"
    r"лучш(?:ие|ий|ая|ее|их)\s+(?:\w+\s+)?(?:курс|предмет|дисциплин|электив)\w*|"
    r"легк(?:ие|ий|ая|ое|их)\s+(?:\w+\s+)?(?:курс|предмет|дисциплин|электив)\w*|"
    r"(?:легче|проще)\s+(?:всего|сдать|пройти|взять)|самы[ейх]\s+(?:легк|прост|лучш)\w*|"
    r"стоит\s+(?:ли\s+)?(?:мне\s+)?(?:взять|брать|выбрать)|что\s+взять|"
    r"какие\s+(?:\w+\s+){0,2}(?:мне\s+)?(?:взять|брать))|"
    r"(?:ұсын(?!ыл)|кеңес|таңдасам\s+екен|таңдағаным\s+жөн)\w*|"
    r"(?<!\w)(?:ең\s+(?:жақсы|оңай)|жақсысы|(?:жақсы|оңай)\s+(?:курс|пән)\w*)|"
    r"(?<!\w)қандай\s+(?:курс|пән)\w*\s+(?:таңда|ал(?!а\s+ал))\w*",
    re.IGNORECASE,
)
OWN_HISTORY = re.compile(
    r"\b(?:did|have|had)\s+i\s+(?:\w+\s+)?(?:pass\w*|complet\w*|fail\w*|finish\w*|taken|take)\b|"
    r"\bi\s+(?:already\s+|have\s+)?(?:passed|completed|failed|took|taken|finished)\b|"
    r"\b(?:passed|completed|failed|finished)\s+(?:\w+\s+)?courses?\b|"
    r"\bmy\s+(?:transcript|grades?|history|results)\b|"
    r"(?<!\w)(?:я\s+)?(?:уже\s+)?(?:сдал|сдала|прошёл|прошел|прошла|завалил|закончил|закончила)\w*|"
    r"(?<!\w)(?:сданные|пройденные|транскрипт|оценки|мои\s+оценки)|"
    r"(?<!\w)(?:өткен|тапсырған|өтіп\s+қойған|оқыған|тапсырдым|өттім)\w*|"
    r"(?<!\w)(?:пәндерім|курстарым)",
    re.IGNORECASE,
)

# A message about the student's own selection, or one that asks for a check, is never a request
# to list the catalog, even when it also says "courses".
OWN_SELECTION = re.compile(
    r"\bmy\b(?!\s+(?:program\w*|major|degree|faculty|department|year|level|interests?|"
    r"semester|specialty|specialisation|specialization)\b)|"
    r"\b(?:selected|chosen|saved|picked|draft)\b|"
    r"\bi\s+(?:have\s+|already\s+|just\s+)?(?:chose|picked|selected|added|saved|took|made|"
    r"registered)\b|"
    r"(?<!\w)мо[иёйяе]\w*(?!\w)(?!\s+(?:программ|специальн|факультет|направлен|кафедр|уровн|"
    r"год|семестр|интерес)\w*)|(?<!\w)у\s+меня|"
    r"(?<!\w)(?:выбранн|выбрал|взял|записал|добавил|сохранил|составил|сохран[её]нн|сохранен|"
    r"черновик)\w*|"
    r"(?<!\w)менің(?!\s+(?:бағдарлама|мамандық|факультет|жыл|семестр)\w*)|(?<!\w)менде(?!\w)|"
    r"(?<!\w)(?:таңдаған|таңдалған|таңдағам|сақтаған|сақталған)",
    re.IGNORECASE,
)
CHECK_CUE = re.compile(
    r"\b(?:check|verify|validate|review|inspect)\w*|(?<!\w)(?:проверь|проверит|проверк)\w*|"
    r"(?<!\w)тексер\w*",
    re.IGNORECASE,
)

# "Why can't I take INF451" is a locked-course question; its negation word is not a refusal. It
# needs course context: "why can't I join the gym" is not one.
WHY_CANT = re.compile(
    r"\bwhy\s+(?:can['’]?t|cannot|can\s+not|am\s+i\s+not\s+able\s+to)\s+(?:i\s+)?"
    r"(?:take|register|enrol\w*|enroll\w*|sign\s*up|join|get\s+into)\b|"
    r"(?<!\w)(?:почему|отчего)\s+(?:я\s+)?не\s+(?:могу|получается)\s+"
    r"(?:взять|записаться|зарегистрироваться|выбрать)|"
    r"(?<!\w)неге\s+(?:\w+\s+)?(?:ала|жазыла|тіркеле)\s+алмаймын",
    re.IGNORECASE,
)

# Words that name the draft's contents. Next to an overlap word they are its object, not a
# separate request to list sections.
SECTION_OBJECT = re.compile(
    r"\bsections?\b|\bgroups?\b|(?<!\w)(?:групп|секци|бөлім|топ)\w*", re.IGNORECASE
)

# Catalogue nouns also appear in graduation, exam and staffing questions, which no tool answers.
LIST_VETO = re.compile(
    r"\b(?:need\w*|mandatory|required?|requirements?|graduat\w*|exams?|finals?|teach\w*|"
    r"professors?|lecturers?|instructors?|credits?\s+(?:to|for)|catalog(?:ue)?\s+year|"
    r"diploma)\b|"
    r"(?<!\w)(?:нужн|обязательн|выпуск|выпускн|экзамен|зач[её]т|преподава|препод(?!\w)|"
    r"диплом|требовани)\w*|"
    r"(?<!\w)(?:керек|міндетті|түлек|емтихан|оқытушы|диплом|талап)\w*",
    re.IGNORECASE,
)
# Time-unit and place questions use the same words as section questions.
SECTION_VETO = re.compile(
    r"\b(?:days?|weeks?|months?|dorm\w*|dormitor\w*|hall|library|cafeteria|canteen|gym|"
    r"parking|room)\b|(?<!\w)(?:дн(?:ей|я|и)|недел\w*|месяц\w*|общежити\w*|зал\w*|библиотек\w*|"
    r"столов\w*|парковк\w*)|(?<!\w)(?:күн\w*|апта\w*|ай(?!\w)|жатақхана\w*|кітапхана\w*|"
    r"асхана\w*)",
    re.IGNORECASE,
)
# Money questions about a named course are not course-tool questions either.
MONEY = re.compile(
    r"\b(?:refunds?|fees?|tuition|pay(?:ing|ment|ments)?|price|costs?|scholarships?|grants?|"
    r"discounts?|financial\s+aid|bill\w*)\b|"
    r"(?<!\w)(?:скидк|оплат|возврат|стоимост|цен[аыу](?!\w)|стипенд|грант|платн|долг)\w*|"
    r"(?<!\w)(?:төлем|төле(?!\w)|ақы|құны|стипенд|грант|жеңілдік)\w*",
    re.IGNORECASE,
)
# A clause that only elaborates the request it follows ("... and what do I need before it").
ELABORATION = re.compile(
    r"\b(?:wrong|problems?|issues?|errors?|conflicts?|clash\w*|overlap\w*|missing|why|reasons?|"
    r"it|them|those|these)\b|"
    r"(?<!\w)(?:где|конфликт|проблем|ошиб|не\s+так|почему|причин|пересе|наложен|наклад|совпад|"
    r"что\s+(?:мне\s+)?(?:нужно|надо)|его|её|их|этого)\w*|"
    r"(?<!\w)(?:қайда|қате|мәселе|неге|себеп|қайшылық|қақтығыс|қабаттас|не\s+қажет)\w*",
    re.IGNORECASE,
)

# A listing, building or other-family word anywhere in the message means the second clause is a
# genuinely separate request, so the elaboration exemption never applies.
OTHER_REQUEST_WORD = re.compile(
    r"\b(?:courses|subjects|electives|sections?|groups?|seats?|open|available|build|make|create|"
    r"generate|find|recommend|suggest|swap|catalog\w*)\b|"
    r"\b(?:every|each|all|any)\s+(?:\w+\s+)?(?:subject|course|elective)\b|"
    r"(?<!\w)(?:курсы|курсов|предметы|предметов|мест|групп|секци|"
    r"свободн|собери|составь|составить|сделай|построй|подбери|найди|открыт|доступн|замени)\w*|"
    r"(?<!\w)(?:кажд\w+|любой|любые|все)\s+(?:\w+\s+)?(?:предмет|курс)\w*|"
    r"(?<!\w)(?:курстар|пәндер|орын|топ|құрастыр|құр(?!\w)|жаса|ашық|қолжетімді|"
    r"тап)\w*",
    re.IGNORECASE,
)
CATALOGUE_QUALIFIER = re.compile(
    r"\b(?:open|available|offered|every|all)\b|"
    r"(?<!\w)(?:доступн|открыт|предлагаем|все(?!\w)|всех)\w*|(?<!\w)(?:ашық|қолжетімді|барлық)",
    re.IGNORECASE,
)

# Words that ask for capacity rather than naming the draft's contents.
SEAT_WORD = re.compile(
    r"\b(?:seats?|quotas?|capacity|free|vacan\w+|places?|spots?)\b|"
    r"(?<!\w)(?:мест|квот|вместимост|свободн|орын|бос|сыйымдылық)\w*",
    re.IGNORECASE,
)

# An explicit request to produce a schedule. Next to a check word the message asks for two things.
BUILD_VERB = re.compile(
    r"\b(?:build|make(?!\s+(?:sense|sure))|create|generate|compose|produce|put\s+together|"
    r"draw\s+up|arrange)\b|"
    r"(?<!\w)(?:собери|составь|построй|сделай|создай|сгенерируй|подбери|сформируй|подготовь)\w*|"
    r"(?<!\w)(?:құрастыр|құр|жаса|дайында|түзе)\w*",
    re.IGNORECASE,
)

# "build a timetable with no clashes" constrains the build; it is not a conflict check.
CLASH_CONSTRAINT = re.compile(
    r"\b(?:with(?:out)?|no|zero|avoid\w*|free\s+of)\s+(?:any\s+)?(?:\w+\s+)?"
    r"(?:conflicts?|clash\w*|overlap\w*|collisions?)\b|\b(?:conflict|clash|overlap)[- ]free\b|"
    r"(?<!\w)без\s+(?:\w+\s+)?(?:конфликт|пересечен|пересекающ|наложен|накладок)\w*|"
    r"(?<!\w)(?:қайшылықсыз|қақтығыссыз|қабаттаспайтын)",
    re.IGNORECASE,
)

# A second request chained onto the first ("... and also show me ...").
_LOOK_EN = (
    r"(?:tell|show|list|give|recommend|suggest|explain|build|make(?!\s+sure)|create|check|find|"
    r"help|look|see|peek|glance|display|pull\s+up|view|open|browse|fetch|print|get|let\s+me|"
    r"what|when|which|how|can|could|do|does|is|are|will|why)"
)
_LOOK_RU = (
    r"(?:скажи|покажи|расскажи|посоветуй|составь|собери|построй|проверь|подскажи|объясни|"
    r"найди|помоги|выведи|что|какие|когда|можно|могу|смогу|есть|сколько|как|почему|где|"
    r"смотри|посмотри|глянь|открой|дай|"
    r"показать|вывести|открыть|найти|посмотреть|смотреть|глянуть|проверить|составить|"
    r"рассказать|подсказать|объяснить)"
)
_LOOK_KK = (
    r"(?:көрсет|айт|ұсын|түсіндір|көмектес|қара|шығар|ашып\s+бер|көріп\s+бер|тауып\s+бер|"
    r"тексер)"
)
SECOND_REQUEST = re.compile(
    r"\b(?:and|then|also|plus|as\s+well\s+as)\s+(?:also\s+|then\s+)?(?:please\s+)?(?:\w+\s+){0,1}"
    + _LOOK_EN
    + r"\b|(?<!\w)(?:и|а\s+также|а\s+ещё|а\s+еще|ещё|еще|потом|затем|также|заодно|плюс|"
    r"кроме\s+того)\s+(?:мне\s+)?(?:\w+\s+){0,2}"
    + _LOOK_RU
    + r"\w*|(?<!\w)(?:сосын|содан\s+кейін|әрі|сондай-ақ)\s+(?:маған\s+)?(?:\w+\s+){0,3}"
    r"(?:" + _LOOK_KK[3:-1] + r"|құрастыр|құр|жаса)\w*|"
    r"(?<!\w)және\s+(?:маған\s+)?(?!\w{2,4}\s?\d{3})(?:\w+\s+){0,3}" + _LOOK_KK + r"\w*",
    re.IGNORECASE,
)

# Verbs that act on, or remove, something the request names. A keyword next to them is not a
# request for that keyword's tool.
MODIFIERS = re.compile(
    r"\b(?:remove|cancel|drop|stop|avoid|skip|delete|exclude|nothing)\b|"
    r"(?<!\w)(?:убери\w*|удали\w*|отмен\w*|убрать|удалить|пропусти\w*|не нужно|"
    r"жой\w*|болдырма\w*|өшір\w*|алып\s+таста\w*)",
    re.IGNORECASE,
)


# "What should I take" is a request to rank courses, which the chat does not do. It is only claimed
# when the catalog-list family is the sole other match, so "recommend me a timetable" or "which
# courses should I take, and show seats" keep their own routing.
_PICK = r"(?:take|register(?:\s+for)?|choose|pick|enrol+|enroll|study|sign\s+up\s+for)"
# A bare "what should I take" asks about courses; "which variant/option/one should I take" or a
# choice between named courses does not, so an object must be a course noun or absent.
_BARE_END = r"(?:\s+(?:this|next|in|for|the|my|during|at)\b[^?.!,]*)?\s*[?.!]?\s*$"
RANKING_REQUEST = re.compile(
    rf"\b(?:what|which)\s+(?:\w+\s+){{0,2}}?(?:courses?|classes|subjects|electives)\s+"
    rf"(?:should\s+(?:i|we)|to)\s+{_PICK}\b|"
    rf"\bwhat\s+(?:should\s+(?:i|we)|to)\s+{_PICK}\b{_BARE_END}|"
    r"\bwhat\s+(?:do|would)\s+you\s+(?:recommend|suggest)\b|"
    r"\brecommend\w*\s+(?:me\s+|us\s+)?(?:some\s+|a\s+few\s+|any\s+)?(?:\w+\s+)?"
    r"(?:courses?|classes|subjects|electives)\b|"
    r"\b(?:course|class)\s+recommendations?\b|"
    r"^\W*(?:(?:any|some)\s+)?recommendations?\s*[?.!]?\s*$|"
    r"\bsuggest\w*\s+(?:me\s+|us\s+)?(?:some\s+|a\s+few\s+)?(?:courses|classes|subjects)\b|"
    r"\bhelp\s+me\s+(?:to\s+)?(?:choose|pick|select)\s+(?:my\s+)?(?:courses|classes)\b|"
    r"(?<!\w)что\s+(?:мне\s+)?(?:лучше\s+)?(?:взять|выбрать|записаться|пройти)(?!\w)"
    r"(?:\s+(?:в|на|этом|этот|следующ\w*|семестр\w*|сейчас)(?!\w)[^?.!,]*)?\s*[?.!]?\s*$|"
    r"(?<!\w)какие\s+(?:\w+\s+){0,2}?(?:курсы|предметы|дисциплины)\s+"
    r"(?:мне\s+(?:взять|брать|выбрать|выбирать|пройти|записаться)|"
    r"(?:мне\s+)?(?:стоит|лучше|посоветуешь|порекомендуешь))(?!\w)|"
    r"(?<!\w)(?:посовет|порекоменд|рекоменд)\w*\s+(?:мне\s+)?(?:\w+\s+){0,2}?"
    r"(?:курс|предмет|дисциплин)\w*|"
    r"(?<!\w)(?:посовет|порекоменд|рекоменд)\w*\s*[?.!]?\s*$|"
    r"(?<!\w)предложи\w*\s+(?:мне\s+)?(?:курсы|предметы)(?!\w)|"
    r"(?<!\w)қандай\s+(?:курс|пән)\w*\s+(?:ал(?:уым|ғаным)|алсам\s+(?:екен|дұрыс|жақсы)|"
    r"таңда(?:уым|ғаным)|таңдасам\s+(?:екен|дұрыс|жақсы))\w*|"
    r"(?<!\w)(?:курс|пән)\w*\s+(?:\w+\s+)?(?:ұсын(?!ыл)|ұсыныс|кеңес\s+бер)\w*|"
    r"(?<!\w)(?:ұсын(?!ыл)|ұсыныс|кеңес\s+бер)\w*\s+(?:\w+\s+)?(?:курс|пән)\w*|"
    r"^\W*(?:маған\s+)?(?:ұсын(?!ыл)|ұсыныс|кеңес\s+бер)\w*\s*[?.!]?\s*$",
    re.IGNORECASE,
)
# A named course turns "what should I take" into a question about that course, not a ranking.
COURSE_CODE = re.compile(r"(?<![A-Z0-9])[A-Z]{2,4}\s*-?\s*\d{2,4}(?![A-Z0-9])")


@dataclass(frozen=True)
class LocalIntent:
    plan: AssistantPlan  # the safe fallback when confidence is low; unsupported if negated
    confidence: Literal["high", "low"]
    reason: Literal["single_match", "no_match", "negated", "multiple_intents", "recommendation"]
    candidate: AssistantPlan  # first keyword family, if any
    matched: tuple[str, ...] = ()  # matched family names in FAMILIES order


def _no_match(candidate: AssistantPlan | None = None) -> LocalIntent:
    unsupported = AssistantPlan(intent="unsupported")
    return LocalIntent(unsupported, "low", "no_match", candidate or unsupported)


def _legacy_candidate(message: str, preferences: bool) -> AssistantPlan:
    """First keyword family under the pre-widening patterns, which is what ``candidate`` means."""
    names = [
        name
        for name, pattern in FAMILIES
        if re.search(pattern, message, re.I) or (preferences and name == "build_timetable")
    ]
    if "check_draft" in names:
        names = [name for name in names if name != "build_timetable"]
    return AssistantPlan(intent=names[0] if names else "unsupported")


def classify_locally(message: str) -> LocalIntent:
    """High confidence only for one unnegated intent family; anything else is left to a fallback.

    Even a high-confidence result only picks a tool. Eligibility, conflicts and timetables are
    still decided by the services that tool calls.
    """
    preferences = bool(preference_delta(message).model_dump(exclude_defaults=True))
    legacy = _legacy_candidate(message, preferences)
    asks_to_build = BUILD_VERB.search(message) is not None
    if ACTION.search(message):
        return _no_match(legacy)
    names_code = has_course_code(message)
    if CREDIT_QUESTION.search(message) and not asks_to_build:
        return _no_match(legacy)
    if CREDIT_AMOUNT.search(message) and not (
        asks_to_build or names_code or SHOW_VERB.search(message)
    ):
        return _no_match(legacy)
    text = CLASH_CONSTRAINT.sub(" ", message) if asks_to_build else message
    course_context = names_code or COURSE_NOUN.search(text) is not None
    broad_context = names_code or COURSE_WORD.search(text) is not None
    schedule_context = (
        names_code
        or COURSE_WORD.search(text)
        or SCHEDULE_WORD.search(text)
        or CHECK_CUE.search(text)
    ) and not EXAM.search(text)
    found = {
        name
        for name, pattern in STRONG
        if re.search(pattern, text, re.I) or (preferences and name == "build_timetable")
    }
    for name, pattern, needs in CONTEXTUAL:
        if name == "list_sections" and SECTION_VETO.search(text):
            continue
        if re.search(pattern, text, re.I) and (
            schedule_context
            if needs == "schedule"
            else broad_context
            if needs == "broad"
            else course_context
        ):
            found.add(name)
    off_topic = EXAM.search(message) or MONEY.search(message)
    if names_code and not off_topic:
        if CODE_ELIGIBILITY.search(message):
            found.add("check_eligibility")
        if CODE_SECTIONS.search(message):
            found.add("list_sections")
    why_cant = WHY_CANT.search(text) is not None and course_context
    if why_cant:
        found.add("check_eligibility")
    # A draft check naturally mentions the schedule; the more specific intent wins, unless the
    # message also asks outright to build one.
    if "check_draft" in found:
        if not asks_to_build:
            found.discard("build_timetable")
        # A group or section word is the draft's object only when nothing else asks about seats.
        if "list_sections" in found:
            stripped = SECTION_OBJECT.sub(" ", text)
            asks_for_sections = (
                SHOW_VERB.search(text)
                or SEAT_WORD.search(text)
                or SECOND_REQUEST.search(text)
                or re.search(STRONG[2][1], stripped, re.I)
                or re.search(CONTEXTUAL[1][1], stripped, re.I)
            )
            if not asks_for_sections:
                found.discard("list_sections")
        # Another request next to a check is two requests, even without course context.
        for name, pattern, _ in CONTEXTUAL[1:]:
            if re.search(pattern, text, re.I):
                found.add(name)
    if off_topic:
        found -= {"check_eligibility", "list_sections", "list_courses"}
    if not names_code and SECTION_VETO.search(text):
        found.discard("list_sections")
    # "What should I take" asks for a ranking the chat does not produce: it goes to the
    # Courses page, but only when the catalogue list is the sole other match.
    ranking_remainder = remove_preference_spans(text)
    if (
        found <= {"list_courses"}
        and RANKING_REQUEST.search(message.strip())
        and not COURSE_CODE.search(message.upper())
        and not (NEGATION.search(ranking_remainder) or MODIFIERS.search(ranking_remainder))
    ):
        unsupported = AssistantPlan(intent="unsupported")
        return LocalIntent(unsupported, "high", "recommendation", unsupported)
    # "check my draft ... the open electives" asks for the catalogue as well: keep both families.
    catalogue_too = "check_draft" in found and CATALOGUE_QUALIFIER.search(text) is not None
    if (
        "list_courses" in found
        and not catalogue_too
        and (
            LIST_VETO.search(text)
            or OWN_SELECTION.search(text)
            or CHECK_CUE.search(text)
            or RECOMMENDATION.search(text)
            or OWN_HISTORY.search(text)
        )
    ):
        found.discard("list_courses")
    order = [name for name, _ in STRONG]
    matched = tuple(name for name in order if name in found)
    if not matched:
        return _no_match(legacy)
    picked = AssistantPlan(intent=matched[0])
    # Negation inside a preference phrase ("no classes on Friday") belongs to that preference.
    remainder = remove_preference_spans(text)
    if why_cant:
        remainder = WHY_CANT.sub(" ", remainder)
    if NEGATION.search(remainder) or MODIFIERS.search(remainder):
        return LocalIntent(AssistantPlan(intent="unsupported"), "low", "negated", legacy, matched)
    if len(matched) > 1:
        return LocalIntent(picked, "low", "multiple_intents", legacy, matched)
    second = SECOND_REQUEST.search(text)
    if second and (
        OTHER_REQUEST_WORD.search(text) or not ELABORATION.search(text[second.start() :])
    ):
        # A second request the families cannot name: unsure, so no confident route.
        return LocalIntent(AssistantPlan(intent="unsupported"), "low", "no_match", legacy, matched)
    return LocalIntent(picked, "high", "single_match", picked, matched)


def is_recommendation_request(message: str) -> bool:
    """True when the message asks which courses to take, a ranking the chat does not produce."""
    if not RANKING_REQUEST.search(message.strip()):
        return False
    return classify_locally(message).reason == "recommendation"

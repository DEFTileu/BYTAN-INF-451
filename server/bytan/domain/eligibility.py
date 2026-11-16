from bytan.catalog import Catalog, Student
from bytan.domain.conflicts import find_conflicts
from bytan.schemas import Course, CourseCheck, PlanCheck


def _join(codes: list[str]) -> str:
    return codes[0] if len(codes) == 1 else ", ".join(codes[:-1]) + " and " + codes[-1]


def check_course(course: Course, student: Student, planned: set[str],
                 provisional: frozenset[str] | set[str] = frozenset()) -> CourseCheck:
    """`provisional` holds prerequisites taken right now in an earlier semester: they count as met, and the
    verdict says so (spec §4.2). Everything else must be passed."""
    code = course.code
    if code in student.passed:
        return CourseCheck(code=code, eligible=False, reason=f"Already passed with {student.passed[code]}",
                           reason_code="already_passed", params={"grade": student.passed[code]})
    missing = [r for r in course.requires if r not in student.passed and r not in provisional]
    waiting = [r for r in course.requires if r not in student.passed and r in provisional]
    # A corequisite is met by a pass or by being in the same plan.
    missing_co = [c for c in course.corequires if c not in student.passed and c not in planned]
    retake = code in student.failed
    if code in student.in_progress:
        return CourseCheck(code=code, eligible=False, reason="You're taking it this semester", reason_code="in_progress")
    if missing:
        return CourseCheck(code=code, eligible=False, retake=retake, missing=missing, provisional_for=waiting,
                           reason=f"Needs {_join(missing)}, which you haven't passed yet",
                           reason_code="missing_prereq",
                           params={"missing": ",".join(missing), **({"missing_co": ",".join(missing_co)} if missing_co else {})})
    if missing_co:
        return CourseCheck(code=code, eligible=False, retake=retake, provisional_for=waiting,
                           reason=f"Needs {_join(missing_co)} alongside it, which isn't in your plan",
                           reason_code="missing_coreq", params={"missing_co": ",".join(missing_co)})
    if not course.prerequisites_known:
        # Unknown stays unknown: the rules cannot say it is open.
        listed = f" SDU lists: {course.requisites_text}." if course.requisites_text else ""
        return CourseCheck(code=code, eligible=None, retake=retake, provisional_for=waiting,
                           reason=f"BYTAN can't confirm the prerequisites for this course.{listed} Check them in the SDU portal",
                           reason_code="prereq_unknown", params={"requisites": course.requisites_text or ""})
    if waiting:
        return CourseCheck(code=code, eligible=True, retake=retake, provisional_for=waiting,
                           reason=f"Open to you if you pass {_join(waiting)}",
                           reason_code="provisional", params={"codes": ",".join(waiting)})
    if retake:
        return CourseCheck(code=code, eligible=True, retake=True, reason="Retake: you can register again",
                           reason_code="retake_open")
    return CourseCheck(code=code, eligible=True, reason="Open to you", reason_code="open")


def check_selection(section_ids: list[str], cat: Catalog, student: Student) -> PlanCheck:
    found = list({s.id: s for s in filter(None, map(cat.section, section_ids))}.values())
    codes = list(dict.fromkeys(s.course_code for s in found))
    courses = [cat.get(code) for code in codes]
    planned = set(codes)
    credits = sum(c.credits for c in courses)
    return PlanCheck(
        courses=[check_course(c, student, planned) for c in courses],
        conflicts=find_conflicts(found),
        credits=credits,
        credit_limit=student.credit_limit,
        over_limit=credits > student.credit_limit,
    )

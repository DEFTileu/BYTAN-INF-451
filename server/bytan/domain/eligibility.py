from bytan.catalog import Catalog, Student
from bytan.domain.conflicts import find_conflicts
from bytan.schemas import Course, CourseCheck, PlanCheck


def _join(codes: list[str]) -> str:
    return codes[0] if len(codes) == 1 else ", ".join(codes[:-1]) + " and " + codes[-1]


def check_course(course: Course, student: Student, planned: set[str]) -> CourseCheck:
    code = course.code
    if code in student.passed:
        return CourseCheck(code=code, eligible=False, reason=f"Already passed with {student.passed[code]}")
    missing = [r for r in course.requires if r not in student.passed]
    # A corequisite is met by a pass or by being in the same plan.
    missing_co = [c for c in course.corequires if c not in student.passed and c not in planned]
    retake = code in student.failed
    if code in student.in_progress:
        return CourseCheck(code=code, eligible=False, reason="You're taking it this semester")
    if missing:
        reason = f"Needs {_join(missing)}, which you haven't passed yet"
    elif missing_co:
        reason = f"Needs {_join(missing_co)} alongside it, which isn't in your plan"
    elif not course.prerequisites_known:
        # Unknown stays unknown: the rules cannot say it is open.
        listed = f" SDU lists: {course.requisites_text}." if course.requisites_text else ""
        return CourseCheck(code=code, eligible=None, retake=retake,
                           reason=f"BYTAN can't confirm the prerequisites for this course.{listed} Check them in the SDU portal")
    elif retake:
        reason = "Retake: you can register again"
    else:
        reason = "Open to you"
    return CourseCheck(code=code, eligible=not missing and not missing_co, retake=retake,
                       missing=missing, reason=reason)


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

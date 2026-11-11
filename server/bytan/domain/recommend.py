from bytan.catalog import Catalog, Student
from bytan.domain.eligibility import check_course
from bytan.schemas import Recommendation


def recommend(student: Student, cat: Catalog, limit: int = 5) -> list[Recommendation]:
    planned = set(student.study_plan)
    rows = []
    for course in cat.courses.values():
        if course.kind != "elective" or course.code in student.passed:
            continue
        check = check_course(course, student, planned)
        if check.eligible is False or course.code in student.in_progress:
            continue
        if course.code in planned:
            rows.append((True, False, 0.0, course.code, Recommendation(
                code=course.code, title=course.title, credits=course.credits, score=0.0,
                reasons=["Already in your plan"])))
            continue
        unknown = check.eligible is None
        score, reasons = 0.0, []
        if course.department in student.interests:
            score += 2
            reasons.append(f"Matches your interest in {course.department}")
        unlocks = [c.code for c in cat.courses.values() if course.code in c.requires]
        score += len(unlocks)
        reasons += [f"Unlocks {code}" for code in unlocks]
        if any(s.seats_left > 0 for s in course.sections):
            score += 1
            reasons.append("Seats are open")
        if unknown:
            # No fit score without known prerequisites; the sort puts these after known courses.
            score, reasons = 0.0, ["Check prerequisites in the SDU portal"]
        rows.append((False, unknown, score, course.code, Recommendation(
            code=course.code, title=course.title, credits=course.credits, score=score,
            reasons=reasons or [check.reason])))
    rows.sort(key=lambda r: (r[0], r[1], -r[2], r[3]))
    return [r[4] for r in rows[:limit]]

"""The HTTP contract. Every route returns or accepts one of these; the frontend mirrors them in
frontend/src/api/types.ts. Change both together."""

from __future__ import annotations

from datetime import datetime
from typing import Annotated, Any, Literal, Optional, Union

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

Weekday = Literal["mon", "tue", "wed", "thu", "fri", "sat"]
SectionKind = Literal["lecture", "practice", "lab"]


# ---------- auth / account ----------

class Credentials(BaseModel):
    email: str = Field(description="A valid email address for a demo account")
    password: str = Field(min_length=8, max_length=128)


class AdminCourse(BaseModel):
    code: str
    title: str
    credits: int


class AdminCourseUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)] | None = None
    credits: Annotated[int, Field(strict=True, ge=0, le=99)] | None = None

    @model_validator(mode="after")
    def require_edits(self):
        if not self.model_fields_set or any(getattr(self, key) is None for key in self.model_fields_set):
            raise ValueError("Supply a title or credits with a non-null value")
        return self


class RegistrationWindow(BaseModel):
    model_config = ConfigDict(extra="forbid")
    is_open: bool = Field(strict=True)


class DemoDataMode(BaseModel):
    model_config = ConfigDict(extra="forbid")
    enabled: bool = Field(strict=True)


class AdminUser(BaseModel):
    id: str
    email: str
    first_name: str
    last_name: str
    source: Literal["email", "sdu"]
    program: str
    year: Optional[int]
    created_at: datetime
    last_active_at: Optional[datetime] = Field(description="Latest sign-in refresh, sent message or plan save")
    chats: int
    messages: int = Field(description="Messages the student sent")
    plan_steps: int = Field(description="Undo-log steps kept, at most 20 per plan")


class AdminChat(BaseModel):
    """Titles are left out: BYTAN names a chat after the student's first message."""
    id: str
    messages: int = Field(description="Messages the student sent")
    updated_at: datetime


class AdminPlan(BaseModel):
    term_id: str
    chat_id: Optional[str] = Field(description="Set for a chat's own plan, null for the semester plan")
    demo: bool = False
    version: int
    updated_at: datetime
    steps: list[LastStep] = Field(description="Kept undo-log steps, oldest first")


class AdminActivity(BaseModel):
    kind: Literal["sign_in", "message"]
    at: datetime
    chat_id: Optional[str] = None


class AdminUserDetail(BaseModel):
    user: AdminUser
    chats: list[AdminChat]
    plans: list[AdminPlan]
    activity: list[AdminActivity] = Field(description="Newest first, at most 100")


class Me(BaseModel):
    is_admin: bool = False
    demo_data: bool = False
    id: str
    email: str
    first_name: str = ""
    last_name: str = ""
    program: str = ""
    year: Optional[int] = None
    credit_limit: int = 21
    source: Literal["email", "sdu"] = "email"
    language: Literal["en", "ru", "kk"] = "en"
    theme: Literal["system", "light", "dark"] = "system"
    synced_at: Optional[datetime] = None


class MeUpdate(BaseModel):
    first_name: Optional[str] = Field(default=None, max_length=80)
    last_name: Optional[str] = Field(default=None, max_length=80)
    program: Optional[str] = Field(default=None, max_length=120)
    year: Optional[int] = Field(default=None, ge=1, le=6)
    language: Optional[Literal["en", "ru", "kk"]] = None
    theme: Optional[Literal["system", "light", "dark"]] = None


class SignInMethods(BaseModel):
    email: bool = True
    sdu: bool = False


class TranscriptRow(BaseModel):
    code: str
    title: str
    grade: str
    passed: bool
    credits: int
    semester: Optional[int] = Field(default=None, description="Curriculum semester, 1-based; None when SDU gives none")
    ects: Optional[int] = None
    kind: Optional[Literal["mandatory", "elective"]] = None
    in_progress: bool = Field(default=False, description="Taken this semester; grade is 'IP', not a result")
    grade_point: Optional[float] = Field(default=None, description="4.0 scale, from the letter grade")


class Preferences(BaseModel):
    earliest_start: Optional[str] = Field(default=None, description="HH:MM, e.g. 10:30",
                                          pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    free_days: list[Weekday] = Field(default_factory=list, description="Preferred, not required")


class SemesterSummary(BaseModel):
    semester: Optional[int] = Field(description="None groups rows SDU gave no semester for")
    credits_earned: int
    gpa: Optional[float] = None


class Profile(BaseModel):
    me: Me
    transcript: list[TranscriptRow] = Field(description="Ordered by semester, then code")
    gpa: Optional[float] = Field(default=None, description="Estimate from letter grades, credit-weighted")
    credits_earned: int = 0
    semesters: list[SemesterSummary] = Field(default_factory=list, description="In transcript order")
    study_plan: list[str] = Field(description="Course codes planned for this semester")
    preferences: Preferences


# ---------- catalog ----------

class Slot(BaseModel):
    weekday: Weekday
    start: str = Field(description="HH:MM; SDU periods start at :30 and last 50 minutes")
    end: str
    room: str


class Section(BaseModel):
    id: str = Field(description="'{course code}-{number}{type}', e.g. INF351-02P; type N lecture, P practice, L lab")
    course_code: str
    kind: SectionKind
    number: str
    instructor: str
    capacity: int
    enrolled: int
    seats_left: int
    slots: list[Slot]
    children: list[str] = Field(default_factory=list, description="Lecture only: ids of the practices and labs SDU links to it")
    fetched_at: Optional[datetime] = None
    forced: bool = Field(default=False, description="Loaded with refresh=true, so the seat counts are first-hand")


class Course(BaseModel):
    code: str
    title: str
    credits: int
    kind: Literal["mandatory", "elective"]
    department: str
    requires: list[str] = Field(default_factory=list)
    corequires: list[str] = Field(default_factory=list)
    prerequisites_known: bool = Field(default=True, description="False when the data source does not publish them, or BYTAN could not read them all")
    requisites_text: Optional[str] = Field(default=None, description="Prerequisites exactly as SDU lists them")
    semester: Optional[int] = Field(default=None, description="Curriculum semester, 1-based")
    year: Optional[int] = Field(default=None, description="Study year of that semester")
    ects: Optional[int] = None
    theory_hours: Optional[int] = None
    practice_hours: Optional[str] = None
    elective_group: Optional[str] = None
    sections: list[Section] = Field(default_factory=list)
    links_known: bool = Field(default=False, description="True when lectures list their children; False allows any lecture x practice x lab")


class CatalogFilters(BaseModel):
    """The values the offered courses have. A list is empty when the data carries nothing to filter by."""

    credits: list[int]
    weekdays: list[Weekday] = Field(description="Days on which at least one section meets, Monday first")
    kinds: list[Literal["mandatory", "elective"]]
    departments: list[str] = Field(description="Empty for SDU accounts: SDU does not publish a department")
    elective_groups: list[str] = Field(description="The elective groups (study-plan slot groups) the electives belong to")


CatalogNotice = Literal["electives_not_listed", "electives_unavailable", "sections_unavailable"]


class CatalogView(BaseModel):
    """The course catalog page: the courses of the semester the student is planning, narrowed by the query."""

    program: str = Field(description="The student's program; every course listed is on its study plan. Empty when unknown")
    total: int = Field(description="Courses offered before any filter")
    courses: list[Course] = Field(description="By code; sections lecture, practice, lab, each by number")
    filters: CatalogFilters
    notices: list[CatalogNotice] = Field(
        default_factory=list,
        description="What the list cannot show: electives_not_listed (the source lists no options for an open slot "
                    "yet), electives_unavailable and sections_unavailable (they failed to load; asking again retries)")


# ---------- planning (deterministic domain) ----------

ReasonCode = Literal[
    "open", "retake_open", "already_passed", "in_progress", "missing_prereq", "missing_coreq",
    "prereq_unknown", "no_course_data", "registered", "no_sections", "provisional", "not_offered",
    "retake_failed", "debt_open", "earlier_open", "ahead_open", "elective_open", "option_unavailable",
]


class CourseCheck(BaseModel):
    code: str
    eligible: bool | None = Field(description="None when SDU does not publish prerequisites (unknown, not open)")
    retake: bool = False
    missing: list[str] = Field(default_factory=list, description="Prerequisites not passed")
    provisional_for: list[str] = Field(default_factory=list, description="Prerequisites in progress in an earlier semester, counted as met for now")
    reason: str = Field(description="One plain sentence for the UI")
    reason_code: ReasonCode = Field(default="open", description="The UI localises by this code; `reason` is the English fallback")
    params: dict[str, str] = Field(default_factory=dict, description="Values for the localised text, e.g. codes, grade")


class Conflict(BaseModel):
    a: str = Field(description="Section id")
    b: str
    weekday: Weekday
    start: str
    end: str


class PlanCheckRequest(BaseModel):
    section_ids: list[str]


class PlanCheck(BaseModel):
    courses: list[CourseCheck]
    conflicts: list[Conflict]
    credits: int
    credit_limit: int
    over_limit: bool


class BuildRequest(BaseModel):
    course_codes: list[str]
    preferences: Optional[Preferences] = None


class Meeting(BaseModel):
    section_id: str
    course_code: str
    kind: SectionKind
    weekday: Weekday
    start: str
    end: str
    room: str


class VariantMetrics(BaseModel):
    early_days: int = Field(description="Days with a class starting before 10:30")
    free_day_classes: int = Field(description="Classes on the student's preferred free days")
    gaps: int = Field(description="Empty periods between classes, summed over the week")
    tightest_section: Optional[str] = None
    tightest_seats: Optional[int] = None


class Variant(BaseModel):
    id: str = Field(description="A, B or C")
    section_ids: list[str]
    meetings: list[Meeting]
    metrics: VariantMetrics
    conflicts: list[Conflict] = Field(default_factory=list)


class BuildResult(BaseModel):
    variants: list[Variant]
    unplaced: list[str] = Field(default_factory=list, description="Course codes with no valid combination")


class Recommendation(BaseModel):
    code: str
    title: str
    credits: int
    score: float
    reasons: list[str]


# ---------- semester planner (docs/plans/semester-planner-agent.md §4) ----------

class CurriculumRow(BaseModel):
    """One normalized study-plan row. The SDU adapter and the demo both produce it; the domain reads only this."""

    code: str = Field(description="Course code; a slot row has a code like INF3XX")
    title: str
    semester: int = Field(ge=1, le=12, description="Curriculum semester, 1-based")
    kind: Literal["mandatory", "elective"]
    is_slot: bool = Field(default=False, description="Filled by one course from the slot's option list")
    slot_group: Optional[str] = None
    credits: int = 0
    ects: Optional[int] = None
    grade: Optional[str] = Field(default=None, description="Letter grade, or 'IP' while in progress")
    passed: bool = False
    in_progress: bool = Field(default=False, description="Grade is 'IP': registered this semester, no result yet")
    choosable: bool = Field(default=False, description="The portal offers Choose on this row right now")
    selected_code: Optional[str] = Field(default=None, description="Slot only: the course already picked in the portal cart")
    requisites_text: Optional[str] = None


TermMode = Literal["live", "preview"]
Season = Literal["fall", "spring"]


class Term(BaseModel):
    term_id: str = Field(description="'s' + curriculum semester number, e.g. s5; independent of the date")
    semester: int
    season: Season = Field(description="By parity: odd semester is fall, even is spring")
    year: int
    label: str = Field(description="English fallback, e.g. 'Fall 2027 · Semester 5'; the UI builds its own from the fields")
    year_of_study: int
    mode: TermMode = Field(description="live: some row of this semester is choosable; preview: no sections, no timetable")
    source: Literal["sdu", "demo"]
    is_default: bool = False
    in_window: bool = Field(default=False, description="The registration window offers rows of this semester")


class TermList(BaseModel):
    terms: list[Term]
    default_term_id: str


class ElectiveOption(BaseModel):
    """One course that can fill a slot, as the elective endpoint lists it."""

    code: str
    title: str
    credits: int = 0
    ects: Optional[int] = None
    language: Optional[str] = None
    available: bool = True


# Preferences v2 (§4.6). A hard preference filters, a soft one costs points.

class FreeDayPref(BaseModel):
    day: Weekday
    hard: bool = False


class TimePref(BaseModel):
    time: str = Field(pattern=r"^([01]\d|2[0-3]):[0-5]\d$", description="HH:MM")
    hard: bool = False


class DayWindowPref(BaseModel):
    """Times for one weekday. A bound it names replaces the plan-wide one for that day; a bound it leaves out falls back to the plan-wide one."""

    day: Weekday
    earliest_start: Optional[str] = Field(default=None, pattern=r"^([01]\d|2[0-3]):[0-5]\d$", description="HH:MM")
    latest_end: Optional[str] = Field(default=None, pattern=r"^([01]\d|2[0-3]):[0-5]\d$", description="HH:MM")
    hard: bool = Field(default=False, description="A hard window filters sections; a soft one costs points")
    bias: Optional[Literal["early", "late"]] = Field(
        default=None, description="A small penalty (at most 2 for the whole timetable), not a filter: early prefers the day's classes earlier, late later")


class PlanPreferences(BaseModel):
    free_days: list[FreeDayPref] = Field(default_factory=list)
    day_windows: list[DayWindowPref] = Field(default_factory=list, description="At most one per day")
    earliest_start: Optional[TimePref] = None
    latest_end: Optional[TimePref] = None
    minimize_gaps: bool = True
    avoid_instructors: list[str] = Field(default_factory=list, description="Always a hard filter")
    prefer_instructors: list[str] = Field(default_factory=list, description="A bonus, never a filter")


InterestTag = Literal[
    "ai_ml", "data", "web", "mobile", "security", "systems_networks", "graphics_games", "math",
    "business_management", "design_hci", "humanities",
]


# Plan operations (§6.2). One list type for panel clicks and agent tools.

class AddOp(BaseModel):
    op: Literal["add"] = "add"
    code: str


class RemoveOp(BaseModel):
    op: Literal["remove"] = "remove"
    code: str


class RestoreOp(BaseModel):
    op: Literal["restore"] = "restore"
    code: str


class ChooseElectiveOp(BaseModel):
    op: Literal["choose_elective"] = "choose_elective"
    slot: str
    code: str


class ClearElectiveOp(BaseModel):
    op: Literal["clear_elective"] = "clear_elective"
    slot: str


class SkipSlotOp(BaseModel):
    op: Literal["skip_slot"] = "skip_slot"
    slot: str


class UnskipSlotOp(BaseModel):
    op: Literal["unskip_slot"] = "unskip_slot"
    slot: str


class PinOp(BaseModel):
    op: Literal["pin"] = "pin"
    section_id: str


class UnpinOp(BaseModel):
    op: Literal["unpin"] = "unpin"
    section_id: str


class DismissRepairOp(BaseModel):
    """Keep the timetable as it is. The full or vanished section stays a warning that 'done' asks about."""

    op: Literal["dismiss_repair"] = "dismiss_repair"
    proposal_id: str


class SetRegisteredOp(BaseModel):
    """The student's own correction of the sections they are registered in (spec §4.4). Never sent by the assistant."""

    op: Literal["set_registered"] = "set_registered"
    code: str
    section_ids: list[str] = Field(min_length=1, max_length=6)


class TimeInput(BaseModel):
    time: str = Field(max_length=8, description="Free form: '10', '10.30', '9:30'")
    hard: bool = False


class DayWindowInput(BaseModel):
    day: Weekday
    earliest_start: Optional[str] = Field(default=None, max_length=8, description="Free form: '10', '10.30', '9:30'")
    latest_end: Optional[str] = Field(default=None, max_length=8, description="Free form: '10', '10.30', '9:30'")
    hard: bool = False
    bias: Optional[Literal["early", "late"]] = None


class SetPreferencesOp(BaseModel):
    """Only the keys given change. Times may come as '10', '10.30' or '10:30'; the domain normalizes them."""

    op: Literal["set_preferences"] = "set_preferences"
    free_days: Optional[list[FreeDayPref]] = None
    earliest_start: Optional[TimeInput] = None
    latest_end: Optional[TimeInput] = None
    day_windows: Optional[list[DayWindowInput]] = Field(
        default=None, description="Replaces the whole list; a day listed twice keeps its last entry")
    minimize_gaps: Optional[bool] = None
    avoid_instructors: Optional[list[str]] = None
    prefer_instructors: Optional[list[str]] = None
    interests: Optional[list[InterestTag]] = None
    clear: list[Literal["free_days", "earliest_start", "latest_end", "day_windows", "avoid_instructors",
                        "prefer_instructors", "interests"]] = Field(default_factory=list)


PlanOp = Annotated[
    Union[AddOp, RemoveOp, RestoreOp, ChooseElectiveOp, ClearElectiveOp, SkipSlotOp, UnskipSlotOp,
          PinOp, UnpinOp, SetPreferencesOp, DismissRepairOp, SetRegisteredOp],
    Field(discriminator="op"),
]

OpStatus = Literal["applied", "rejected", "needs_confirmation", "unchanged"]
OpName = Literal[
    "add", "remove", "restore", "choose_elective", "clear_elective", "skip_slot", "unskip_slot", "pin", "unpin",
    "set_preferences", "dismiss_repair", "set_registered", "select_alternative", "apply_repair",
]
OpReason = Literal[
    "already_in_plan", "not_in_curriculum", "already_passed", "in_progress", "not_eligible", "not_in_plan",
    "registered", "mandatory", "not_excluded", "unknown_slot", "electives_unavailable", "not_an_option",
    "unknown_section", "preview_term", "invalid_time", "unknown_alternative", "stale_proposal", "unknown_proposal",
    "student_only", "not_registered", "not_a_bundle", "option_unavailable", "provisional",
]


class OpResult(BaseModel):
    op: OpName
    ref: str = Field(description="The course code, slot or section the op was about")
    status: OpStatus
    reason: Optional[OpReason] = Field(default=None, description="Why it was rejected or needs confirmation; the UI localises by this code. 'provisional' on an applied add/choose_elective: it counts only if the prerequisites in params are passed")
    params: dict[str, str] = Field(default_factory=dict, description="Values for the localised reason, e.g. codes; provisional: prerequisites (comma-separated codes)")
    message: str = Field(default="", description="English fallback")
    confirm_id: Optional[str] = Field(default=None, description="needs_confirmation: id of the deferred op, e.g. remove:INF351. The server asks the student with a card; only the student's own click on it (a remove sent as the student) applies it. The assistant can never confirm")


class PlanOpsRequest(BaseModel):
    expected_version: int
    ops: list[PlanOp] = Field(min_length=1, max_length=20)


IssueCode = Literal[
    "not_eligible", "timetable_conflict", "slot_unchosen", "over_credit_limit", "no_sections",
    "electives_unavailable", "unplaced", "section_full", "section_gone", "pinned_full",
    "registered_section_unknown", "final_outdated", "prereq_unknown", "slot_skipped",
    "mandatory_excluded", "seats_unverified", "preview_term",
]
IssueSeverity = Literal["blocking", "warning", "info"]


class PlanIssue(BaseModel):
    code: IssueCode
    severity: IssueSeverity
    ref: Optional[str] = Field(default=None, description="Course code, slot or section id")
    message: str


Stage = Literal["courses", "timetable", "final"]


# Timetable v2 (§6.3)

class PenaltyItem(BaseModel):
    signal: Literal["soft_free_day", "soft_early_start", "soft_late_end", "gap", "missed_instructor",
                    "low_seats", "changed_section", "early_bias", "late_bias"]
    weight: int
    count: int
    ref: Optional[str] = None


class TimetableMetrics(BaseModel):
    gaps: int
    days: list[Weekday]
    earliest_start: Optional[str] = None
    latest_end: Optional[str] = None
    min_seats: Optional[int] = None


class Timetable(BaseModel):
    id: str = Field(description="A, B or C for alternatives; 'current' for the plan's timetable")
    section_ids: list[str] = Field(description="Sections BYTAN chose; registered sections are not repeated here")
    meetings: list[Meeting] = Field(description="Includes the registered sections' meetings")
    penalty: int
    breakdown: list[PenaltyItem]
    metrics: TimetableMetrics
    labels: list[str] = Field(default_factory=list, description="Strict wins only: fewest_gaps, fewest_days, free_day:fri, starts_latest, most_seats, best_match (lowest penalty); otherwise alternative")
    full_sections: list[str] = Field(default_factory=list, description="Used only because every bundle of the course is full")


class Unplaced(BaseModel):
    code: str
    reason: Literal["no_sections", "filtered", "conflict", "search_limit", "not_built"]
    filters: list[str] = Field(default_factory=list, description="Filters that each alone remove every bundle, e.g. free_day:fri")
    conflicts_with: list[str] = Field(default_factory=list)


class Relaxation(BaseModel):
    kind: Literal["free_day", "earliest_start", "latest_end", "day_window", "avoid_instructor", "pin"]
    ref: str = Field(description="fri, 10:00, an instructor name or a section id; day_window: the weekday")
    cost: int = Field(description="free_day: classes that day; time: days that break it; pin: sections changed")
    section_ids: list[str]


class Drop(BaseModel):
    code: str
    slot: Optional[str] = Field(default=None, description="Set for an elective: offer another option for this slot instead")


class Diagnostics(BaseModel):
    no_choice: list[Unplaced] = Field(default_factory=list)
    incompatible_pairs: list[tuple[str, str]] = Field(default_factory=list)
    relaxations: list[Relaxation] = Field(default_factory=list)
    drops: list[Drop] = Field(default_factory=list)
    search_complete: bool = Field(default=True, description="False when a diagnostic run hit the search limit")


class Backup(BaseModel):
    for_section: str
    section_ids: list[str] = Field(description="Sections that replace for_section (a whole bundle for a lecture)")
    replaces: list[str] = Field(description="Current sections that change if this backup is taken")
    seats_left: int


class BuildOutcome(BaseModel):
    timetables: list[Timetable] = Field(description="Best first; one unless mode is alternatives")
    unplaced: list[Unplaced] = Field(default_factory=list)
    diagnostics: Optional[Diagnostics] = None
    search_complete: bool = True


class RepairProposal(BaseModel):
    id: str
    base_section_ids: list[str] = Field(description="The timetable the proposal was made for; stale once that changes")
    section_ids: list[str]
    replaced: dict[str, list[str]] = Field(description="Old section id -> the sections that replace it")
    reasons: dict[str, Literal["full", "gone"]]
    unresolved: list[str] = Field(default_factory=list, description="Course codes with no free replacement")
    kinds: dict[str, SectionKind] = Field(default_factory=dict, description="Kind of each section in reasons, when known")


# Plan parts that reach the client. The stored plan state (PlanState) is not part of the contract:
# it lives in bytan/domain/state.py.

class AlternativeRef(BaseModel):
    id: str
    section_ids: list[str]
    labels: list[str] = Field(default_factory=list)
    meetings: list[Meeting] = Field(default_factory=list, description="Includes the registered sections' meetings")
    metrics: Optional[TimetableMetrics] = None
    penalty: int = 0


class ChecklistRow(BaseModel):
    section_id: str
    course_code: str
    kind: SectionKind
    slots: list[Slot]
    instructor: str
    seats_left: Optional[int] = None
    registered: bool = Field(default=False, description="Already registered in the portal: shown checked, no backups")
    gone: bool = Field(default=False, description="The section vanished from the SDU data; the row stays so the student sees the gap")
    backups: list[Backup] = Field(default_factory=list)


class FinalSnapshot(BaseModel):
    rows: list[ChecklistRow] = Field(description="Riskiest first: vanished sections, then fewest seats; registered rows last")
    seats_at: datetime
    done: list[str] = Field(default_factory=list, description="Section ids the student ticked")
    outdated: bool = False


CourseStatus = Literal["available", "provisional", "locked", "prereq_unknown", "retake", "no_sections", "registered"]
CourseSource = Literal["mandatory", "registered", "slot", "retake", "debt", "ahead", "added"]
CandidateKind = Literal["retake", "debt", "earlier", "ahead", "elective"]


class PrereqRef(BaseModel):
    code: str
    title: str


class PlanCourse(BaseModel):
    code: str
    title: str
    credits: int
    source: CourseSource
    status: CourseStatus
    reason: str = Field(default="", description="English fallback")
    reason_code: ReasonCode = "open"
    params: dict[str, str] = Field(default_factory=dict)
    missing: list[PrereqRef] = Field(default_factory=list, description="Prerequisites the student has not passed")
    provisional_for: list[PrereqRef] = Field(default_factory=list, description="Prerequisites in progress that this course depends on")
    slot: Optional[str] = None


class PlanSlot(BaseModel):
    code: str = Field(description="The plan's key for the slot: the row code, or '<code>#2' for a repeat; '<code>@<semester>' for another semester's slot")
    group: Optional[str] = None
    semester: int
    credits: int
    choice: Optional[str] = None
    choice_from: Optional[Literal["plan", "portal"]] = None
    skipped: bool = False


class PlanCandidate(BaseModel):
    code: str
    title: str
    credits: int
    kind: CandidateKind
    semester: int
    slot_key: Optional[str] = Field(default=None, description="Slot rows only: the key to pass to choose_elective")
    check_in_portal: bool = Field(default=False, description="Not choosable now; the portal decides (§13 Q3)")
    reason: str = Field(default="", description="English fallback")
    reason_code: ReasonCode = "elective_open"
    params: dict[str, str] = Field(default_factory=dict)


class ExcludedCourse(BaseModel):
    code: str
    title: str
    credits: int
    source: CourseSource


StepCode = Literal[
    "add", "remove", "restore", "choose_elective", "clear_elective", "skip_slot", "unskip_slot", "pin", "unpin",
    "set_preferences", "dismiss_repair", "set_registered", "select_alternative", "apply_repair", "note",
]


class StepItem(BaseModel):
    """One change of a history step. The UI localises by `code` and `params`; `note` carries free text in params.text."""

    code: StepCode
    params: dict[str, str] = Field(default_factory=dict, description="add/remove/restore: code; choose_elective: slot, code; clear/skip/unskip: slot; pin/unpin: section; set_registered: code; select_alternative: id; set_preferences: one key per changed wish (free_days 'fri:hard,mon', earliest_start/latest_end 'HH:MM' with *_hard, minimize_gaps, avoid_instructors, prefer_instructors, interests, clear); dismiss_repair/apply_repair: proposal, replaced, with (section ids)")


class LastStep(BaseModel):
    actor: Literal["student", "assistant", "system"]
    items: list[StepItem] = Field(description="What the step did, one item per change")
    summary: str = Field(description="English fallback, e.g. '+INF271; fri free'")


class PlanDiff(BaseModel):
    """What one request changed, for the chat chips and the pane."""

    courses_added: list[str] = Field(default_factory=list)
    courses_removed: list[str] = Field(default_factory=list)
    sections_added: list[str] = Field(default_factory=list)
    sections_removed: list[str] = Field(default_factory=list)
    credits_before: int = 0
    credits_after: int = 0


class SectionBundle(BaseModel):
    section_ids: list[str]
    sections: list[Section]
    seats_left: int = Field(description="The fewest seats among the bundle's sections")
    current: bool = Field(description="This is what the timetable (or the registration) holds now")
    fits: bool = Field(description="It fits around the rest of the timetable and the registered sections, as is")
    pinned: bool = Field(default=False, description="Every pin of the course is in it, and there is at least one")


class CourseSections(BaseModel):
    """What the section picker and 'pin' from a grid click need: every combination the portal accepts."""

    code: str
    title: str
    links_known: bool
    bundles: list[SectionBundle]
    registered: list[str] = Field(default_factory=list, description="Section ids the student is registered in")
    pins: list[str] = Field(default_factory=list, description="The student's pins of this course")


class CourseFacts(BaseModel):
    """One course outside the plan view: facts, the verdict (provisional rule applied), what it unlocks, sections."""

    code: str
    title: str
    credits: int
    ects: Optional[int] = None
    kind: Literal["mandatory", "elective"]
    department: str
    semester: Optional[int] = None
    requisites_text: Optional[str] = None
    prerequisites_known: bool
    requires: list[PrereqRef]
    corequires: list[PrereqRef]
    unlocks: list[PrereqRef] = Field(description="Courses that need this one and are not passed yet")
    in_plan: bool
    source: Optional[CourseSource] = None
    eligible: Optional[bool] = Field(description="None: prerequisites could not be read")
    reason: str = Field(description="English fallback")
    reason_code: ReasonCode
    params: dict[str, str] = Field(default_factory=dict)
    missing: list[PrereqRef] = Field(default_factory=list)
    provisional_for: list[PrereqRef] = Field(default_factory=list)
    row_status: Optional[Literal["passed", "failed", "in_progress", "planned"]] = Field(
        default=None, description="Only for a curriculum row with no course record: what the row itself says; sections is then None and reason_code no_course_data unless passed or in progress")
    sections: Optional[CourseSections] = None


class SeatChange(BaseModel):
    section_id: str
    seats_before: int
    seats_after: int


class SeatRefresh(BaseModel):
    view: "PlanView"
    changed: list[SeatChange] = Field(description="Seat counts of the plan's courses' sections that moved with this refresh")


class PlanView(BaseModel):
    term: Term
    seats_checked_at: Optional[datetime] = Field(default=None, description="Last forced seat refresh; None means not verified")
    credits: int
    credit_limit: int
    credit_limit_source: Literal["account"] = "account"
    courses: list[PlanCourse]
    slots: list[PlanSlot]
    candidates: list[PlanCandidate]
    excluded: list[ExcludedCourse]
    pins: list[str] = Field(default_factory=list, description="Section ids the student pinned")
    registered: dict[str, list[str]] = Field(default_factory=dict, description="Course -> section ids the student is registered in")
    preferences: PlanPreferences
    interests: list[InterestTag]
    timetable: Optional[Timetable] = None
    unplaced: list[Unplaced] = Field(default_factory=list)
    search_complete: bool = True
    diagnostics: Optional[Diagnostics] = Field(default=None, description="Why the timetable cannot be built and what could give; set when something is unplaced")
    alternatives: list[AlternativeRef] = Field(default_factory=list)
    issues: list[PlanIssue]
    stage: Stage
    next_actions: list[str] = Field(description="Up to 3: choose_elective:<slot>, decide_retake:<code>, resolve_issue:<code>, show_timetable, show_alternatives, finalize, refresh_seats")
    repair: Optional[RepairProposal] = None
    final: Optional[FinalSnapshot] = None
    can_undo: bool = False
    last_step: Optional[LastStep] = None
    version: int


SeatRefresh.model_rebuild()


class PlanOpsResult(BaseModel):
    view: PlanView
    results: list[OpResult]
    diff: PlanDiff


# Electives (§6.4)

class Signal(BaseModel):
    name: Literal["interest", "fits_unchanged", "unlocks", "seats_open", "low_seats"]
    weight: int
    detail: str = Field(default="", description="English fallback")
    params: dict[str, str] = Field(default_factory=dict, description="interest: tag; unlocks: course")


class ElectiveFacts(BaseModel):
    code: str
    title: str
    credits: int
    ects: Optional[int] = None
    language: Optional[str] = None
    eligible: Optional[bool] = Field(description="None: prerequisites could not be read")
    reason: str = Field(description="English fallback")
    reason_code: ReasonCode = "open"
    params: dict[str, str] = Field(default_factory=dict)
    provisional_for: list[str] = Field(default_factory=list)
    has_sections: bool
    seats_left: int = Field(description="Sum over the course's sections")
    fits: bool = Field(description="A timetable with this option exists, possibly after changes")
    fits_unchanged: bool = Field(description="It fits around the current timetable as is, with the slot's current choice taken out")
    unlocks: list[str]
    tags: list[InterestTag]
    signals: list[Signal]
    score: int


class ElectiveOptionsView(BaseModel):
    slot: str
    ranked: list[ElectiveFacts] = Field(description="Eligible first by score; unknown prerequisites last")
    unavailable: list[ElectiveFacts]


class FinalizeResult(BaseModel):
    status: Literal["done", "blocked", "needs_confirmation", "repair_needed"]
    issues: list[PlanIssue] = Field(default_factory=list, description="blocked: blocking; needs_confirmation: warnings")
    repair: Optional[RepairProposal] = None
    final: Optional[FinalSnapshot] = None


class SelectAlternativeRequest(BaseModel):
    alternative_id: str
    expected_version: Optional[int] = None


class RepairRequest(BaseModel):
    proposal_id: str
    expected_version: Optional[int] = None


class FinalizeRequest(BaseModel):
    confirmed: bool = False
    expected_version: Optional[int] = None


class FinalizeResponse(BaseModel):
    result: FinalizeResult
    view: PlanView


class ChecklistRequest(BaseModel):
    done: list[str] = Field(max_length=60, description="Section ids the student ticked")


class PlanConflict(BaseModel):
    """The 409 body: the plan moved on since the client's `expected_version`; here is the fresh view."""

    error: Literal["version_conflict"] = "version_conflict"
    message: str
    view: PlanView


# ---------- chats + assistant ----------

ToolName = Literal[
    "get_student_context", "get_available_courses", "get_course_details", "get_prerequisites",
    "check_eligibility", "check_selection", "explain_locked_course", "get_recommendation_candidates",
    "recommend_courses", "detect_conflicts", "build_timetable", "update_preferences", "ask_question",
]
ToolStatus = Literal["running", "ok", "insufficient_data", "error"]


class ToolTrace(BaseModel):
    id: str
    name: ToolName
    status: ToolStatus
    note: str = ""


class QuestionOption(BaseModel):
    id: str
    label: str
    meta: str = ""


class Question(BaseModel):
    id: str
    title: str
    options: list[QuestionOption]
    multi: bool = False


CardKind = Literal["plan", "course", "locked", "recommend", "conflict", "preferences", "variants", "saved", "missing_data"]


class Card(BaseModel):
    kind: CardKind
    data: dict[str, Any]


class Message(BaseModel):
    id: str
    role: Literal["user", "assistant"]
    text: str
    tools: list[ToolTrace] = Field(default_factory=list)
    cards: list[Card] = Field(default_factory=list)
    question: Optional[Question] = None
    created_at: datetime


class ChatSummary(BaseModel):
    id: str
    title: str
    meta: str = Field(default="", description="One short status line for the sidebar")
    updated_at: datetime


class SavedPlan(BaseModel):
    variant: Variant
    saved_at: datetime


class Chat(BaseModel):
    id: str
    title: str
    messages: list[Message]
    variants: list[Variant] = Field(default_factory=list, description="Latest built variants, for the pane")
    saved: Optional[SavedPlan] = None
    isolated_plan: bool | None = None


class ChatCreate(BaseModel):
    title: Optional[str] = Field(default=None, max_length=80)
    isolated_plan: bool = Field(default=False, description="Start with a fresh semester plan owned by this chat")


class ChatRename(BaseModel):
    title: str = Field(min_length=1, max_length=80)


class SendMessage(BaseModel):
    text: str = Field(min_length=1, max_length=2000)
    answer: Optional[dict[str, list[str]]] = Field(default=None, description="question_id -> chosen option ids")


class SavePlan(BaseModel):
    variant_id: str


class ApiError(BaseModel):
    error: str
    message: str

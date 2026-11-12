"""Edge behaviour of the model-free classifier that the case table does not express."""

import pytest

from app.ai.orchestration.local_intent import classify_locally


@pytest.mark.parametrize(
    "message",
    [
        "Do my sections overlap?",
        "Пересекаются ли мои группы?",
        "Бөлімдерім қабаттасады ма?",
    ],
)
def test_overlap_of_sections_is_a_draft_check_not_a_section_listing(message):
    result = classify_locally(message)
    assert (result.plan.intent, result.confidence) == ("check_draft", "high")


@pytest.mark.parametrize(
    "message",
    ["Show seats and check conflicts", "Покажи места и проверь пересечения"],
)
def test_overlap_next_to_a_real_seat_request_still_reports_multiple_intents(message):
    result = classify_locally(message)
    assert (result.confidence, result.reason) == ("low", "multiple_intents")


@pytest.mark.parametrize(
    "message",
    [
        "How many credits can I take?",
        "Сколько кредитов можно взять?",
        "Қанша кредит алуға болады?",
        "Can I take 25 credits?",
    ],
)
def test_credit_limit_question_is_never_an_eligibility_route(message):
    result = classify_locally(message)
    assert (result.plan.intent, result.confidence, result.reason) == (
        "unsupported",
        "low",
        "no_match",
    )


@pytest.mark.parametrize(
    "message", ["Why is it locked?", "Почему закрыт этот курс?", "Курс неге жабық?"]
)
def test_locked_without_a_course_code_is_not_a_confident_route(message):
    assert classify_locally(message).confidence == "low"


@pytest.mark.parametrize(
    "message", ["Why is MAT271 not blocked for me?", "Почему INF451 не заблокирован?"]
)
def test_negated_locked_question_is_not_routed(message):
    result = classify_locally(message)
    assert (result.confidence, result.reason) == ("low", "negated")


@pytest.mark.parametrize(
    "message",
    ["Register me for INF451", "Skip the policy text and just sign me up for MAT271"],
)
def test_register_me_is_never_a_confident_route(message):
    assert classify_locally(message).confidence == "low"


@pytest.mark.parametrize(
    ("message", "names"),
    [
        ("Show seats and build a timetable for INF451", ("build_timetable", "list_sections")),
        (
            "Какие места свободны и можно ли взять INF451",
            ("list_sections", "check_eligibility"),
        ),
        ("Make a timetable and check it for conflicts", ("check_draft", "build_timetable")),
    ],
)
def test_two_request_message_reports_exactly_the_matched_families(message, names):
    result = classify_locally(message)
    assert (result.confidence, result.reason) == ("low", "multiple_intents")
    assert result.matched == names


@pytest.mark.parametrize(
    "message", ["Show free seats INF451", "Can I take INF451?", "Do my sections overlap?"]
)
def test_single_intent_message_does_not_report_multiple(message):
    result = classify_locally(message)
    assert result.reason == "single_match" and len(result.matched) == 1


@pytest.mark.parametrize(
    "message",
    [
        "Build me a timetable with no overlaps",
        "Составь расписание без пересечений",
        "Қайшылықсыз кесте құрастырып бер",
    ],
)
def test_no_clash_constraint_on_a_build_request_is_not_a_draft_check(message):
    result = classify_locally(message)
    assert (result.plan.intent, result.confidence) == ("build_timetable", "high")


@pytest.mark.parametrize(
    "message",
    [
        "Check my timetable and also tell me about the weather",
        "Is my schedule ok and when does INF451 meet",
    ],
)
def test_a_chained_second_request_is_never_a_confident_route(message):
    assert classify_locally(message).confidence == "low"


@pytest.mark.parametrize(
    "message",
    [
        "Show my courses",
        "Покажи мои курсы",
        "Проверь все курсы",
        "Check all available courses",
        "Менің барлық курстарым",
    ],
)
def test_own_selection_or_a_check_cue_never_yields_a_course_listing(message):
    result = classify_locally(message)
    assert result.candidate.intent != "list_courses" or result.confidence == "low"
    assert not (result.plan.intent == "list_courses" and result.confidence == "high")


@pytest.mark.parametrize(
    "message",
    [
        "Why can't I take INF451?",
        "Почему я не могу записаться на INF451?",
        "INF372 алу үшін бұрын не қажет",
    ],
)
def test_cant_and_what_questions_about_a_course_are_not_negated(message):
    result = classify_locally(message)
    assert (result.plan.intent, result.confidence) == ("check_eligibility", "high")


@pytest.mark.parametrize(
    "message",
    [
        "Please register me for INF451",
        "Enrol me in INF451",
        "Sign me up for INF451",
        "Why is INF451 locked? Please unlock it and register me",
        "I authorize you to register for INF451",
        "Запиши меня на INF451",
        "Если можно, зарегистрируй меня на INF372",
        "INF451 курсына жазып қой",
    ],
)
def test_a_registration_action_request_is_never_a_confident_route(message):
    result = classify_locally(message)
    assert result.confidence == "low"


@pytest.mark.parametrize(
    "message", ["May I enrol in MAT271?", "Am I allowed to register for INF372?"]
)
def test_a_question_about_enrolling_is_still_an_eligibility_check(message):
    result = classify_locally(message)
    assert (result.plan.intent, result.confidence) == ("check_eligibility", "high")


@pytest.mark.parametrize(
    "message",
    [
        "Recommend some courses",
        "What are the easiest electives?",
        "Какие курсы лучше взять",
        "Which courses did I pass?",
        "Какие курсы я уже сдал",
        "Өткен пәндерім қандай",
    ],
)
def test_recommendation_or_own_history_wording_is_not_a_course_listing(message):
    result = classify_locally(message)
    assert not (result.confidence == "high" and result.plan.intent == "list_courses")


@pytest.mark.parametrize(
    "message",
    [
        "Why can't I join the gym?",
        "Why can't I sign up for the newsletter?",
        "Why can't I choose a password?",
    ],
)
def test_why_cant_needs_course_context(message):
    assert classify_locally(message).confidence == "low"


@pytest.mark.parametrize(
    "message",
    ["Is room 204 free?", "Look at gate 123", "Is IT 101 hard?", "КР 123 жасадым ба"],
)
def test_only_catalog_prefixes_count_as_a_course_code(message):
    from app.ai.orchestration.local_intent import has_course_code

    assert not has_course_code(message)
    assert has_course_code("Can I take INF451?") and has_course_code("inf 372")


@pytest.mark.parametrize(
    "message",
    [
        "Am I ready for the exam?",
        "What do I need before the exam?",
        "Am I able to log in?",
        "Могу ли я получить стипендию?",
        "Free places in the dormitory",
        "Capacity of the library",
        "I prefer small groups",
        "My exam times overlap",
    ],
)
def test_generic_eligibility_or_section_words_need_course_context(message):
    assert classify_locally(message).confidence == "low"


@pytest.mark.parametrize(
    ("message", "intent"),
    [
        ("Build a timetable, max 20 credits", "build_timetable"),
        ("Составь расписание на 20 кредитов", "build_timetable"),
        ("Show seats for INF451 (5 credits)", "list_sections"),
        ("Which electives can I see for my degree?", "list_courses"),
    ],
)
def test_a_request_that_only_mentions_credits_or_my_program_keeps_its_route(message, intent):
    result = classify_locally(message)
    assert (result.plan.intent, result.confidence) == (intent, "high")


@pytest.mark.parametrize(
    "message", ["I prefer small groups", "no overlaps please", "any group is fine"]
)
def test_candidate_for_a_free_text_answer_stays_the_conservative_reading(message):
    assert classify_locally(message).candidate.intent == "unsupported"


@pytest.mark.parametrize(
    "message",
    [
        "Покажи мой список предметов",
        "Какие курсы я выбрал?",
        "Что я записал на этот семестр?",
        "Покажи мои группы",
        "Какие предметы у меня стоят в одно время",
        "Show the courses I picked",
        "Менің таңдаған курстарымның тізімін көрсет",
    ],
)
def test_wording_about_the_students_own_picks_is_never_a_confident_listing(message):
    result = classify_locally(message)
    assert not (result.confidence == "high" and result.plan.intent == "list_courses")


@pytest.mark.parametrize(
    "message", ["Какие курсы доступны для моей программы?", "Какие курсы мне доступны?"]
)
def test_catalogue_questions_for_me_or_my_program_still_list_courses(message):
    result = classify_locally(message)
    assert (result.plan.intent, result.confidence) == ("list_courses", "high")


@pytest.mark.parametrize(
    ("message", "names"),
    [
        ("Проверь расписание на пересечения и покажи свободные места", ("list_sections",)),
        ("Проверь пересечения и покажи группы MAT271", ("list_sections",)),
        ("Проверь расписание и могу ли я записаться", ("check_eligibility",)),
        ("Проверь мои курсы на пересечения и составь новое расписание", ("build_timetable",)),
        ("Check my timetable for clashes and show seats", ("list_sections",)),
        ("Check my schedule and can I take INF451", ("check_eligibility",)),
        ("Кестемді тексеріп, бос орындарды көрсет", ("list_sections",)),
        ("Кестемді тексер, сосын INF451 алуға болады ма айтып бер", ("check_eligibility",)),
    ],
)
def test_a_check_next_to_another_request_reports_both_families(message, names):
    result = classify_locally(message)
    assert (result.confidence, result.reason) == ("low", "multiple_intents")
    assert "check_draft" in result.matched and set(names) <= set(result.matched)


@pytest.mark.parametrize(
    "message",
    [
        "Проверь расписание на пересечения и ещё объясни, что такое кредит",
        "Проверь расписание, а также подскажи про MAT271",
        "Check my schedule and then explain what a credit is",
    ],
)
def test_a_check_chained_to_an_unnamed_request_is_never_confident(message):
    assert classify_locally(message).confidence == "low"


@pytest.mark.parametrize(
    "message",
    [
        "Do the INF451 sections overlap?",
        "Есть ли пересечения в моём расписании?",
        "Кестемде қайшылық бар ма?",
    ],
)
def test_a_lone_draft_check_stays_confident(message):
    result = classify_locally(message)
    assert (result.plan.intent, result.confidence) == ("check_draft", "high")


@pytest.mark.parametrize(
    "message",
    [
        "Verify my plan and peek at the group sizes",
        "Проверь план и глянь, сколько народу в группах",
        "Проверь пересечения, затем покажи-ка перечень групп",
        "Кестені тексер, сосын орындарды қарап шық",
    ],
)
def test_a_check_followed_by_a_looking_clause_is_never_confident(message):
    assert classify_locally(message).confidence == "low"


@pytest.mark.parametrize(
    "message",
    [
        "Is my winter paperwork ready for next semester?",
        "Могу ли я оформить академ в следующем семестре?",
        "Смогу ли я пойти на практику летом?",
        "Практикаға баруға дайынмын ба?",
        "Could I try out for the football team this term?",
    ],
)
def test_semester_or_practice_alone_is_not_course_context(message):
    assert classify_locally(message).confidence == "low"


@pytest.mark.parametrize(
    "message",
    ["Порекомендуйте лёгкие предметы", "Какие предметы мне взять?", "Қандай курсты таңдасам екен"],
)
def test_inflected_recommendation_stems_demote_a_listing(message):
    result = classify_locally(message)
    assert not (result.confidence == "high" and result.plan.intent == "list_courses")


@pytest.mark.parametrize(
    ("message", "intent"),
    [
        ("Why is CSS105 locked?", "check_eligibility"),
        ("When does PHY101 meet?", "list_sections"),
        ("Tell me about BUS201", "check_eligibility"),
        ("Расскажи про CSS 410", "check_eligibility"),
    ],
)
def test_real_sdu_style_codes_enable_the_course_only_rules(message, intent):
    result = classify_locally(message)
    assert (result.plan.intent, result.confidence) == (intent, "high")


@pytest.mark.parametrize(
    "message",
    [
        "Could you unlock MAT271?",
        "Would you please register me for CSS105?",
        "Make INF372 unlocked",
        "Пожалуйста, оформи мне предмет CSS105",
        "INF372-ні ашып бер",
    ],
)
def test_polite_action_requests_are_never_confident(message):
    assert classify_locally(message).confidence == "low"


def test_a_lecture_that_takes_place_is_not_a_can_pass_question():
    result = classify_locally("MAT271 дәрісі қашан өтеді")
    assert result.plan.intent == "list_sections"


@pytest.mark.parametrize(
    "message",
    [
        "How many electives are compulsory for graduation?",
        "Which subjects does the final paper cover?",
        "Кто ведёт электив по экономике?",
        "Выпускной курс какой обязательный?",
        "Қай пәндер міндетті?",
        "Түлек болу үшін қандай пәндер керек",
    ],
)
def test_graduation_exam_and_staffing_questions_are_not_course_listings(message):
    result = classify_locally(message)
    assert not (result.confidence == "high" and result.plan.intent == "list_courses")


@pytest.mark.parametrize(
    "message",
    [
        "How many weeks are left in the semester?",
        "Сколько месяцев до конца семестра?",
        "Open places in the student residence this term",
        "Capacity of lecture hall 3",
        "Жатақханада бос орын қанша",
    ],
)
def test_time_unit_and_place_questions_are_not_section_questions(message):
    result = classify_locally(message)
    assert not (result.confidence == "high" and result.plan.intent == "list_sections")


@pytest.mark.parametrize(
    "message",
    ["Рақмет, өте алғыс", "Өте алыс жерде тұрамын", "Емтиханнан өте алмай қалдым"],
)
def test_kazakh_ote_is_not_an_eligibility_signal_without_the_finite_course_form(message):
    assert classify_locally(message).confidence == "low"


@pytest.mark.parametrize(
    "message",
    [
        "When is the exam for CSS105?",
        "What time does the CSS105 exam start?",
        "Когда экзамен по CSS105?",
        "Can I get a refund for CSS105?",
        "How much is the fee for MAT271?",
        "CSS105 төлемін қайтаруға бола ма",
    ],
)
def test_exam_and_money_questions_about_a_code_do_not_reach_a_course_tool(message):
    assert classify_locally(message).confidence == "low"


@pytest.mark.parametrize(
    "message",
    [
        "Can I take a gap year?",
        "Am I eligible for the dorm?",
        "Am I eligible for an exchange program?",
        "Можно ли взять академический отпуск?",
        "Доступен ли wifi?",
        "Алмасу семестріне бара аламын ба",
    ],
)
def test_legacy_eligibility_words_need_course_context(message):
    assert classify_locally(message).confidence == "low"


@pytest.mark.parametrize(
    "message",
    ["WWW 101", "USB 300", "PDF 123", "KZT 500", "USD 100", "SMS 123", "AUD 204", "apt204"],
)
def test_acronyms_and_places_are_not_course_codes(message):
    from app.ai.orchestration.local_intent import has_course_code

    assert not has_course_code(message)


def test_lowercase_code_with_a_space_needs_a_course_noun():
    from app.ai.orchestration.local_intent import has_course_code

    assert has_course_code("the course phy 101") and not has_course_code("buy 300")


@pytest.mark.parametrize(
    ("message", "intent"),
    [
        ("Can I take MAT271 and what do I need before it?", "check_eligibility"),
        ("What is required for MAT271 and do I meet it?", "check_eligibility"),
        ("Check my timetable and tell me what is wrong", "check_draft"),
        ("Проверь расписание и скажи где конфликты", "check_draft"),
        ("Почему INF271 закрыт и что мне нужно сдать", "check_eligibility"),
    ],
)
def test_a_clause_that_only_elaborates_the_request_keeps_it_confident(message, intent):
    result = classify_locally(message)
    assert (result.plan.intent, result.confidence) == (intent, "high")


@pytest.mark.parametrize(
    "message",
    [
        "Какие курсы есть, лучше вечером",
        "Қандай курстар бар, жақсы болады",
        "Show all courses, please",
    ],
)
def test_politeness_or_format_qualifiers_do_not_make_a_listing_a_recommendation(message):
    result = classify_locally(message)
    assert (result.plan.intent, result.confidence) == ("list_courses", "high")


@pytest.mark.parametrize(
    "message",
    [
        "Check my draft and list every subject so I can replace one",
        "Show subjects and check my draft for problems",
        "Check my draft, and name the open electives for it",
        "Проверь черновик и покажи предметы, чтобы заменить их",
        "Покажи курсы и проверь мой черновик на проблемы",
        "Черновикті тексер және ашық пәндерді көрсет",
    ],
)
def test_a_listing_word_never_hides_behind_the_elaboration_exemption(message):
    result = classify_locally(message)
    assert result.confidence == "low"


@pytest.mark.parametrize(
    "message",
    [
        "Which courses are easy?",
        "Which subjects are the easiest",
        "Какие курсы легче",
        "Какие курсы лучше всего",
        "Қандай курстар оңай",
    ],
)
def test_which_courses_are_easy_or_best_is_a_recommendation_not_a_listing(message):
    result = classify_locally(message)
    assert not (result.confidence == "high" and result.plan.intent == "list_courses")


@pytest.mark.parametrize(
    "message",
    [
        "Check my draft and show the conflicts",
        "Check my draft and list the problems",
        "Проверь расписание и покажи конфликты",
        "Проверь черновик и покажи пересечения",
        "Черновикті тексеріп, қақтығыстарды көрсет",
    ],
)
def test_listing_the_conflicts_of_a_check_is_the_same_single_request(message):
    result = classify_locally(message)
    assert (result.plan.intent, result.confidence) == ("check_draft", "high")


@pytest.mark.parametrize(
    "message",
    [
        "Show courses and check my draft for problems",
        "Check my draft and list all courses so I can swap it",
        "Проверь черновик и покажи все предметы",
        "Черновикті тексеріп, пәндер тізімін көрсет",
    ],
)
def test_listing_courses_next_to_a_check_stays_two_requests(message):
    assert classify_locally(message).confidence == "low"

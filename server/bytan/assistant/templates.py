"""Language detection (spec §8.8) and the assistant's own sentences in ru, en and kk.

Every string the server writes itself (the brief, answers to clicks, refusals, the fallback, the summary that
follows a stopped answer) lives here, so a reply is always in the student's language and always from data.

KAZAKH (`kk`): written by the team without a Kazakh speaker to hand. Every kk string below, and the
free-day / start-time marker words in the prompt, still needs review by a Kazakh-speaking teammate (§4.6).
"""

from __future__ import annotations

import re
from typing import Any

from bytan.domain.plan import normalize_time
from bytan.schemas import OpResult, PlanIssue, PlanPreferences, PlanView, StepItem, Term

KK_LETTERS = re.compile("[әғқңөұүһі]", re.I)
CYRILLIC = re.compile("[а-яё]", re.I)
LATIN = re.compile("[a-z]", re.I)


def detect_language(text: str, previous: str | None, fallback: str = "en") -> str:
    """By the last message: Kazakh letters, else Cyrillic, else Latin; with no letters, the last reply's language."""
    if KK_LETTERS.search(text):
        return "kk"
    if CYRILLIC.search(text):
        return "ru"
    if LATIN.search(text):
        return "en"
    return previous if previous in ("ru", "en", "kk") else fallback


SEASON = {"ru": {"fall": "Осень", "spring": "Весна"}, "en": {"fall": "Fall", "spring": "Spring"},
          "kk": {"fall": "күз", "spring": "көктем"}}
DAYS = {"ru": dict(mon="пн", tue="вт", wed="ср", thu="чт", fri="пт", sat="сб"),
        "en": dict(mon="mon", tue="tue", wed="wed", thu="thu", fri="fri", sat="sat"),
        "kk": dict(mon="дс", tue="сс", wed="ср", thu="бс", fri="жм", sat="сб")}
DAYS_FULL = {"ru": dict(mon="понедельник", tue="вторник", wed="среда", thu="четверг", fri="пятница", sat="суббота"),
             "en": dict(mon="Monday", tue="Tuesday", wed="Wednesday", thu="Thursday", fri="Friday", sat="Saturday"),
             "kk": dict(mon="дүйсенбі", tue="сейсенбі", wed="сәрсенбі", thu="бейсенбі", fri="жұма", sat="сенбі")}
KINDS = {"ru": dict(lecture="лекция", practice="практика", lab="лаб."),
         "en": dict(lecture="lecture", practice="practice", lab="lab"),
         "kk": dict(lecture="дәріс", practice="практика", lab="зертхана")}

S: dict[str, dict[str, str]] = {
    "ru": {
        "brief_live": "{label}. Регистрация открыта.",
        "brief_preview": "{label}. Это предпросмотр. Расписание появится, когда откроется регистрация на семестр.",
        "brief_plan": "В плане курсов: {n}, всего {credits} кр (ориентир {limit}).",
        "brief_slots": "Осталось выбрать электив: {groups}.",
        "brief_retake": "{code} {title} не сдан ({grade}), его можно взять на пересдачу.",
        "brief_repair": "Одна секция из расписания заполнилась, есть предложение замены.",
        "brief_final": "Чеклист регистрации собран.",
        "brief_final_old": "План менялся после чеклиста, его стоит собрать заново.",
        "brief_blocked": "Чеклист пока не собрать: {issues}.",
        "q_next_step": "С чего начнём?",
        "q_choose_term": "Какой семестр показать?",
        "q_clarify_course": "Какой курс ты имеешь в виду?",
        "q_win_until": "{day}: до какого времени нужно закончить?", "q_win_day": "Для какого дня это?",
        "q_win_restate": "Пожалуйста, напиши каждое изменение отдельно. Укажи день для ограничения по времени и добавь «желательно», если оно гибкое.",
        "o_win_until": "{day}: до {time}", "o_win_from": "{day}: не раньше {time}","o_win_early": "{day}: как можно раньше", "o_win_late": "{day}: как можно позже",
        "q_choose_elective": "Какой электив выбрать для слота {group}?",
        "q_choose_alternative": "Какой вариант расписания взять?",
        "q_pick_section": "Какую секцию закрепить: {code}, {kind}?",
        "q_relax": "Чем можно уступить?",
        "q_confirm_remove": "{code} обязательный курс. Убрать его из плана?",
        "q_confirm_finalize": "Есть замечания: {issues}. Всё равно собрать чеклист?",
        "q_confirm_repair": "{sections}: мест нет. Заменить секцию?",
        "o_yes_remove": "Убрать", "o_no_remove": "Оставить",
        "o_yes_finalize": "Да, собрать чеклист", "o_no_finalize": "Вернуться",
        "o_repair_replace": "Заменить", "o_repair_keep": "Оставить как есть", "o_repair_others": "Показать другие",
        "a_choose_elective": "Выбрать электив: {group}",
        "a_decide_retake": "Добавить пересдачу {code}",
        "a_resolve_issue": "Разобрать: {issue}",
        "a_show_timetable": "Показать расписание",
        "a_show_alternatives": "Другие варианты расписания",
        "a_finalize": "Готово: собрать чеклист",
        "a_refresh_seats": "Обновить места",
        "x_day_window": "Время в {day} — только пожелание", "x_free_day": "{day} — только пожелание", "x_earliest_start": "Начало не раньше {time} — только пожелание",
        "x_latest_end": "Конец не позже {time} — только пожелание", "x_avoid_instructor": "Не исключать преподавателя {name}",
        "x_pin": "Открепить {sid}", "x_drop": "Убрать {code}", "x_drop_slot": "Заменить {code} в слоте {slot}",
        "m_classes": "пар: {n}", "m_seats": "мест: {n}", "m_fits": "встаёт без правок", "m_fits_moved": "встаёт, если сдвинуть другие секции", "m_no_fit": "не встаёт в расписание", "m_locked": "пререквизиты не сданы",
        "m_unknown": "пререквизиты не подтверждены", "m_current": "сейчас в слоте",
        "op_add": "Добавил {code}.", "op_restore": "Вернул {code} в план.", "op_remove": "Убрал {code} из плана.",
        "op_choose_elective": "Поставил {code} в слот {slot}.", "op_clear_elective": "Освободил слот {slot}.",
        "op_skip_slot": "Оставил слот {slot} пустым.", "op_unskip_slot": "Слот {slot} снова нужно заполнить.",
        "op_pin": "Закрепил секцию {sid}.", "op_unpin": "Открепил секцию {sid}.",
        "op_set_preferences": "Пожелания обновлены: {what}.", "op_set_preferences_plain": "Пожелания обновлены.",
        "op_dismiss_repair": "Оставил расписание как есть.", "op_select_alternative": "Выбрал вариант {id}.",
        "op_apply_repair": "Заменил секции в расписании.",
        "op_unchanged": "Без изменений: {ref}.",
        "r_already_in_plan": "{ref} уже в плане.", "r_not_in_curriculum": "{ref} нет в твоём учебном плане.",
        "r_already_passed": "{ref} уже сдан.", "r_in_progress": "{ref} ты проходишь сейчас.",
        "r_not_eligible": "{ref} взять нельзя: {why}.", "r_not_in_plan": "{ref} нет в плане.",
        "r_registered": "На {ref} ты уже записан в портале.", "r_mandatory": "{ref} обязательный курс.",
        "r_not_excluded": "{ref} не убирали из плана.", "r_unknown_slot": "Слота {ref} в этом семестре нет.",
        "r_electives_unavailable": "Варианты слота {ref} не загрузились.",
        "r_not_an_option": "{code} не входит в варианты слота {slot}.", "r_unknown_section": "Секции {ref} нет.",
        "r_preview_term": "Закрепить или открепить секцию можно, когда откроется регистрация.",
        "r_invalid_time": "Не понял время {ref}.", "r_unknown_alternative": "Такого варианта расписания нет.",
        "r_stale_proposal": "Это предложение уже неактуально.", "r_unknown_proposal": "Это предложение уже неактуально.",
        "r_student_only": "Это может сделать только студент.", "r_not_registered": "{ref} не записан в портале.",
        "r_not_a_bundle": "Эта секция не сочетается с выбранной лекцией.",
        "r_option_unavailable": "Портал сейчас не предлагает {ref}.", "r_provisional": "Это при условии сдачи {codes}.",
        "why_codes": "сначала нужно сдать {codes}", "why_coreq": "её нужно брать вместе с {codes}",
        "why_rules": "правила доступа не пропускают",
        "needs_confirm": "{code} обязательный курс этого семестра. Подтверди кнопкой, убирать ли его.",
        "tail_credits": "В плане {credits} кр.", "tail_ok": "Конфликтов нет.",
        "tail_unplaced": "Не встали в расписание: {codes}.",
        "tail_over": "Это выше ориентира ({limit} кр), но ориентир ничего не блокирует.",
        "st_add": "добавлен {code}", "st_restore": "{code} возвращён в план", "st_remove": "{code} убран из плана",
        "st_choose_elective": "{code} в слоте {slot}", "st_clear_elective": "слот {slot} очищен",
        "st_skip_slot": "слот {slot} оставлен пустым", "st_unskip_slot": "слот {slot} снова ждёт курс",
        "st_pin": "закреплена секция {section}", "st_unpin": "секция {section} откреплена", "st_set_preferences": "пожелания",
        "st_dismiss_repair": "расписание оставлено как есть", "st_set_registered": "отмечена запись на {code}",
        "st_select_alternative": "вариант {id}", "st_apply_repair": "замена секций", "st_note": "{text}",
        "undo_done": "Откатил: {summary}.", "undo_none": "Откатывать нечего.",
        "seats_done": "Места обновил.", "seats_changed": "Места изменились: {changes}.",
        "seats_full": "В секции {sid} мест нет.", "seats_repair": "Есть замена без конфликтов, решай кнопкой.",
        "fin_done": "Чеклист собран, секций: {n}.", "fin_risky": "Самая рискованная: {sid}, мест {seats}. Регистрируй её первой.",
        "fin_portal": "В портал BYTAN сам ничего не отправляет.",
        "note_no_sections": "{code}: SDU не отдала секции — курс не встаёт в расписание.",
        "note_unplaced": "{code}: курс не встаёт в расписание ({why}).",
        "why_filtered": "из-за твоих пожеланий", "why_conflict": "пересекается с другими курсами",
        "why_search_limit": "подходящую комбинацию не нашёл", "why_not_built": "расписание ещё не собрано",
        "fin_blocked": "Чеклист пока не собрать: {issues}.", "fin_repair": "Секция {sid} заполнилась, предлагаю замену.",
        "alt_none": "Других вариантов расписания нет.", "alt_some": "Есть варианты расписания: {labels}. Они в карточке.",
        "ui_timetable": "Расписание в панели справа.",
        "term_switched": "Переключил на {label}.",
        "register_refused": "Я не регистрирую в портале SDU, это делаешь ты сам. Могу собрать чеклист секций для регистрации.",
        "help": "Я помогаю собрать план семестра: выбрать электив, учесть пожелания к расписанию, показать варианты и подготовить чеклист для регистрации.",
        "credits_answer": "В плане {credits} кр (ориентир {limit}).",
        "no_changes": "План не менялся.",
        "stopped": "Ответ остановлен: в нём были данные, которых я не смог подтвердить. Всё нужное есть в панели справа.",
        "limit": "Не смог закончить ответ за отведённое число шагов. Состояние плана в панели справа.",
        "failed": "Модель не смогла закончить ответ. Что уже сделано, видно в панели справа.",
        "course_open": "{code} доступен.", "course_retake_open": "{code} доступен на пересдачу.",
        "course_provisional": "{code} откроется, если сдать {codes}.",
        "course_missing_prereq": "{code} заблокирован: сначала нужно сдать {codes}.",
        "course_missing_coreq": "{code} нужно брать вместе с {codes}.",
        "course_prereq_unknown": "Не могу подтвердить пререквизиты {code}. Проверь их в портале.",
        "course_already_passed": "{code} уже сдан.", "course_in_progress": "{code} ты проходишь сейчас.",
        "course_other": "По {code} нужна проверка в портале.", "course_unknown": "Не нашёл курс {query}.",
        "found": "Нашёл: {list}.", "found_none": "По запросу {query} ничего не нашёл.",
        "record": "Программа {program}, {year}-й курс, закрыто семестров: {closed}, набрано {credits} кр.",
        "record_failed": "Не сдан: {codes}.", "record_card": "Сводка в карточке.",
        "sections_line": "Секции {code} в карточке.",
        "no_electives": "Для слота {slot} вариантов нет.", "electives_pick": "Варианты слота {slot} в карточке.",
        "issue_slot_unchosen": "слот {ref} без выбора", "issue_over_credit_limit": "кредитов больше ориентира",
        "issue_no_sections": "у {ref} нет секций", "issue_unplaced": "{ref} не встаёт в расписание",
        "issue_electives_unavailable": "варианты слота {ref} не загрузились", "issue_section_full": "секция {ref} заполнилась",
        "issue_section_gone": "секции {ref} больше нет", "issue_pinned_full": "закреплённая секция {ref} заполнилась",
        "issue_registered_section_unknown": "неизвестна секция {ref}, на которую ты записан",
        "issue_final_outdated": "чеклист устарел", "issue_not_eligible": "{ref} недоступен по правилам",
        "issue_timetable_conflict": "пересечение в расписании ({ref})", "issue_preview_term": "регистрация на семестр закрыта",
        "p_free_day": "{day} свободна", "p_free_day_hard": "{day} свободна (жёстко)", "p_free_day_soft": "{day} свободна (желательно)",
        "p_earliest": "начало не раньше {time} ({mode})", "p_latest": "конец не позже {time} ({mode})",
        "p_hard": "жёстко", "p_soft": "желательно", "p_gaps_on": "меньше окон", "p_gaps_off": "окна не важны",
        "p_avoid": "без преподавателя {names}", "p_prefer": "лучше преподаватель {names}", "p_interests": "интересы: {tags}",
        "p_cleared": "сброшено: {keys}",
        "p_day": "{day}: {what}", "p_bias_early": "лучше как можно раньше", "p_bias_late": "лучше как можно позже",
        "tt_moved": "Расписание изменилось: {what}.", "tt_in": "теперь {ids}", "tt_out": "ушло {ids}",
        "tt_same": "Расписание не изменилось: секции остались теми же. Если нужна другая секция, могу закрепить её.",
        "tt_registered_on_free_day": "На свободный день ({day}) всё ещё приходится зарегистрированная секция {sid}.",
        "m_option": "Вариант {id}",
        "m_live": "регистрация идёт", "m_preview": "предпросмотр", "m_credits": "{n} кр", "m_gaps": "окон: {n}", "m_days": "дней: {n}",
        "lbl_fewest_gaps": "меньше окон", "lbl_fewest_days": "меньше дней в университете", "lbl_free_day": "свободная {day}",
        "lbl_starts_latest": "позже начало", "lbl_most_seats": "больше свободных мест", "lbl_best_match": "лучше всего по пожеланиям",
        "lbl_alternative": "другой вариант", "m_current_section": "сейчас в расписании",
    },
    "en": {
        "brief_live": "{label}. Registration is open.",
        "brief_preview": "{label}. This is a preview. The timetable appears when registration opens for this semester.",
        "brief_plan": "Courses in the plan: {n}, {credits} cr in total (guide {limit}).",
        "brief_slots": "Still to choose: {groups}.",
        "brief_retake": "{code} {title} is not passed ({grade}), you can take it again.",
        "brief_repair": "A section in the timetable has filled up; there is a replacement to review.",
        "brief_final": "The registration checklist is ready.",
        "brief_final_old": "The plan changed after the checklist; it is worth building again.",
        "brief_blocked": "The checklist cannot be built yet: {issues}.",
        "q_next_step": "Where should we start?",
        "q_choose_term": "Which semester should I show?",
        "q_clarify_course": "Which course do you mean?",
        "q_win_until": "{day}: until what time should classes end?", "q_win_day": "Which day is this for?",
        "q_win_restate": "Please send each change separately. For a time limit, name the day and use “preferably” if the time is flexible.",
        "o_win_until": "{day}: by {time}", "o_win_from": "{day}: not before {time}","o_win_early": "{day}: as early as possible", "o_win_late": "{day}: as late as possible",
        "q_choose_elective": "Which elective for the slot {group}?",
        "q_choose_alternative": "Which timetable option do you want?",
        "q_pick_section": "Which section should I pin: {code}, {kind}?",
        "q_relax": "What can give?",
        "q_confirm_remove": "{code} is a mandatory course. Remove it from the plan?",
        "q_confirm_finalize": "There are warnings: {issues}. Build the checklist anyway?",
        "q_confirm_repair": "{sections}: no seats left. Replace the section?",
        "o_yes_remove": "Remove", "o_no_remove": "Keep it",
        "o_yes_finalize": "Yes, build the checklist", "o_no_finalize": "Go back",
        "o_repair_replace": "Replace", "o_repair_keep": "Keep as is", "o_repair_others": "Show others",
        "a_choose_elective": "Choose an elective: {group}",
        "a_decide_retake": "Add the retake {code}",
        "a_resolve_issue": "Sort out: {issue}",
        "a_show_timetable": "Show the timetable",
        "a_show_alternatives": "Other timetable options",
        "a_finalize": "Done: build the checklist",
        "a_refresh_seats": "Refresh seats",
        "x_day_window": "{day} hours as a wish only", "x_free_day": "{day} as a wish only", "x_earliest_start": "Start not before {time} as a wish only",
        "x_latest_end": "End not after {time} as a wish only", "x_avoid_instructor": "Allow instructor {name}",
        "x_pin": "Unpin {sid}", "x_drop": "Remove {code}", "x_drop_slot": "Replace {code} in slot {slot}",
        "m_classes": "classes: {n}", "m_seats": "seats: {n}", "m_fits": "fits as is", "m_fits_moved": "fits if other sections move", "m_no_fit": "does not fit the timetable", "m_locked": "prerequisites not passed",
        "m_unknown": "prerequisites unconfirmed", "m_current": "currently in the slot",
        "op_add": "Added {code}.", "op_restore": "Put {code} back in the plan.", "op_remove": "Removed {code} from the plan.",
        "op_choose_elective": "Put {code} in the slot {slot}.", "op_clear_elective": "Cleared the slot {slot}.",
        "op_skip_slot": "Left the slot {slot} empty.", "op_unskip_slot": "The slot {slot} needs a course again.",
        "op_pin": "Pinned the section {sid}.", "op_unpin": "Unpinned the section {sid}.",
        "op_set_preferences": "Preferences updated: {what}.", "op_set_preferences_plain": "Preferences updated.",
        "op_dismiss_repair": "Kept the timetable as it is.", "op_select_alternative": "Picked option {id}.",
        "op_apply_repair": "Replaced the sections in the timetable.",
        "op_unchanged": "No change: {ref}.",
        "r_already_in_plan": "{ref} is already in the plan.", "r_not_in_curriculum": "{ref} is not in your study plan.",
        "r_already_passed": "{ref} is already passed.", "r_in_progress": "You are taking {ref} right now.",
        "r_not_eligible": "{ref} cannot be taken: {why}.", "r_not_in_plan": "{ref} is not in the plan.",
        "r_registered": "You are already registered for {ref} in the portal.", "r_mandatory": "{ref} is a mandatory course.",
        "r_not_excluded": "{ref} was not removed from the plan.", "r_unknown_slot": "There is no slot {ref} this semester.",
        "r_electives_unavailable": "The options of the slot {ref} did not load.",
        "r_not_an_option": "{code} is not an option of the slot {slot}.", "r_unknown_section": "There is no section {ref}.",
        "r_preview_term": "You can change section pins when registration opens.",
        "r_invalid_time": "I could not read the time {ref}.", "r_unknown_alternative": "There is no such timetable option.",
        "r_stale_proposal": "That proposal is out of date.", "r_unknown_proposal": "That proposal is out of date.",
        "r_student_only": "Only the student can do that.", "r_not_registered": "{ref} is not registered in the portal.",
        "r_not_a_bundle": "That section does not go with the chosen lecture.",
        "r_option_unavailable": "The portal does not offer {ref} right now.", "r_provisional": "That holds only if you pass {codes}.",
        "why_codes": "you need to pass {codes} first", "why_coreq": "it has to be taken together with {codes}",
        "why_rules": "the access rules do not allow it",
        "needs_confirm": "{code} is a mandatory course of this semester. Confirm with the button whether to remove it.",
        "tail_credits": "The plan has {credits} cr.", "tail_ok": "No conflicts.",
        "tail_unplaced": "Did not fit the timetable: {codes}.",
        "tail_over": "That is above the guide ({limit} cr), but the guide blocks nothing.",
        "st_add": "added {code}", "st_restore": "put {code} back", "st_remove": "removed {code}",
        "st_choose_elective": "{code} in the slot {slot}", "st_clear_elective": "cleared the slot {slot}",
        "st_skip_slot": "left the slot {slot} empty", "st_unskip_slot": "the slot {slot} needs a course again",
        "st_pin": "pinned {section}", "st_unpin": "unpinned {section}", "st_set_preferences": "preferences",
        "st_dismiss_repair": "kept the timetable as it is", "st_set_registered": "registered in {code}",
        "st_select_alternative": "option {id}", "st_apply_repair": "replaced sections", "st_note": "{text}",
        "undo_done": "Undid: {summary}.", "undo_none": "There is nothing to undo.",
        "seats_done": "Seats refreshed.", "seats_changed": "Seats changed: {changes}.",
        "seats_full": "The section {sid} has no seats left.", "seats_repair": "There is a replacement without conflicts; decide with the button.",
        "fin_done": "The checklist is ready, sections: {n}.", "fin_risky": "Riskiest: {sid}, {seats} seats left. Register it first.",
        "fin_portal": "BYTAN never sends anything to the portal itself.",
        "note_no_sections": "{code}: SDU gave no sections, so the course does not fit the timetable.",
        "note_unplaced": "{code}: the course does not fit the timetable ({why}).",
        "why_filtered": "because of your wishes", "why_conflict": "it overlaps other courses",
        "why_search_limit": "no valid combination was found", "why_not_built": "the timetable is not built yet",
        "fin_blocked": "The checklist cannot be built yet: {issues}.", "fin_repair": "The section {sid} has filled up; I suggest a replacement.",
        "alt_none": "There are no other timetable options.", "alt_some": "Timetable options: {labels}. They are in the card.",
        "ui_timetable": "The timetable is in the pane on the right.",
        "term_switched": "Switched to {label}.",
        "register_refused": "I do not register you in the SDU portal; you do that yourself. I can build the checklist of sections to register.",
        "help": "I help plan the semester: choose an elective, apply timetable wishes, show options and prepare the registration checklist.",
        "credits_answer": "The plan has {credits} cr (guide {limit}).",
        "no_changes": "The plan did not change.",
        "stopped": "The answer was stopped: it contained data I could not confirm. Everything needed is in the pane on the right.",
        "limit": "I could not finish the answer within the allowed steps. The plan is in the pane on the right.",
        "failed": "The model could not finish the answer. What was already done is in the pane on the right.",
        "course_open": "{code} is available.", "course_retake_open": "{code} is available as a retake.",
        "course_provisional": "{code} opens if you pass {codes}.",
        "course_missing_prereq": "{code} is locked: you need to pass {codes} first.",
        "course_missing_coreq": "{code} has to be taken together with {codes}.",
        "course_prereq_unknown": "I cannot confirm the prerequisites of {code}. Check them in the portal.",
        "course_already_passed": "{code} is already passed.", "course_in_progress": "You are taking {code} now.",
        "course_other": "{code} needs a check in the portal.", "course_unknown": "I did not find the course {query}.",
        "found": "Found: {list}.", "found_none": "Nothing found for {query}.",
        "record": "Program {program}, year {year}, semesters closed: {closed}, {credits} cr earned.",
        "record_failed": "Not passed: {codes}.", "record_card": "The summary is in the card.",
        "sections_line": "The sections of {code} are in the card.",
        "no_electives": "The slot {slot} has no options.", "electives_pick": "The options of the slot {slot} are in the card.",
        "issue_slot_unchosen": "the slot {ref} has no course", "issue_over_credit_limit": "credits above the guide",
        "issue_no_sections": "{ref} has no sections", "issue_unplaced": "{ref} does not fit the timetable",
        "issue_electives_unavailable": "the options of the slot {ref} did not load", "issue_section_full": "the section {ref} is full",
        "issue_section_gone": "the section {ref} is gone", "issue_pinned_full": "the pinned section {ref} is full",
        "issue_registered_section_unknown": "the section you are registered in for {ref} is unknown",
        "issue_final_outdated": "the checklist is outdated", "issue_not_eligible": "{ref} is not allowed by the rules",
        "issue_timetable_conflict": "a clash in the timetable ({ref})", "issue_preview_term": "registration is closed for this semester",
        "p_free_day": "{day} free", "p_free_day_hard": "{day} free (hard)", "p_free_day_soft": "{day} free (preferred)",
        "p_earliest": "start not before {time} ({mode})", "p_latest": "end not after {time} ({mode})",
        "p_hard": "hard", "p_soft": "preferred", "p_gaps_on": "fewer gaps", "p_gaps_off": "gaps do not matter",
        "p_avoid": "not with {names}", "p_prefer": "prefer {names}", "p_interests": "interests: {tags}",
        "p_cleared": "cleared: {keys}",
        "p_day": "{day}: {what}", "p_bias_early": "as early as possible", "p_bias_late": "as late as possible",
        "tt_moved": "The timetable changed: {what}.", "tt_in": "now {ids}", "tt_out": "gone {ids}",
        "tt_same": "The timetable did not change: the sections stayed the same. If you want another section, I can pin it.",
        "tt_registered_on_free_day": "The registered section {sid} is still on the requested free day ({day}).",
        "m_option": "Option {id}",
        "m_live": "registration open", "m_preview": "preview", "m_credits": "{n} cr", "m_gaps": "gaps: {n}", "m_days": "days: {n}",
        "lbl_fewest_gaps": "fewest gaps", "lbl_fewest_days": "fewest days on campus", "lbl_free_day": "{day} free",
        "lbl_starts_latest": "latest start", "lbl_most_seats": "most free seats", "lbl_best_match": "best match for your wishes",
        "lbl_alternative": "another option", "m_current_section": "in the timetable now",
    },
    "kk": {
        "brief_live": "{label}. Тіркеу ашық.",
        "brief_preview": "{label}. Бұл алдын ала көрініс. Семестрге тіркелу ашылғанда сабақ кестесі көрсетіледі.",
        "brief_plan": "Жоспардағы курстар: {n}, барлығы {credits} кр (бағдар {limit}).",
        "brief_slots": "Таңдау керек: {groups}.",
        "brief_retake": "{code} {title} тапсырылмаған ({grade}), оны қайта тапсыруға болады.",
        "brief_repair": "Кестедегі бір секция толып қалды, ауыстыру ұсынысы бар.",
        "brief_final": "Тіркеу чеклисті дайын.",
        "brief_final_old": "Чеклисттен кейін жоспар өзгерді, оны қайта жинаған жөн.",
        "brief_blocked": "Чеклистті әзірге жинау мүмкін емес: {issues}.",
        "q_next_step": "Неден бастаймыз?",
        "q_choose_term": "Қай семестрді көрсетейін?",
        "q_clarify_course": "Қай курсты айтасың?",
        "q_win_until": "{day}: сабақ қай уақытқа дейін бітуі керек?", "q_win_day": "Бұл қай күнге қатысты?",
        "q_win_restate": "Әр өзгерісті бөлек жазшы. Уақыт шектеуінің күнін көрсет. Уақыт икемді болса, «мүмкін болса» деп жаз.",
        "o_win_until": "{day}: {time}-ге дейін", "o_win_from": "{day}: {time} ерте емес","o_win_early": "{day}: мүмкін болғанша ерте", "o_win_late": "{day}: мүмкін болғанша кеш",
        "q_choose_elective": "{group} слоты үшін қай элективті таңдаймыз?",
        "q_choose_alternative": "Кестенің қай нұсқасын аламыз?",
        "q_pick_section": "Қай секцияны бекітейін: {code}, {kind}?",
        "q_relax": "Неден бас тартуға болады?",
        "q_confirm_remove": "{code} міндетті курс. Жоспардан алып тастаймыз ба?",
        "q_confirm_finalize": "Ескертулер бар: {issues}. Бәрібір чеклистті жинаймыз ба?",
        "q_confirm_repair": "{sections}: бос орын жоқ. Секцияны ауыстырамыз ба?",
        "o_yes_remove": "Алып тастау", "o_no_remove": "Қалдыру",
        "o_yes_finalize": "Иә, чеклистті жинау", "o_no_finalize": "Оралу",
        "o_repair_replace": "Ауыстыру", "o_repair_keep": "Сол күйінде қалдыру", "o_repair_others": "Басқаларын көрсету",
        "a_choose_elective": "Элективті таңдау: {group}",
        "a_decide_retake": "{code} қайта тапсыруын қосу",
        "a_resolve_issue": "Шешу: {issue}",
        "a_show_timetable": "Кестені көрсету",
        "a_show_alternatives": "Кестенің басқа нұсқалары",
        "a_finalize": "Дайын: чеклистті жинау",
        "a_refresh_seats": "Орындарды жаңарту",
        "x_day_window": "{day} уақыты — тек қалау", "x_free_day": "{day} — тек қалау", "x_earliest_start": "{time}-ден ерте емес бастау — тек қалау",
        "x_latest_end": "{time}-ден кеш емес аяқтау — тек қалау", "x_avoid_instructor": "{name} оқытушысын қалдыру",
        "x_pin": "{sid} бекітуін алу", "x_drop": "{code} алып тастау", "x_drop_slot": "{slot} слотында {code} ауыстыру",
        "m_classes": "сабақ: {n}", "m_seats": "орын: {n}", "m_fits": "өзгеріссіз кестеге сияды", "m_fits_moved": "басқа секцияларды жылжытса сияды", "m_no_fit": "кестеге сыймайды", "m_locked": "пререквизиттер тапсырылмаған",
        "m_unknown": "пререквизиттер расталмаған", "m_current": "қазір слотта",
        "op_add": "{code} қостым.", "op_restore": "{code} жоспарға қайтарылды.", "op_remove": "{code} жоспардан алынды.",
        "op_choose_elective": "{code} {slot} слотына қойылды.", "op_clear_elective": "{slot} слоты босатылды.",
        "op_skip_slot": "{slot} слоты бос қалдырылды.", "op_unskip_slot": "{slot} слотын қайта толтыру керек.",
        "op_pin": "{sid} секциясы бекітілді.", "op_unpin": "{sid} секциясының бекітуі алынды.",
        "op_set_preferences": "Қалаулар жаңартылды: {what}.", "op_set_preferences_plain": "Қалаулар жаңартылды.",
        "op_dismiss_repair": "Кесте сол күйінде қалды.", "op_select_alternative": "{id} нұсқасы таңдалды.",
        "op_apply_repair": "Кестедегі секциялар ауыстырылды.",
        "op_unchanged": "Өзгеріс жоқ: {ref}.",
        "r_already_in_plan": "{ref} жоспарда бар.", "r_not_in_curriculum": "{ref} оқу жоспарыңда жоқ.",
        "r_already_passed": "{ref} тапсырылған.", "r_in_progress": "{ref} курсын қазір оқып жатырсың.",
        "r_not_eligible": "{ref} алуға болмайды: {why}.", "r_not_in_plan": "{ref} жоспарда жоқ.",
        "r_registered": "{ref} курсына порталда тіркелгенсің.", "r_mandatory": "{ref} міндетті курс.",
        "r_not_excluded": "{ref} жоспардан алынбаған.", "r_unknown_slot": "Бұл семестрде {ref} слоты жоқ.",
        "r_electives_unavailable": "{ref} слотының нұсқалары жүктелмеді.",
        "r_not_an_option": "{code} {slot} слотының нұсқасы емес.", "r_unknown_section": "{ref} секциясы жоқ.",
        "r_preview_term": "Тіркелу ашылғанда секцияны бекітуге немесе бекітуді алып тастауға болады.",
        "r_invalid_time": "{ref} уақытын түсінбедім.", "r_unknown_alternative": "Кестенің мұндай нұсқасы жоқ.",
        "r_stale_proposal": "Бұл ұсыныс ескірген.", "r_unknown_proposal": "Бұл ұсыныс ескірген.",
        "r_student_only": "Мұны тек студент жасай алады.", "r_not_registered": "{ref} порталда тіркелмеген.",
        "r_not_a_bundle": "Бұл секция таңдалған дәрістен кейін келмейді.",
        "r_option_unavailable": "Портал қазір {ref} ұсынбайды.", "r_provisional": "Бұл {codes} тапсырсаң ғана күшінде.",
        "why_codes": "алдымен {codes} тапсыру керек", "why_coreq": "оны {codes} курсымен бірге алу керек",
        "why_rules": "қолжетімділік ережелері рұқсат етпейді",
        "needs_confirm": "{code} осы семестрдің міндетті курсы. Алып тастау керек пе, батырмамен растаңыз.",
        "tail_credits": "Жоспарда {credits} кр.", "tail_ok": "Қайшылық жоқ.",
        "tail_unplaced": "Кестеге сыймағандар: {codes}.",
        "tail_over": "Бұл бағдардан ({limit} кр) асады, бірақ бағдар ештеңені бөгемейді.",
        "st_add": "{code} қосылды", "st_restore": "{code} жоспарға қайтарылды", "st_remove": "{code} жоспардан алынды",
        "st_choose_elective": "{slot} слотындағы {code}", "st_clear_elective": "{slot} слоты тазаланды",
        "st_skip_slot": "{slot} слоты бос қалдырылды", "st_unskip_slot": "{slot} слотына қайтадан курс керек",
        "st_pin": "{section} секциясы бекітілді", "st_unpin": "{section} секциясы босатылды", "st_set_preferences": "қалаулар",
        "st_dismiss_repair": "кесте өзгеріссіз қалды", "st_set_registered": "{code} бойынша тіркеу белгіленді",
        "st_select_alternative": "{id} нұсқасы", "st_apply_repair": "секцияларды ауыстыру", "st_note": "{text}",
        "undo_done": "Қайтарылды: {summary}.", "undo_none": "Қайтаратын ештеңе жоқ.",
        "seats_done": "Орындар жаңартылды.", "seats_changed": "Орындар өзгерді: {changes}.",
        "seats_full": "{sid} секциясында бос орын жоқ.", "seats_repair": "Қайшылықсыз ауыстыру бар, батырмамен шешіңіз.",
        "fin_done": "Чеклист дайын, секциялар: {n}.", "fin_risky": "Ең қауіптісі: {sid}, {seats} орын. Оған бірінші тіркеліңіз.",
        "fin_portal": "BYTAN порталға өзі ештеңе жібермейді.",
        "note_no_sections": "{code}: SDU секцияларды бермеді — курс кестеге сыймайды.",
        "note_unplaced": "{code}: курс кестеге сыймайды ({why}).",
        "why_filtered": "қалауларыңа байланысты", "why_conflict": "басқа курстармен қабаттасады",
        "why_search_limit": "жарамды комбинация табылмады", "why_not_built": "кесте әлі құрылмаған",
        "fin_blocked": "Чеклистті әзірге жинау мүмкін емес: {issues}.", "fin_repair": "{sid} секциясы толды, ауыстыруды ұсынамын.",
        "alt_none": "Кестенің басқа нұсқалары жоқ.", "alt_some": "Кесте нұсқалары: {labels}. Олар карточкада.",
        "ui_timetable": "Кесте оң жақтағы панельде.",
        "term_switched": "{label} көрсетілді.",
        "register_refused": "Мен SDU порталына тіркемеймін, оны өзің жасайсың. Тіркелуге арналған секциялар чеклистін жинай аламын.",
        "help": "Мен семестр жоспарын құруға көмектесемін: электив таңдау, кесте қалауларын ескеру, нұсқаларды көрсету және тіркеу чеклистін дайындау.",
        "credits_answer": "Жоспарда {credits} кр (бағдар {limit}).",
        "no_changes": "Жоспар өзгерген жоқ.",
        "stopped": "Жауап тоқтатылды: онда растай алмаған деректер болды. Қажеттінің бәрі оң жақтағы панельде.",
        "limit": "Жауапты берілген қадамдарда аяқтай алмадым. Жоспар оң жақтағы панельде.",
        "failed": "Модель жауапты аяқтай алмады. Не істелгені оң жақтағы панельде.",
        "course_open": "{code} қолжетімді.", "course_retake_open": "{code} қайта тапсыруға қолжетімді.",
        "course_provisional": "{codes} тапсырсаң, {code} ашылады.",
        "course_missing_prereq": "{code} жабық: алдымен {codes} тапсыру керек.",
        "course_missing_coreq": "{code} курсын {codes} курсымен бірге алу керек.",
        "course_prereq_unknown": "{code} пререквизиттерін растай алмаймын. Порталда тексеріңіз.",
        "course_already_passed": "{code} тапсырылған.", "course_in_progress": "{code} курсын қазір оқып жатырсың.",
        "course_other": "{code} порталда тексеруді қажет етеді.", "course_unknown": "{query} курсы табылмады.",
        "found": "Табылды: {list}.", "found_none": "{query} бойынша ештеңе табылмады.",
        "record": "Бағдарлама {program}, {year}-курс, жабылған семестр: {closed}, жиналған {credits} кр.",
        "record_failed": "Тапсырылмаған: {codes}.", "record_card": "Қорытынды карточкада.",
        "sections_line": "{code} секциялары карточкада.",
        "no_electives": "{slot} слотында нұсқа жоқ.", "electives_pick": "{slot} слотының нұсқалары карточкада.",
        "issue_slot_unchosen": "{ref} слотында курс таңдалмаған", "issue_over_credit_limit": "кредит бағдардан көп",
        "issue_no_sections": "{ref} курсында секция жоқ", "issue_unplaced": "{ref} кестеге сыймайды",
        "issue_electives_unavailable": "{ref} слотының нұсқалары жүктелмеді", "issue_section_full": "{ref} секциясы толды",
        "issue_section_gone": "{ref} секциясы енді жоқ", "issue_pinned_full": "бекітілген {ref} секциясы толды",
        "issue_registered_section_unknown": "{ref} бойынша тіркелген секция белгісіз",
        "issue_final_outdated": "чеклист ескірді", "issue_not_eligible": "{ref} ережелер бойынша қолжетімсіз",
        "issue_timetable_conflict": "кестеде қайшылық ({ref})", "issue_preview_term": "бұл семестрге тіркелу жабық",
        "p_free_day": "{day} бос", "p_free_day_hard": "{day} бос (қатаң)", "p_free_day_soft": "{day} бос (қалау)",
        "p_earliest": "{time}-ден ерте емес бастау ({mode})", "p_latest": "{time}-ден кеш емес аяқтау ({mode})",
        "p_hard": "қатаң", "p_soft": "қалау", "p_gaps_on": "терезе аз", "p_gaps_off": "терезе маңызды емес",
        "p_avoid": "{names} оқытушысыз", "p_prefer": "{names} оқытушысы артық", "p_interests": "қызығушылық: {tags}",
        "p_cleared": "тазаланды: {keys}",
        "p_day": "{day}: {what}", "p_bias_early": "мүмкін болғанша ерте", "p_bias_late": "мүмкін болғанша кеш",
        "tt_moved": "Кесте өзгерді: {what}.", "tt_in": "енді {ids}", "tt_out": "кетті {ids}",
        "tt_same": "Кесте өзгерген жоқ: секциялар сол күйінде қалды. Басқа секция керек болса, оны бекітіп беремін.",
        "tt_registered_on_free_day": "Бос күн ретінде таңдалған {day} күні тіркелген {sid} секциясы әлі бар.",
        "m_option": "{id} нұсқасы",
        "m_live": "тіркеу ашық", "m_preview": "алдын ала көрініс", "m_credits": "{n} кр", "m_gaps": "терезе: {n}", "m_days": "күн: {n}",
        "lbl_fewest_gaps": "терезе аз", "lbl_fewest_days": "университетте күн аз", "lbl_free_day": "{day} бос",
        "lbl_starts_latest": "кеш бастау", "lbl_most_seats": "бос орын көп", "lbl_best_match": "қалауларға ең сай",
        "lbl_alternative": "басқа нұсқа", "m_current_section": "қазір кестеде",
    },
}

assert S["ru"].keys() == S["en"].keys() == S["kk"].keys(), "every string needs ru, en and kk"


def t(lang: str, key: str, **kw: Any) -> str:
    return S.get(lang, S["en"])[key].format(**kw)


def term_label(lang: str, term: Term) -> str:
    season = SEASON[lang][term.season]
    return {"ru": f"{season} {term.year} · {term.semester}-й семестр",
            "en": f"{season} {term.year} · Semester {term.semester}",
            "kk": f"{term.year} {season} · {term.semester}-семестр"}[lang]


def join(items: list[str]) -> str:
    return ", ".join(items)


def day_name(lang: str, day: str) -> str:
    return DAYS_FULL[lang][day]


def window_phrase(lang: str, w: Any) -> str:
    """One day's window ('понедельник: конец не позже 14:00 (желательно), лучше как можно раньше'): only the scope
    it was stored with, so a wish about one day never reads as a plan-wide one."""
    mode = t(lang, "p_hard" if w.hard else "p_soft")
    parts = [t(lang, key, time=normalize_time(raw) or raw, mode=mode)
             for key, raw in (("p_earliest", w.earliest_start), ("p_latest", w.latest_end)) if raw]
    if w.bias:
        parts.append(t(lang, f"p_bias_{w.bias}"))
    return t(lang, "p_day", day=day_name(lang, w.day), what=join(parts))


def timetable_moved(lang: str, added: list[str], removed: list[str]) -> str:
    """What a change of wishes did to the timetable, from the plan diff; or plainly that it did nothing."""
    if not added and not removed:
        return t(lang, "tt_same")
    what = join([*([t(lang, "tt_in", ids=join(added))] if added else []), *([t(lang, "tt_out", ids=join(removed))] if removed else [])])
    return t(lang, "tt_moved", what=what)


def pref_phrases(lang: str, prefs: PlanPreferences) -> list[str]:
    """The wishes as short phrases, in the student's language."""
    out = []
    for f in prefs.free_days:
        out.append(t(lang, "p_free_day_hard" if f.hard else "p_free_day_soft", day=day_name(lang, f.day)))
    for key, pref in (("p_earliest", prefs.earliest_start), ("p_latest", prefs.latest_end)):
        if pref:
            out.append(t(lang, key, time=pref.time, mode=t(lang, "p_hard" if pref.hard else "p_soft")))
    out.extend(window_phrase(lang, w) for w in prefs.day_windows)
    out.append(t(lang, "p_gaps_on" if prefs.minimize_gaps else "p_gaps_off"))
    if prefs.avoid_instructors:
        out.append(t(lang, "p_avoid", names=join(prefs.avoid_instructors)))
    if prefs.prefer_instructors:
        out.append(t(lang, "p_prefer", names=join(prefs.prefer_instructors)))
    return out


def issue_text(lang: str, issue: PlanIssue) -> str:
    key = f"issue_{issue.code}"
    return t(lang, key, ref=issue.ref or "") if key in S[lang] else issue.code


def why_not_eligible(lang: str, params: dict[str, str]) -> str:
    """Why a course was refused: the prerequisites not passed, and the corequisites missing from the plan."""
    parts = [t(lang, key, codes=params[name].replace(",", ", "))
             for key, name in (("why_codes", "missing"), ("why_coreq", "missing_co")) if params.get(name)]
    return "; ".join(parts) or t(lang, "why_rules")


def render_op(lang: str, op: Any, result: OpResult, groups: dict[str, str] | None = None) -> str:
    """One sentence for one plan operation: what was done, or why it was not. `op` is the operation sent."""
    name, ref = result.op, result.ref
    code = getattr(op, "code", ref) if op is not None else ref
    slot = getattr(op, "slot", ref) if op is not None else ref
    slot = (groups or {}).get(slot, slot)
    if result.status == "applied":
        if name == "set_preferences":
            what = join(_op_prefs(lang, op)) if op is not None else ""
            return t(lang, "op_set_preferences", what=what) if what else t(lang, "op_set_preferences_plain")
        done = t(lang, f"op_{name}", code=code, slot=slot, sid=ref, id=ref)
        if result.reason == "provisional":
            codes = join(result.params.get("prerequisites", "").split(","))
            return f"{done} {t(lang, 'r_provisional', ref=code, codes=codes)}"
        return done
    if result.status == "unchanged":
        return t(lang, "op_unchanged", ref=ref)
    if result.status == "needs_confirmation":
        return t(lang, "needs_confirm", code=code)
    why = why_not_eligible(lang, result.params) if result.reason == "not_eligible" else ""
    # A rejected elective choice names the course, except when the slot itself is the problem.
    shown = code if name == "choose_elective" and result.reason not in ("unknown_slot", "electives_unavailable") else ref
    if result.reason == "invalid_time":  # the ref names the wish ("earliest_start"); the student wrote the time
        shown = getattr(getattr(op, ref, None), "time", ref)
    return t(lang, f"r_{result.reason}", ref=shown, code=code, slot=slot, why=why)


def _op_prefs(lang: str, op: Any) -> list[str]:
    parts = []
    for f in op.free_days or []:
        parts.append(t(lang, "p_free_day_hard" if f.hard else "p_free_day_soft", day=day_name(lang, f.day)))
    for key, pref in (("p_earliest", op.earliest_start), ("p_latest", op.latest_end)):
        if pref:
            parts.append(t(lang, key, time=pref.time, mode=t(lang, "p_hard" if pref.hard else "p_soft")))
    parts.extend(window_phrase(lang, w) for w in op.day_windows or [])
    if op.minimize_gaps is not None:
        parts.append(t(lang, "p_gaps_on" if op.minimize_gaps else "p_gaps_off"))
    if op.avoid_instructors:
        parts.append(t(lang, "p_avoid", names=join(op.avoid_instructors)))
    if op.prefer_instructors:
        parts.append(t(lang, "p_prefer", names=join(op.prefer_instructors)))
    if op.interests:
        parts.append(t(lang, "p_interests", tags=join(list(op.interests))))
    if op.clear:
        parts.append(t(lang, "p_cleared", keys=join(list(op.clear))))
    return parts


def step_phrase(lang: str, item: StepItem) -> str:
    """One change of a history step, in the student's language."""
    return t(lang, f"st_{item.code}", **{k: item.params.get(k, "") for k in ("code", "slot", "section", "id", "text")})


def render_tail(lang: str, view: PlanView) -> str:
    """The sentence after a change: credits, and whether the timetable holds."""
    parts = [t(lang, "tail_credits", credits=view.credits)]
    if view.timetable is not None or view.unplaced:
        if view.unplaced:
            parts.append(t(lang, "tail_unplaced", codes=join([u.code for u in view.unplaced])))
        elif not any(i.code == "timetable_conflict" for i in view.issues):
            parts.append(t(lang, "tail_ok"))
    if view.credits > view.credit_limit:
        parts.append(t(lang, "tail_over", limit=view.credit_limit))
    return " ".join(parts)


def unplaced_note(lang: str, view: PlanView, answer: str, said: set[str]) -> tuple[str, list[str]]:
    """A sentence per problem course (no sections, not placed) the answer does not name and an earlier one did
    not already note: the student must always be told which course is missing from the timetable."""
    why = {u.code: u.reason for u in view.unplaced}
    sentences, codes = [], []
    for issue in view.issues:
        code = issue.ref or ""
        if issue.code not in ("no_sections", "unplaced") or not code or code in said or code in codes \
                or re.search(rf"(?<![A-Za-z0-9]){re.escape(code)}(?![A-Za-z0-9])", answer, re.I):
            continue
        codes.append(code)
        sentences.append(t(lang, "note_no_sections", code=code) if issue.code == "no_sections"
                         else t(lang, "note_unplaced", code=code, why=t(lang, f"why_{why.get(code, 'not_built')}")))
    return " ".join(sentences), codes

"""Honest answer to "what should I take": ranking lives on the Courses page, not in the chat."""

REDIRECT = {
    "en": (
        "I don't rank or recommend courses in chat. Ranked recommendations with reasons are on "
        "the Courses page, in the “Recommended for you” block. In chat I can check a "
        "course's prerequisites, show sections and seats, or build a timetable from courses "
        "you choose."
    ),
    "ru": (
        "В чате я не ранжирую и не рекомендую курсы. Рекомендации с рейтингом и причинами "
        "показаны на странице «Курсы», в блоке рекомендаций. В чате я могу проверить "
        "пререквизиты курса, показать секции и места или собрать расписание из выбранных вами "
        "курсов."
    ),
    "kk": (
        "Чатта мен курстарды рейтингке қоймаймын және ұсынбаймын. Себептері көрсетілген "
        "рейтингтік ұсыныстар «Пәндер» бетінде, ұсыныстар блогында. Чатта таңдаған "
        "курстарыңыздың пререквизиттерін тексеріп, секциялар мен орындарды көрсетіп, кесте "
        "құра аламын."
    ),
}


def recommendation_redirect(language: str) -> str:
    return REDIRECT.get(language, REDIRECT["en"])

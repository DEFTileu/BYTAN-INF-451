"""Select conversational meaning without forwarding identity or transcript prose."""

import re

_WORDS = set(
    """
    a an the i me my we us you your this that these those it is are be do does to for of from
    on in at and or but with without not no yes please can could want need would like prefer
    required mandatory optional must only all any nothing keep leave change replace swap cancel
    stop instead actually again show use choose select selected add remove clear reset build make
    schedule timetable plan draft course courses section sections group groups lecture practice
    lab laboratory tutorial seats capacity available availability eligibility eligible prerequisites
    prerequisite check explain why what which when how compare recommend recommendation
    recommendations
    second first third fourth fifth last latest previous option options variant variants same other
    before after earlier later start finish end morning afternoon evening free day days off friday
    monday tuesday wednesday thursday saturday hard soft preference preferences time hours after_10
    before_18 friday_free any required preferred none current empty complete result conflict
    conflicts этого
    score scores count limit mandatory elective interest interests computer science data
    machine learning programming artificial intelligence database databases mathematics
    network networks algorithms
    мой моя мои мне я мы ты вы пожалуйста да нет это этот эта эти тот та те и или но с со без
    для на по в во из к ко от до после перед раньше позже нужно надо хочу можно можешь хочу
    расписание расписания расписанию расп план черновик курс курсы курса курсов предмет предметы
    построй составь собери обязательным обязательной обязательность этого жёсткие жесткие
    секция секции группа группы групп лекция лекции практика практику практики лаборатория
    лабораторная лабораторные занятия занятие мест места доступность доступен доступна доступные
    доступно доступные пререквизит пререквизиты пререквизитов проверка проверь проверить почему
    покажи показать какие какой какую как когда объясни объяснить сравни сравнить рекомендации
    рекомендуй порекомендуй рекомендовать выбери выбрать выбранные добавь добавить убери убрать
    оставь оставить сохрани сохранить замени заменить поменяй изменить поменять только все всё
    другие другой второй вторую первого первый первую третью третий последний последнюю предыдущий
    предыдущую текущий текущую вариант варианты варианта вариантов снова ещё еще сначала
    свободная свободную свободный свободной свободные свободно пятница пятницу пятницы пятницей
    понедельник понедельника вторник вторника среда среду среды четверг четверга суббота субботу
    обязательно обязательное обязательный желательно пожелание пожелания предпочтение предпочтения
    жёстко жестко мягко утром утро вечер вечером день дня дней время времени начало закончить
    окончания начать раньше поздно окна конфликт конфликты балл баллы рейтинг результат результаты
    отмена отменить отмени стоп передумал передумала вместо любой любое никаких ограничений
    безусловно обязательно желательно не хочу условие условия условием нужно нужна должен должна
    жұмыс кесте құрастыр құр курс курстар пән пәндер көрсет тексер таңдау таңда ауыстыр бос жұма
    дүйсенбі сейсенбі сәрсенбі бейсенбі сенбі міндетті қалау қалаулы керек емес иә жоқ тоқтат
    кестені жоспар екінші бірінші үшінші сабақ сабақтар таңертең кешке кейін дейін
    hello hi hey thanks thank who what you are can do help привет здравствуй здравствуйте
    салам спасибо пока кто ты вы что умеешь можешь помочь помоги сәлем сәлеметсіз рақмет кім
    кімсің сен не істей аласың көмектес
    """.split()  # noqa: SIM905
)

_PRIVATE_TAIL = re.compile(
    r"\b(?:transcript|academic record|my grades|i passed|i completed|my name|my email|"
    r"student id|password|api key|authorization|cookie|token|"
    r"меня зовут|моё имя|мое имя|мой email|мой пароль|мой id|студенческий номер|"
    r"транскрипт|оценки|я сдал|я прошёл|я прошел|менің атым|құпиясөз)\b",
    re.I,
)


def safe_agent_text(message: str, course_codes: list[str]) -> str:
    text = _PRIVATE_TAIL.split(message, maxsplit=1)[0]
    text = re.sub(r"\b\S+@\S+\b|https?://\S+", " ", text, flags=re.I)
    allowed_codes = {re.sub(r"\s+", "", code).upper() for code in course_codes}
    for code in sorted(allowed_codes, key=len, reverse=True):
        pattern = r"(?<!\w)" + r"[\s-]*".join(re.escape(c) for c in code) + r"(?!\w)"
        text = re.sub(pattern, code, text, flags=re.I)
    output = []
    for token in re.findall(r"[\w]+(?::\d{2})?", text, re.UNICODE):
        if token.upper() in allowed_codes:
            output.append(token.upper())
        elif token.casefold() in _WORDS:
            output.append(token.casefold())
        elif re.fullmatch(r"(?:[01]?\d|2[0-3])(?::[0-5]\d)?", token):
            output.append(token)
    return " ".join(output)[:2000]

export const editBeat = 60 / 128;
export const onBeat = time => Math.round(Math.round(time / editBeat) * editBeat * 30) / 30;

const productCuts = {
  student:{file:'13-juz40-student-energy',width:1080,height:1920,duration:24,musicOffset:0,clicks:{open:3.22,analysis:4.31,appeal:6.21},scenes:[
    [0,'open',['Нәтижелерді аш'],'Открой результаты домашней работы'],
    [4,'analysis',['ЖИ талдауын қара'],'Посмотри, что ИИ прочитал с фото'],
    [9,'appeal',['Апелляция бер'],'Объясни причину. Фото можно приложить.'],
    [16,'pending',['Апелляция жіберілді'],'Статус «Қаралуда» появится в результатах'],
    [20,'accepted',['Куратордың шешімі'],'Решение и обновлённый балл видны в результатах'],
  ]},
  curator:{file:'14-juz40-curator-energy',width:1920,height:1080,duration:38,musicOffset:3.75,clicks:{inbox:4.3,panel:4.15,score:6.4},scenes:[
    [0,'inbox',['Жаңа апелляция'],'Открой уведомление по задаче № 7'],
    [5,'panel',['Нәтижелерді аш'],'Перейди к результатам из карточки ученика'],
    [10,'inspect',['Талдау мен фотоны салыстыр'],'Сверь разбор ИИ с фото решения'],
    [17,'claim',['Оқушының дәлелін оқы'],'Уточни, с чем не согласен ученик'],
    [22,'score',['Балл қойып, жауап бер'],'Укажи балл, напиши ответ и сохрани решение'],
    [32,'done',['Шешім сақталды'],'Ученик увидит итог в результатах'],
  ]},
  staff:{file:'15-juz40-staff-energy',width:1920,height:1080,duration:32,musicOffset:7.5,clicks:{overview:4.02,find:5.34,explain:6.04,decide:6.4},scenes:[
    [0,'overview',['Үй тапсырмасын ЖИ тексереді'],'В результатах по каждой задаче виден разбор ИИ'],
    [5,'find',['Оқушы ЖИ талдауын көреді'],'Подскажи, где открыть разбор'],
    [11,'explain',['Апелляцияны есеп бойынша береді'],'При несогласии ученик отправляет довод по этой задаче'],
    [18,'decide',['Куратор шешім қабылдайды'],'Куратор сверяет фото и разбор, затем выставляет балл'],
    [25,'outcomes',['Шешім оқушыға жетеді'],'В результатах видно, принята ли апелляция'],
  ]},
};

export const audienceFilms = Object.fromEntries(Object.entries(productCuts).map(([id,film])=>{
  const scenes=film.scenes.map(([time,...rest])=>[onBeat(time),...rest]);
  return [id,{...film,scenes}];
}));

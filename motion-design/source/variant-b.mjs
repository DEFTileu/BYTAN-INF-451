import {c,rect,line,label,note,wordmark,clamp,ramp} from './graphics.mjs';

const tint={window:'#101722',surface:'#1b2534',field:'#141e2c',edge:'#3f4f65',blue:'#2695ff',
  sky:'#9acbff',white:'#f6f9ff',gray:'#bdcade',red:'#ff9b9b'};
const proof=[
  'Дәптерде x = 12 деп жаздым.',
  'ЖИ оны x = 17 деп оқыды.',
];
function text(value,x,y,size=27,color=tint.white,extra={}){
  label(value,x,y,{size,color,...extra});
}
function box(x,y,w,h,fill=tint.surface,radius=13,border=tint.edge){
  rect(x,y,w,h,fill,radius,border);
}
function button(value,x,y,w,h,{active=true,danger=false,hot=false}={}){
  const color=active?(hot?'#4eafff':'#0c7fe8'):tint.field;
  box(x,y,w,h,color,9,danger?'#da7a81':active?tint.blue:tint.edge);
  text(value,x+w/2,y+h/2+9,24,danger?tint.red:tint.white,{align:'center',weight:760,max:w-18});
}
function header(name,w){
  rect(1,1,w-2,66,'#192536',18);
  wordmark(23,16,.69);
  text(name,w-23,43,22,tint.gray,{align:'right',max:w-220});
  line(2,67,w-2,67,tint.edge,1.5);
}
function wrap(x,y,scale,w,h,draw){
  c.save();c.translate(x,y);c.scale(scale,scale);
  c.shadowColor='#050a17a0';c.shadowBlur=31;c.shadowOffsetY=15;
  box(0,0,w,h,tint.window,19);
  c.shadowBlur=0;c.shadowOffsetY=0;
  draw();
  c.restore();
}
export function brow(x,y,scale,t){
  wrap(x,y,scale,780,520,()=>{
    header('Үй тапсырмасы',780);
    box(26,96,728,382);
    text('ЖИ үй жұмысыңызды тексерді',54,153,38,tint.white,{weight:800});
    text('Математика / Алгебра',54,206,27,tint.gray);
    text('Әр тапсырмадағы ЖИ тексеруін қара.',54,278,28,tint.white);
    text('Келіспесең, апелляция бере аласың.',54,322,28,tint.gray);
    button('Нәтижелерді қарау',54,365,326,67,{hot:t>.8});
  });
}
export function analysisPanel(x,y,scale,t){
  wrap(x,y,scale,854,668,()=>{
    header('Нәтижелер',854);
    const start=123-38*ramp(t,.20);
    c.save();c.beginPath();c.rect(1,69,852,595);c.clip();
    text('№ 07  ·  3x + 6 = 42',29,start+36,29,tint.white,{mono:true});
    line(28,start+57,825,start+57,tint.edge,2);
    text('ЖИ талдауы',28,start+109,39,tint.sky,{weight:800});
    box(288,start+73,111,43,'#402533',9,'#ad5470');
    text('Қате',343,start+102,23,tint.red,{align:'center'});
    box(27,start+135,800,325);
    text('ЖИ фотодан оқығаны',52,start+180,26,tint.gray);
    text('3x = 36    →    x = 17',52,start+225,37,tint.white,{mono:true});
    text('ЖИ жауабы',52,start+271,26,tint.gray);
    text('17',52,start+311,32,tint.white,{mono:true});
    line(52,start+333,801,start+333,tint.edge,1.5);
    text('ЖИ түсіндірмесі',52,start+371,25,tint.gray);
    text('36 ÷ 3 = 12 болуы керек.',52,start+420,30,tint.white);
    button('Апелляция беру',27,start+485,800,61,{active:false,hot:t>1.5});
    c.restore();
  });
}
export function appealSheet(x,y,scale,t){
  wrap(x,y,scale,800,713,()=>{
    rect(336,15,128,7,'#71819b',4);
    text('7-тапсырма бойынша',30,76,40,tint.white,{weight:800});
    text('апелляция',30,124,40,tint.white,{weight:800});
    text('×',753,69,35,tint.gray,{align:'center'});
    text('Неліктен бағамен келіспейтініңізді жазыңыз.',31,172,25,tint.gray,{max:730});
    text('Түсіндірме  *',32,226,26);
    box(28,246,744,151,tint.field,11);
    const length=Math.floor(clamp(t/3.1)*(proof[0].length+proof[1].length));
    text(proof[0].slice(0,length),51,300,30);
    text(proof[1].slice(0,Math.max(0,length-proof[0].length)),51,354,30);
    text('Кемінде 30 таңба',29,430,21,tint.gray);
    text(`${length} / 1000`,771,430,21,tint.gray,{align:'right'});
    box(28,452,744,110,tint.surface,10);
    if(t<4.7){
      text('↑  Фото қосу',401,506,30,tint.sky,{align:'center',weight:780});
      text('Міндетті емес',401,540,22,tint.gray,{align:'center'});
    }else{
      note(40,465,142,85,true);
      text('Фото тіркелді',200,519,28,tint.sky,{weight:760});
    }
    button(t>9.3?'✓  Қаралуда':'Жіберу',29,582,742,56,{hot:t>6});
    button('Бас тарту',29,650,742,44,{active:false});
  });
}
export function curatorEntry(x,y,scale,t){
  wrap(x,y,scale,1040,563,()=>{
    header('Куратор кабинеті',1040);
    text('Оценивание',28,129,44,tint.white,{weight:800});
    box(28,155,984,359);
    text('Домашняя работа  /  Алгебра',50,218,34,tint.white,{weight:760});
    button('С апелляцией (1)',52,255,249,58,{active:false});
    const shift=48*(1-ramp(t,.6));
    c.save();c.translate(shift,0);
    box(53,344,927,133,'#242f42',11,tint.blue);
    text('Новая апелляция · задача №7',71,391,32,tint.sky,{weight:780});
    text('Ученик А.  /  Математика',71,439,24,tint.gray);
    button('Посмотреть результаты',619,373,331,57,{hot:t>2});
    c.restore();
  });
}
export function curatorGrade(x,y,scale,t){
  wrap(x,y,scale,1050,704,()=>{
    header('Куратор кабинеті',1050);
    text('Результаты теста',27,126,43,tint.white,{weight:800});
    box(27,157,996,138);
    note(42,171,211,110,true);
    text('Апелляция ученика — задача №7',273,197,27,tint.sky,{weight:760});
    text('Дәптерде x = 12 деп жаздым.',273,240,26);
    text('ЖИ оны x = 17 деп оқыды.',273,276,25,tint.gray);
    box(27,315,996,360);
    text('Ответ на апелляцию',48,363,35,tint.sky,{weight:800});
    text('Балл за задачу  *',48,406,24,tint.gray);
    box(48,424,318,58,tint.field,8,t>3?tint.blue:tint.edge);
    text(t>3?'2':'',65,464,33,tint.white,{mono:true});
    text('/ 2',386,464,27,tint.gray);
    text('Ответ ученику',48,522,24,tint.gray);
    box(48,540,954,47,tint.field,8);
    text(t>5?'На фото указан верный ответ: x = 12.':'Напишите, почему одобряете или отклоняете',61,573,24,t>5?tint.white:tint.gray,{max:920});
    button('Отклонить',48,605,464,54,{active:false,danger:true});
    button('Одобрить',532,605,470,54,{hot:t>7});
  });
}

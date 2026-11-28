import { importProvidersFrom } from '@angular/core';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideAnimations } from '@angular/platform-browser/animations';
import { MatDialogModule } from '@angular/material/dialog';
import { MatIconRegistry } from '@angular/material/icon';
import { DomSanitizer } from '@angular/platform-browser';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { provideNgxMask } from 'ngx-mask';
import { provideToastr } from 'ngx-toastr';
import { allIcons } from './app/core/consts/allIcons.const';

export const date = '2026-11-26T12:05:00';
export const photo = new URL('/assets/juz40-demo-notebook.png',location.href).href;
const choices = ['x = π/6 + πn,  y = −π/6 + πn','x = ±π/6 + πk + πn,  y = ±π/6 + πk − πn','x = π/3 + 2πk,  y = −π/3 + 2πk','x = π/6 + 2πk,  y = π/6 − 2πk'];
// ?ai=mix gives every task its own fictional ЕНТ question and AI verdict (for AI-report screenshots); ?ai=pending|error shows those report states.
const ai=new URLSearchParams(location.search).get('ai');
// mix-mode questions (first choice is correct); q7 keeps the recorded appeal story
const MIXQ:Record<string,[string,string[],boolean?]>={ // [question, choices, has figure in /assets/demo-q/<id>.png]
  q1:['2 sin x − 1 = 0 теңдеуін шешіңіз.',['x = (−1)ⁿ·π/6 + πn','x = ±π/3 + 2πn','x = π/6 + 2πn','x = (−1)ⁿ·π/3 + πn'],true],
  q2:['cos 2x = ½ теңдеуін шешіңіз.',['x = ±π/6 + πn','x = ±π/3 + πn','x = ±π/6 + 2πn','x = π/12 + πn']],
  q3:['tg x = √3 теңдеуін шешіңіз.',['x = π/3 + πn','x = π/6 + πn','x = π/3 + 2πn','x = ±π/3 + πn'],true],
  q4:['sin²x − sin x = 0 теңдеуін шешіңіз.',['x = πn;  x = π/2 + 2πn','x = πn','x = π/2 + πn','x = 2πn;  x = π/2 + 2πn']],
  q5:['cos x = −1 теңдеуін шешіңіз.',['x = π + 2πn','x = πn','x = −π/2 + 2πn','x = 2πn'],true],
  q6:['sin x + cos x = 1 теңдеуін шешіңіз.',['x = 2πn;  x = π/2 + 2πn','x = πn','x = π/4 + πn','x = π/2 + πn']],
  q8:['2cos²x − 1 = 0 теңдеуін шешіңіз.',['x = π/4 + πn/2','x = ±π/4 + 2πn','x = π/8 + πn','x = π/2 + πn']],
  q9:['Суреттегі тікбұрышты үшбұрыш бойынша sin A мәнін табыңыз.',['3/5','4/5','3/4','4/3'],true],
  q10:['sin x · cos x = ¼ теңдеуін шешіңіз.',['x = (−1)ⁿ·π/12 + πn/2','x = π/12 + πn','x = ±π/6 + πn','x = π/8 + πn/2']],
  q11:['sin x = cos x теңдеуін шешіңіз.',['x = π/4 + πn','x = π/4 + 2πn','x = −π/4 + πn','x = π/2 + πn'],true],
  q12:['cos(x − π/3) = 0 теңдеуін шешіңіз.',['x = 5π/6 + πn','x = π/3 + πn','x = π/6 + πn','x = 5π/6 + 2πn']],
};
export const questions = Array.from({length:12},(_,i)=>{
  const id='q'+(i+1), mq=ai==='mix'?MIXQ[id]:undefined;
  const list=mq?mq[1]:choices, right=mq?0:1;
  return {id, type:'SINGLE', testType:'SINGLE', questionType:'SINGLE',
    questionText:mq?`<p>${mq[0]}</p>`+(mq[2]?`<p><img src="/assets/demo-q/${id}.png" alt="" style="width:300px;max-width:100%;border-radius:8px"></p>`:''):'<p>cos x · cos y = 3/4, &nbsp; sin x · sin y = 1/4</p><p>Теңдеулер жүйесін шешіңіз.</p>',
    answerList: list.map((answerText,k)=>({id:'a'+k,answerText,correct:k===right,correctAnswer:k===right})),
    maxScore:2};
});
export const lesson = {
  id:'demo-lesson', name:'№16 Үй жұмысы · Тригонометрия',title:'№16 Үй жұмысы · Тригонометрия',
  type:'QUIZ', week:3, month:11, maxScore:24, questionCount:questions.length,
  attachSolution:true, withDeadline:false, isVarianted:false, questions,
};
export const progress = {
  id:'demo-progress', groupId:'demo-group', studentId:'demo-student',
  studentFirstname:'Айбар',studentLastname:'Демо',status:'SUCCESS',
  score:20, finishTime:date, startTime:date, submissions:[photo],aiReport:{status:'READY'}, 
  quizQuestionIds:questions.map(q=>q.id),
  questionPassingDtos:questions.map(q=>{
    const right=q.answerList.find(a=>a.correct)!;
    const picked=ai==='mix'&&q.id==='q8'?q.answerList[1]:right; // q8: right in the notebook, wrong option picked on the platform
    return {questionId:q.id,score:q.id==='q7'||q.id==='q10'||picked!==right?0:2,maxScore:2,newImpl:false,
      userAnswers:[{answerId:picked.id,correct:picked===right,answerTextValue:picked.answerText,answerText:picked.answerText}],
      correctAnswerTexts:[right.answerText],correctAnswerTextsV2:[right.answerText]};
  }),
};
export function demoAppeal(status='NEW',text='Екінші тармақты дәптердің соңғы жолына жаздым. Қайта қарап беріңізші.') {
  return {id:'demo-appeal',questionId:'q7',status,text,photoUrl:photo,createdAt:date,
    reviewText:status==='APPROVED'?'Шешімнің екі тармағы да фотода бар. Балл жаңартылды.':status==='REJECTED'?'Қосымша дәлел қажет.':null,
    awardedScore:status==='APPROVED'?2:null,reviewedAt:status==='NEW'?null:date,
    reviewer:status==='NEW'?null:{firstname:'Аружан',lastname:'Демо',role:'CURATOR'},scoreBefore:0};
}
const MIX:Record<string,[string,string|null,string|null,boolean?]>={
  q1:['correct','sin x = ½   ⇒   x = (−1)ⁿ·π/6 + πn','Шешім толық, жауап нұсқасы сәйкес келеді.'],
  q2:['wrong','2x = ±π/3 + 2πn   ⇒   x = ±π/6 + 2πn','2-ге бөлгенде 2πn де бөлінеді: x = ±π/6 + πn. Жауапта период қате.'],
  q3:['unreadable',null,'Фото бұлыңғыр, шешімнің жолдары оқылмады. Жарық жерде қайта түсіріп жүктеңіз.'],
  q4:['blank',null,'Дәптердің бұл тапсырмаға арналған жері бос.'],
  q5:['not_submitted',null,'Бұл тапсырманың шешімі жүктелмеген.'],
  q6:['wrong_file',null,'Жүктелген фотода басқа сабақтың тапсырмасы тұр.'],
  q8:['correct','cos 2x = 0   ⇒   x = π/4 + πn/2','Дәптердегі шешім дұрыс, бірақ платформада басқа жауап нұсқасы белгіленген.',false],
  q9:['not_checked',null,'Бұл тапсырманы ЖИ тексермейді, оны куратор бағалайды.'],
  q11:['correct','tg x = 1   ⇒   x = π/4 + πn',null],
  q12:['not_graded','x − π/3 = π/2 + πn','ЖИ шешімді оқыды, бірақ балл қоюға дәлел жеткіліксіз.'],
};
export function demoReview(appeal:any=null){
  if(ai==='pending')return {status:'PENDING',readyAt:null,url:null,rejectReason:null,tasks:[]};
  if(ai==='error')return {status:'ERROR',readyAt:date,url:null,rejectReason:'Фото тым бұлыңғыр, тексеру мүмкін болмады.',tasks:[]};
  return {status:'READY',readyAt:date,url:null,rejectReason:null,tasks:questions.map(q=>{
    const m=ai==='mix'?MIX[q.id]:undefined;
    if(m){const ok=m[0]==='correct';return {questionId:q.id,correct:ok,status:m[0],evidence:m[1]?'ocr':'none',platformCorrect:m[3]??true,
      score:ok&&m[3]!==false?2:0,maxScore:2,appealable:!ok||m[3]===false,appeal:null,recognizedText:m[1],explanation:m[2]};}
    const wrong=q.id==='q7',absent=q.id==='q10';
    return {questionId:q.id,correct:!wrong&&!absent,status:wrong?'wrong':absent?'not_found':'correct',
      evidence:'ocr',platformCorrect:true,score:wrong&&appeal?.status==='APPROVED'?2:wrong||absent?0:2,maxScore:2,
      appealable:wrong&&!appeal,appeal:wrong?appeal:null,
      recognizedText:absent?null:wrong?'cos(x − y) = 1,   cos(x + y) = ½':'Шешім табылды.',
      explanation:wrong?'ЖИ бірінші тармақты оқыды. Теріс таңбаға сәйкес екінші шешім жолы фотодан танылмады.':absent?'Шешімнің фотосы табылмады.':null};
  })};
}
export const providers=[
  provideHttpClient(withInterceptors([(req,next)=>{
    if (new URL(req.url,location.href).origin===location.origin) return next(req);
    throw new Error('External requests are disabled in the recording fixture');
  }])),
  provideAnimations(),provideNgxMask(),provideToastr({positionClass:'toast-top-right',timeOut:4200}),
  importProvidersFrom(MatDialogModule,TranslateModule.forRoot()),
];
export async function localize(trans:TranslateService,icons:MatIconRegistry,sanitizer:DomSanitizer){
  for(const [name,svg] of Object.entries(allIcons)) icons.addSvgIconLiteral(name,sanitizer.bypassSecurityTrustHtml(svg));
  const language=new URLSearchParams(location.search).get('lang')||'kk';
  trans.use(language).subscribe();
  const translations=await fetch('/assets/i18n/'+language+'.json').then(r=>r.json());
  trans.setTranslation(language,translations);
  trans.use(language).subscribe();
  document.documentElement.dataset['theme']=new URLSearchParams(location.search).get('theme')||'light';
  document.documentElement.lang=language;
  document.documentElement.dataset['demoReady']='true';
}

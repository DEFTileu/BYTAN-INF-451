const beat=60/157;
const pause=ms=>new Promise(resolve=>setTimeout(resolve,Math.max(0,ms)));
const read=el=>el.getBoundingClientRect();
const matches=(selector,pattern)=>[...document.querySelectorAll(selector)].find(el=>pattern.test(el.textContent.trim()));
const studentText='Екінші тармақ дәптердің соңғы жолында жазылған. Фотоны қайта қарап беріңізші.';
const curatorText='Обе ветви решения есть на фото. Балл обновлён.';
const ops={
  student: ['ЖИ талдауы','Разбор задачи по фото'],
  curator: ['Апелляция · №7','Разбор, фото и решение куратора'],
  'staff-student': ['Оқушының қадамы','Где ученик смотрит разбор и подаёт апелляцию'],
  'staff-curator': ['Куратордың шешімі','Кто проверяет довод и выставляет балл'],
};
let start, pointer, ring, caption, spot, selected;
function create(tag,className){
  const el=document.createElement(tag);el.className=className;
  document.body.append(el);return el;
}
function setup(){
  start=performance.now();
  window.juzCapture={start:Date.now(),events:[],done:false};
  const style=document.createElement('style');
  style.textContent=`
  ::-webkit-scrollbar{width:0!important;height:0!important}
  .lesson-preview-dialog.question-preview-dialog{width:100vw!important;max-width:100vw!important;height:100dvh!important;max-height:100dvh!important;border-radius:0!important}
  .lesson-preview-dialog.question-preview-dialog .mat-mdc-dialog-surface{border-radius:0!important}
  .lesson-preview-dialog.question-preview-dialog .app-dialog{min-height:100dvh}
  .capture-cursor{position:fixed;z-index:9999997;pointer-events:none;left:0;top:0;width:25px;height:32px;filter:drop-shadow(0 2px 2px #0006);opacity:0;transition:opacity .14s}
  .capture-ring{position:fixed;z-index:9999996;pointer-events:none;left:0;top:0;width:28px;height:28px;border:2px solid #2691ff;border-radius:99px;opacity:0;translate:-50% -50%}
  .capture-spot{position:fixed;z-index:9999994;pointer-events:none;border:2px solid #1487ff;border-radius:10px;box-shadow:0 0 0 180vmax rgba(9,19,33,.22);opacity:0;transition:opacity .18s,top .19s,left .19s,width .19s,height .19s}
  .capture-caption{position:fixed;z-index:9999995;bottom:14px;left:50%;translate:-50% 0;pointer-events:none;box-sizing:border-box;max-width:94vw;width:max-content;text-align:center;border-radius:12px;padding:8px 15px;background:#111b2ced;color:#fff;font:700 17px/1.2 Inter,system-ui,sans-serif;opacity:0;transition:opacity .19s,transform .19s;transform:translateY(7px);box-shadow:0 3px 18px #0002}
  .capture-caption small{font-size:12px;color:#e1e9f5;font-weight:530;display:block;margin-top:3px}
  @media(min-width:800px){.capture-caption{bottom:16px;font-size:20px}.capture-caption small{font-size:14px}}
  `;
  document.head.append(style);
  pointer=create('div','capture-cursor');ring=create('div','capture-ring');spot=create('div','capture-spot');
  caption=create('div','capture-caption');
  pointer.innerHTML='<svg viewBox="0 0 30 38"><path fill="#17202e" stroke="#fff" stroke-width="2.5" stroke-linejoin="round" d="M3 2l2 30 7-8 6 11 5-3-6-11 11-2Z"/></svg>';
  pointer.style.transform=`translate(${innerWidth*.73}px,${innerHeight*.67}px)`;
}
function title(kk,ru){
  caption.replaceChildren(document.createTextNode(kk));
  const sub=document.createElement('small');sub.textContent=ru;caption.append(sub);
  caption.style.opacity='1';caption.style.transform='translateY(0)';
}
function clear(){caption.style.opacity='0';caption.style.transform='translateY(7px)';}
function unspot(){spot.style.opacity='0';}
async function center(el){
  if(!el)throw Error('Missing target');
  unspot();
  const r=read(el);
  if(r.top<60||r.bottom>innerHeight-80){
    el.scrollIntoView({block:'center',inline:'nearest',behavior:'smooth'});await pause(340);
  }
  return read(el);
}
function aim(el,half=false){
  const r=read(el);
  const left=Math.max(r.left-6,2),top=Math.max(r.top-6,2);
  const right=Math.min(r.right+6,innerWidth-3),bottom=Math.min(r.bottom+6,innerHeight-3);
  Object.assign(spot.style,{left:left+'px',top:top+'px',width:(right-left)+'px',height:(bottom-top)+'px'});
  spot.style.opacity=half?'.68':'1';
}
async function point(el,click=false){
  const r=await center(el);
  const x=r.width>innerWidth*.7?r.left+r.width*.51:r.left+r.width*.64;
  const y=r.top+r.height*.54;
  const current=pointer.style.transform;
  pointer.style.opacity='1';
  const target=`translate(${x}px,${y}px)`;
  await pointer.animate([{transform:current},{transform:target}],{duration:270,easing:'cubic-bezier(.24,.68,.35,1)'}).finished;
  pointer.style.transform=target;
  aim(el);
  if(!click)return;
  await pause(143);
  ring.style.left=x+'px';ring.style.top=y+'px';
  ring.animate([{opacity:.9,scale:.51},{opacity:0,scale:1.8}],{duration:330,easing:'ease-out'});
  el.animate([{filter:'brightness(1)'},{filter:'brightness(.87)'},{filter:'brightness(1)'}],{duration:175});
  el.click();
  window.juzCapture.events.push({type:'click',t:(performance.now()-start)/1000,label:el.textContent.trim()});
  await pause(175);unspot();
}
async function waitFor(fn,label){
  for(let i=0;i<35;i++){const el=fn();if(el)return el;await pause(45);}
  throw Error('Missing '+label);
}
function nativeSet(el,value){
  const proto=el instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto,'value').set.call(el,value);
  el.dispatchEvent(new InputEvent('input',{bubbles:true,data:value,inputType:'insertText'}));
}
async function type(el,text,duration){
  await point(el,true);el.focus({preventScroll:true});
  const units=text.split(' '),partial=[];
  for(const value of units){partial.push(value);nativeSet(el,partial.join(' '));await pause(duration/units.length);}
  nativeSet(el,text);
}
async function at(n,fn){
  await pause(n*beat*1000-(performance.now()-start));
  await fn();
}
const review=()=>document.querySelector('app-ai-task-review .ai-review__box');
const appealButton=()=>matches('app-ai-task-review button',/Апелляция беру|Подать апелляцию/i);
const submit=()=>matches('.appeal-form__actions button',/Жіберу|Отправить/i);
const studentClaim=()=>document.querySelector('#homework-appeal-text');
async function attach(){
  const node=document.querySelector('app-image-upload input[type=file]');
  if(!node)throw Error('Missing photo input');
  await point(node.closest('app-image-upload'));
  const data=new DataTransfer();
  const blob=await fetch('/assets/juz40-demo-notebook.png').then(r=>r.blob());
  data.items.add(new File([blob],'solution-demo.png',{type:'image/png'}));
  node.files=data.files;node.dispatchEvent(new Event('change',{bubbles:true}));
  window.juzCapture.events.push({type:'fixture-photo',t:(performance.now()-start)/1000});
  unspot();
}
async function student(isStaff){
  await at(0,async()=>{title(...ops[isStaff?'staff-student':'student']);});
  await at(3,async()=>{clear();await point(await waitFor(review,'AI review'));});
  await at(11,async()=>{unspot();title('Апелляция беру','Подай апелляцию по этой задаче');await point(await waitFor(appealButton,'appeal button'),true);});
  await at(16,async()=>{clear();await type(await waitFor(studentClaim,'appeal field'),studentText,isStaff?760:1180);});
  await at(isStaff?23:26,attach);
  await at(isStaff?28:32,async()=>{await point(await waitFor(submit,'submit'),true);});
  await at(isStaff?32:36,async()=>{
    const el=await waitFor(()=>document.querySelector('app-ai-task-review .ai-review__appeal'),'sent appeal');
    title('Қаралуда','Апелляция отправлена куратору');await point(el);
  });
  if(isStaff){await at(39,async()=>{clear();unspot();});return;}
  await at(45,async()=>{
    unspot();window.dispatchEvent(new CustomEvent('juz-demo-review',{detail:'APPROVED'}));
    title('Қабылданды','Решение куратора · балл обновлён');
    await pause(280);
    const el=document.querySelector('app-ai-task-review .ai-review__appeal');
    if(el)await point(el);
  });
  await at(57,async()=>{clear();unspot();});
}
async function curator(isStaff){
  await at(0,async()=>{title(...ops[isStaff?'staff-curator':'curator']);});
  await at(3,async()=>{
    const button=await waitFor(()=>matches('app-ai-report button',/Рассмотреть апелляцию|Апелляцияны қарау/i),'review link');
    await point(button,true);clear();
  });
  await at(9,async()=>{
    const ai=await waitFor(()=>document.querySelector('app-homework-ai-review section'),'AI result');
    title('Разбор ИИ','Куратор сверяет вывод с работой ученика');await point(ai);
  });
  await at(16,async()=>{
    clear();
    const photo=await waitFor(()=>document.querySelector('app-homework-ai-review .work__photo, app-homework-ai-review .message__photo'),'work photo');
    await point(photo,true);
  });
  await at(23,async()=>{
    const overlay=[...document.querySelectorAll('.cdk-overlay-backdrop.cdk-overlay-backdrop-showing')].at(-1);
    overlay?.click();
  });
  await at(26,async()=>{
    const el=await waitFor(()=>document.querySelector('app-homework-ai-review .message'),'student explanation');await point(el);
  });
  await at(31,async()=>{title('Балл және жауап','Укажи балл и объясни решение');await type(await waitFor(()=>document.querySelector('app-homework-ai-review input[type=number]'),'score field'),'2',120);});
  await at(35,async()=>{clear();await type(await waitFor(()=>document.querySelector('app-homework-ai-review textarea'),'reply field'),curatorText,1050);});
  await at(45,async()=>{const button=await waitFor(()=>matches('app-homework-ai-review button',/^Одобрить$|^Мақұлдау$/i),'approve');await point(button,true);});
  await at(49,async()=>{title('Апелляция одобрена','В результатах виден обновлённый балл');const el=document.querySelector('app-homework-ai-review .message:last-of-type');if(el)await point(el);});
  await at(isStaff?55:58,async()=>{clear();unspot();});
}
export async function run(kind){
  if(!ops[kind])throw Error('Unknown capture');
  setup();
  try{
    if(kind.includes('student'))await student(kind==='staff-student');
    else await curator(kind==='staff-curator');
    window.juzCapture.done=true;
  }catch(e){window.juzCapture.error=String(e);window.juzCapture.done=true;throw e;}
}

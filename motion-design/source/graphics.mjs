import {drawPaper} from './stage.mjs';

export const c = document.querySelector('#frame').getContext('2d',{alpha:false});
export const colors = {dark:'#101126', text:'#fcf9ee', pale:'#c9cae4', acid:'#ddff7b', iris:'#9c91ff', red:'#ffa49c'};
export const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
export const ease=v=>1-Math.pow(1-clamp(v),3);
export const smooth=v=>{v=clamp(v);return v*v*(3-2*v);};
export const ramp=(t,start,duration=.55)=>ease((t-start)/duration);
const paper=document.createElement('canvas');paper.width=768;paper.height=984;

export function setupPaper(){drawPaper(paper.getContext('2d'),768,984);}
export function rect(x,y,w,h,fill,round=0,edge=null){
  if(w<=0||h<=0)return;
  c.beginPath();c.roundRect(x,y,w,h,Math.min(round,w/2,h/2));
  if(fill){c.fillStyle=fill;c.fill();}
  if(edge){c.strokeStyle=edge;c.lineWidth=1.5;c.stroke();}
}
export function line(x,y,u,v,fill,w=1){
  c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.strokeStyle=fill;c.lineWidth=w;c.stroke();
}
export function label(text,x,y,{size=26,color=colors.text,weight=650,align='left',mono=false,max}={}){
  c.font=`${weight} ${size}px "${mono?'JetBrains Mono':'Manrope'} Variable",sans-serif`;
  c.textAlign=align;c.textBaseline='alphabetic';c.fillStyle=color;
  if(max)c.fillText(text,x,y,max);else c.fillText(text,x,y);
}
export function lines(texts,x,y,opt={}){
  texts.forEach((s,i)=>label(s,x,y+i*(opt.step??opt.size*1.10),opt));
}
export function fittedLine(text,x,y,max,{size=38,min=20,...style}={}){
  c.font=`${style.weight??650} ${size}px "Manrope Variable",sans-serif`;
  const width=c.measureText(text).width;
  label(text,x,y,{...style,size:Math.max(min,Math.min(size,size*max/Math.max(width,1))),max});
}
export function chip(text,x,y,{fg=colors.acid,bg='#252d28',size=24,pad=20}={}){
  c.font=`750 ${size}px "Manrope Variable",sans-serif`;
  const w=c.measureText(text).width+2*pad;
  rect(x,y,w,size+18,bg,(size+18)/2);
  label(text,x+pad,y+size+1,{size,color:fg,weight:750});
  return w;
}
export function wordmark(x,y,s=1,color=colors.text){
  c.save();c.translate(x,y);c.scale(s,s);
  c.save();c.translate(25,24);c.rotate(-.16);
  rect(-23,-22,44,44,colors.acid,9);
  rect(-12,-5,32,7,'#17173c',3);
  rect(-12,6,23,7,'#17173c',3);
  c.restore();
  label('JUZ40',60,40,{size:48,weight:800,color});
  c.restore();
}
export function note(x,y,w,h,crop=false){
  c.save();c.beginPath();c.roundRect(x,y,w,h,14);c.clip();
  if(crop)c.drawImage(paper,80,250,600,420,x,y,w,h);
  else c.drawImage(paper,x,y,w,h);
  c.restore();
}
function block(title, sub, x,y,w,{accent=colors.iris,active=false}={}){
  rect(x,y,w,116,active?'#29264c':'#181a33',16,active?'#7769c8':'#ffffff19');
  label(title,x+24,y+44,{size:25,weight:780,color:accent});
  label(sub,x+24,y+83,{size:30,weight:700,max:w-48});
}
function cursor(x,y,t){
  const v=1-(t%.9)/.9;
  c.beginPath();c.arc(x,y,19+(1-v)*42,0,Math.PI*2);c.strokeStyle=`rgba(221,255,123,${.75*v})`;c.lineWidth=3;c.stroke();
  c.save();c.translate(x,y);
  c.beginPath();c.moveTo(0,0);c.lineTo(5,30);c.lineTo(11,21);c.lineTo(23,19);c.closePath();
  c.fillStyle=colors.acid;c.fill();c.lineWidth=2;c.strokeStyle='#13142a';c.stroke();c.restore();
}
const nav={
  upload:'Үй тапсырмасы',statuses:'Тест нәтижесі',detail:'ЖИ түсіндірмесі',
  appeal:'Апелляция беру',review:'Апелляцияны қарау',verdict:'Хабарламалар'
};
export function product(kind,x,y,scale,t){
  c.save();c.translate(x,y);c.scale(scale,scale);
  c.shadowColor='#050513b5';c.shadowBlur=35;c.shadowOffsetY=22;
  rect(0,0,1040,704,'#101124',28,'#645d9b');c.shadowBlur=0;c.shadowOffsetY=0;
  rect(2,2,1036,70,'#1d1e3d',26);
  line(0,72,1040,72,'#3d3b66');
  wordmark(30,17,.73);
  label(kind==='review'?'Куратор кабинеті':'Математика / ҰБТ',1006,46,{align:'right',size:24,color:colors.pale});
  label(nav[kind],38,139,{size:47,weight:800});
  label(kind==='verdict'?'№ 07 бойынша апелляция':'Үй тапсырмасы  /  Алгебра',40,181,{size:24,color:colors.pale});
  const active=Math.floor(t/2.5);
  if(kind==='upload'){
    rect(39,223,431,352,'#181a33',19,'#37365d');
    chip('Тест аяқталды',63,247,{size:22});
    label('№ 07',64,361,{size:33,weight:800,color:colors.iris});
    label('3x + 6 = 42',64,426,{size:41,mono:true});
    label('Дәптердегі шешім',64,498,{size:25,color:colors.pale});
    rect(495,223,506,352,active===0?'#272445':'#1f203b',19,active===0?colors.iris:'#37365d');
    if(t<2.5){
      label('＋',748,376,{size:69,align:'center',color:colors.iris});
      label('Фото тіркеу',748,443,{size:30,align:'center'});
      if(t>1.1)cursor(823,467,t);
    }else{
      note(516,245,266,297);
      chip('Фото тіркелді',800,276,{size:20,pad:14});
      label('esep-07.jpg',798,363,{size:24,mono:true,max:182});
    }
    rect(744,604,257,59,colors.acid,13);
    label('Тапсыру',873,644,{size:27,color:'#171832',align:'center',weight:800});
    if(t>=5)cursor(908,640,t);
  }
  if(kind==='statuses'){
    const status=[['№ 06','Дұрыс','#28362b',colors.acid],['№ 07','Қате','#392634',colors.red],['№ 08','Табылмады','#2a2949',colors.iris]];
    status.forEach(([id,value,bg,fg],i)=>{
      const p=ramp(t,i*.24);
      c.save();c.globalAlpha=p;const y=223+i*115+20*(1-p);
      rect(40,y,960,95,i===1&&t>2.6?'#292548':'#191b35',16,i===1&&t>2.6?colors.iris:'#ffffff20');
      label(id,71,y+61,{size:34,mono:true,weight:700});
      chip(value,279,y+25,{size:25,bg,fg});
      label('Түсіндірмені ашу  →',957,y+59,{align:'right',size:24,color:colors.pale});
      c.restore();
    });
    if(t>3)cursor(917,386,t);
  }
  if(kind==='detail'){
    chip('№ 07  ·  Қате',699,105,{size:25,bg:'#392634',fg:colors.red});
    note(41,225,400,372);
    if(t>1.3){
      rect(103,414,204,52,'#f7e09c35',7,colors.iris);
      label('Фото',56,571,{size:21,color:'#1b2250',weight:800});
    }
    block('ЖИ оқыған жол','x = 17',469,225,531,{accent:colors.red,active:t>2&&t<5});
    block('Түсіндірме','36 ÷ 3 = 12 болуы керек',469,357,531,{active:t>=5});
    label('Оқылған жауап сәйкес келмеді.',489,528,{size:26,color:colors.pale});
    rect(688,604,312,59,'#ddd8ff',13);
    label('Апелляция беру',844,643,{size:27,color:'#181733',align:'center',weight:800});
    if(t>7)cursor(911,641,t);
  }
  if(kind==='appeal'){
    chip('№ 07 есеп',787,111,{size:24});
    label('Немен келіспейсің?',43,266,{size:29,weight:780});
    rect(42,285,566,203,'#1c1d3c',16,t<5?colors.iris:'#4b4978');
    const a='Дәптерде x = 12 деп жаздым.';
    const b='ЖИ оны x = 17 деп оқыды.';
    const n=Math.floor(clamp((t-.55)/3.6)*(a.length+b.length));
    label(a.slice(0,n),65,356,{size:28,max:520});
    label(b.slice(0,Math.max(0,n-a.length)),65,401,{size:28,max:520});
    rect(634,285,367,203,'#222442',16,t>=5&&t<8?colors.iris:'#4b4978');
    if(t<5){
      label('＋  Фото тіркеу',817,400,{size:26,align:'center',color:colors.iris});
    }else{
      note(650,301,158,168,true);
      label('Фото',829,370,{size:26});
      label('тіркелді',829,406,{size:25,color:colors.acid});
    }
    rect(703,604,297,59,t<10?colors.acid:'#28382d',13);
    label(t<10?'Апелляция жіберу':'✓  Жіберілді',851,644,{size:26,color:t<10?'#171832':colors.acid,align:'center',weight:800});
    if(t>8&&t<10)cursor(967,641,t);
  }
  if(kind==='review'){
    chip('№ 07  ·  Қаралуда',737,108,{size:24,bg:'#292647',fg:colors.iris});
    note(41,219,385,364);
    block('ЖИ түсіндірмесі','Оқылған жауап  ·  x = 17',450,219,553,{accent:colors.red,active:t>1&&t<4});
    block('Оқушының дәлелі','Дәптерде x = 12 деп жаздым.',450,350,553,{active:t>=4&&t<7});
    label('Балл',475,540,{size:28});
    rect(577,500,99,59,'#242548',10,t>=7?colors.acid:colors.iris);
    label(t>=7?'1':'0',627,540,{size:32,align:'center',mono:true,color:t>=7?colors.acid:colors.text});
    rect(488,604,232,59,'#2a2949',13);
    label('Қабылдамау',605,643,{size:24,align:'center',color:colors.pale});
    rect(739,604,263,59,colors.acid,13);
    label('Қабылдау',871,644,{size:26,align:'center',weight:800,color:'#171832'});
    if(t>8)cursor(919,638,t);
  }
  if(kind==='verdict'){
    [ ['Қабылданды','№ 07  ·  Жаңартылған балл  1 / 1',colors.acid,'#242e32'],
      ['Қабылданбады','Балл өзгеріссіз қалады',colors.red,'#32233a']
    ].forEach(([title,message,accent,fill],i)=>{
      const p=ramp(t,i?4:0);
      c.save();c.globalAlpha=p;const yy=223+i*177+18*(1-p);
      rect(42,yy,957,144,fill,18,'#ffffff25');
      label(title,68,yy+59,{size:37,color:accent,weight:800});
      label(message,68,yy+106,{size:29,color:colors.pale});
      if(i)label('Басқа ықтимал нәтиже',967,yy+55,{size:21,color:colors.pale,align:'right'});
      c.restore();
    });
  }
  c.restore();
}

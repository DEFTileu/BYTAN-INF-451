import {realBrand,page,photoFrame,reviewerForm,branchBadge} from './figma-pages.mjs';
import {c,colors as C,clamp,ramp,smooth,rect,line,label,lines,fittedLine,chip} from './graphics.mjs';

const cream='#fcf1d7', ink='#11132b', coral='#ff7659', lime='#e0ff5d', blue='#3424df';
const amber='#f9bf67', amberDim='#d3bc9d';

function polygon(points,color){
  c.fillStyle=color;c.beginPath();
  points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));
  c.closePath();c.fill();
}
function angledCard(x,y,angle,paint){
  c.save();c.translate(x,y);c.rotate(angle);paint();c.restore();
}
function dots(w,h,color,step=48){
  c.fillStyle=color;
  for(let y=27;y<h;y+=step)for(let x=26;x<w;x+=step)c.fillRect(x,y,2,2);
}
function bilingual(s,x,y,opt={}){
  const {size=96,max=940,step=size*1.07,color=cream,sub=C.pale,ruSize=35,align='left',space=67}=opt;
  const p=ramp(s.t,-.10,.41);
  c.save();c.translate(0,40*(1-p));c.globalAlpha=.5+.5*p;
  lines(s.kz,x,y,{size,step,max,color,align,weight:800});
  fittedLine(s.ru,x,y+(s.kz.length-1)*step+space,max,{size:ruSize,color:sub,align});
  c.restore();
}
function cut(s,w,h,color){
  const p=1-ramp(s.t,0,.28);
  if(s.index&&p>0)polygon([[w*(1-p*.25),0],[w,0],[w,h],[w*(1-p*.48),h]],color);
}

function studentBackdrop(s){
  const tone={collision:cream,capture:blue,xray:'#160e56',evidence:cream,submit:blue,result:lime,'student-end':'#17204b'}[s.id];
  const light=['collision','evidence','result'].includes(s.id);
  rect(0,0,1080,1920,tone);
  dots(1080,1920,light?'#21169046':'#d8d8ff44',42);
  if(!light){
    polygon([[0,1243],[1080,877],[1080,1180],[0,1546]],'#a89aff29');
    polygon([[0,1400],[1080,1084],[1080,1124],[0,1440]],'#fff2d62c');
  }
  return light;
}
function sticker(value,x,y,color,angle){
  angledCard(x,y,angle,()=>{
    rect(6,9,305,70,'#0000003a',8);
    rect(0,0,305,70,color,8);
    label(value,153,46,{size:27,align:'center',weight:800,color:ink,max:275});
  });
}
function studentShot(s,time,stageAt){
  const light=studentBackdrop(s), fg=light?ink:cream, sub=light?'#30295b':'#ebe3ff';
  realBrand(73,142,174,s.t);
  label('ҰБТ  /  Математика',947,204,{size:30,color:fg,align:'right'});
  bilingual(s,70,454,{size:s.id==='result'?95:116,max:876,space:68,color:fg,sub,ruSize:37});
  const p=ramp(s.t,-.04,.62);
  const args={clean:true,roll:(1-p)*.26,turn:.28+(1-p)*1.15};
  switch(s.id){
    case 'collision':
      polygon([[0,1047],[1080,816],[1080,1442],[0,1539]],blue);
      stageAt('compare',time,s.t,505,1136,1250,{...args,zoom:.98});
      sticker('ЖИ көрген тармақ',63,1433,lime,-.075);
      sticker('Табылмаған тармақ',541,1360,coral,.062);
      break;
    case 'capture': {
      page('student-lesson',77,804,873,581,s.t,{focus:[573,270,216,40],at:.90});
      if(s.t>1.14){
        const v=ramp(s.t,1.14,.51);
        c.save();c.globalAlpha=v;
        page('student-lesson',78,1207,872,346,s.t-1.14,{
          sourceX:544,sourceW:452,sourceY:139,focus:[571,269,220,41],at:.95
        });
        c.restore();
      }
      break;
    }
    case 'xray':
      page('student-mobile',129,758,790,865,s.t,{
        sourceX:16,sourceW:326,sourceY:625,scrollTo:852,scrollAt:.42,scrollTime:2.4,
        focus:[30,1136,297,39],at:3.05
      });
      break;
    case 'evidence':
      photoFrame(121,760,642,855,s.t);
      if(s.t>.55)branchBadge('−π/6',550,1420,s.t-.55,{fill:coral,accent:ink});
      break;
    case 'submit':
      page('student-appeal',170,730,706,896,s.t,{
        sourceX:1,sourceW:373,sourceY:225,scrollTo:325,scrollTime:1.58,
        focus:[16,690,343,40],at:2.6
      });
      if(s.t>3.13)page('student-pending',82,1487,710,115,s.t-3.13);
      break;
    case 'result':
      stageAt('verdict',time,s.t,535,1071,1150,{...args,zoom:.93,fullScore:true});
      page('student-accepted',77,1399,595,147,s.t,{
        focus:[105,11,104,31],at:.9,pointer:false
      });
      label('Апелляция принята',80,1598,{size:33,color:ink,weight:800});
      break;
    case 'student-end':
      realBrand(326,789,425,s.t,true);
      stageAt('end',time,s.t,535,1280,820,{...args,zoom:.83});
      sticker('JUZ40-та көр',77,1534,lime,-.075);
      break;
  }
  line(74,1657,916,1657,light?'#24174055':'#cbc8ff65',2);
  line(74,1657,74+842*time/24,1657,light?blue:lime,5);
  cut(s,1080,1920,s.id==='result'?cream:coral);
}

function curatorBackdrop(){
  rect(0,0,1920,1080,'#19150f');
  c.fillStyle='#201a14';c.fillRect(1108,0,812,1080);
  dots(1920,1080,'#bb986633',40);
  line(86,132,1835,132,'#9f7c545f',2);
  line(86,946,1835,946,'#9f7c545f',2);
}
function folderTag(text,x,y){
  rect(x,y,298,54,'#3d2a1a',4,'#8e653d');
  label(text,x+17,y+35,{size:24,weight:780,color:amber,mono:true,max:267});
}
function evidencePanel(s){
  photoFrame(762,247,395,526,s.t);
  page('curator-results',1173,277,631,389,s.t,{
    sourceY:415,scrollTo:440,scrollTime:1.8,focus:[7,444,181,25],at:1.9,pointer:false
  });
  branchBadge('−π/6',923,754,s.t-.85,{fill:amber,accent:'#2f2017'});
}
function curatorShot(s,time,stageAt){
  curatorBackdrop();
  realBrand(87,42,148,s.t);
  label('Кураторларға  /  Кураторам',1828,99,{size:28,color:amberDim,align:'right'});
  const p=ramp(s.t,0,.65);
  if(s.id==='case'){
    stageAt('dossier',time,s.t,1460,503,1000,{zoom:1.17,turn:.54-.12*s.t,clean:true,folderOpen:.94*smooth((s.t-2.7)/1.16)});
    folderTag('ІС  /  ДЕЛО 07',86,271);
    bilingual(s,85,483,{size:91,max:952,space:62,color:cream,sub:amberDim});
    label('Математика  /  Үй тапсырмасы',90,784,{size:31,color:amber,mono:true});
  }else if(s.id==='curator-end'){
    stageAt('dossier',time,s.t,1445,507,970,{zoom:1.08,turn:.37,clean:true,folderOpen:.7*(1-ramp(s.t,.28,1.14))});
    bilingual(s,85,444,{size:113,max:998,color:cream,sub:amberDim});
    folderTag('БАЛЛ  2 / 2',91,753);
  }else{
    folderTag('№ 07  /  Апелляция',89,234);
    bilingual(s,84,403,{size:74,max:641,space:60,color:cream,sub:amberDim,ruSize:29});
    if(s.id==='queue'){
      page('curator-notification',734,215,1086,595,s.t,{sourceW:1300,sourceY:0,focus:[870,87,341,73],at:1.05});
      if(s.t>2.5){
        const v=ramp(s.t,2.5,.63);
        c.save();c.globalAlpha=v;
        page('curator-student',1097,323,723,473,s.t-2.5,{
          sourceX:906,sourceW:393,sourceY:375,focus:[916,429,374,45],at:1.5
        });
        c.restore();
      }
    }
    if(s.id==='read'){
      const x=755+(1-p)*50;
      page('curator-results',x,267,1051,478,s.t,{
        sourceX:0,sourceW:530,sourceY:820,scrollTo:855,
        focus:[15,934,509,41],at:1.8,pointer:false
      });
    }
    if(s.id==='verify')evidencePanel(s);
    if(s.id==='grade'){
      page('curator-results',748,174,1050,229,s.t,{
        sourceY:840,scrollTo:879,scrollTime:2.1
      });
      reviewerForm(746,417,1052,s.t);
      if(s.t>1.1){
        const v=ramp(s.t,1.1);
        c.save();c.globalAlpha=v;
        chip('Қабылдау / Қабылдамау',88,687,{size:24,fg:amber,bg:'#3d2a1a'});
        chip('Балл  '+(s.t>3?'2 / 2':'0 / 2'),88,751,{size:24,fg:amber,bg:'#3d2a1a'});
        c.restore();
      }
    }
    if(s.id==='notify'){
      page('curator-approved',773,252,1000,247,s.t,{sourceW:327,sourceY:0});
      page('student-accepted',775,550,469,117,s.t-.65);
      if(s.t>=3.4){
        c.save();c.globalAlpha=ramp(s.t,3.4);
        page('student-rejected',1301,550,469,117,s.t-3.4);
        label('Другой возможный исход',1302,718,{size:25,color:amberDim});
        c.restore();
      }
    }
  }
  rect(87,945,1748*time/48,4,amber,2);
  label('Фото   →   Дәлел   →   Шешім',89,1004,{size:27,color:amberDim});
  cut(s,1920,1080,amber);
}

const sea='#09313e',foam='#ecf6df',mint='#baf669',pool='#73dcc3';
const route=[
  {kz:'Түсіндірме',ru:'Разбор',symbol:'01'},
  {kz:'Апелляция',ru:'Апелляция',symbol:'02'},
  {kz:'Шешім',ru:'Решение',symbol:'03'},
];
function staffBackdrop(){
  rect(0,0,1920,1080,sea);
  polygon([[1010,0],[1920,0],[1920,1080],[735,1080]],'#144b50');
  dots(1920,1080,'#b0ffd63b',54);
  line(92,133,1825,133,'#80b6a5a0',1.5);
}
function routeNodes(x,y,w,t,step,{large=false}={}){
  const dx=w/2,r=large?66:38,n=route.length;
  line(x,y,x+w,y,'#7fb4a978',large?5:3);
  const v=clamp(step/2+ramp(t,0,.72)*.11-.11);
  line(x,y,x+v*w,y,mint,large?7:4);
  for(let i=0;i<n;i++){
    const slot=route[i],active=step>=i,x0=x+i*dx;
    if(i===step){
      c.beginPath();
      c.arc(x0,y,r+10+7*Math.sin(t*6),0,2*Math.PI);
      c.strokeStyle='#deff7f96';c.lineWidth=2;c.stroke();
    }
    c.beginPath();c.arc(x0,y,r,0,2*Math.PI);c.fillStyle=active?mint:'#16515a';c.fill();
    label(slot.symbol,x0,y+(large?17:9),{size:large?52:26,mono:true,align:'center',weight:800,color:active?sea:foam});
    label(slot.kz,x0,y+(large?129:91),{size:large?47:33,align:'center',weight:800,color:active?mint:foam});
    label(slot.ru,x0,y+(large?177:126),{size:large?27:23,align:'center',color:'#c2e7d8'});
  }
}
function staffReply(s){
  const replies=[
    ['№ 07 есептің түсіндірмесін аш.', 'Открой разбор задачи № 07.'],
    ['Келіспесең, себебін жаз. Фото қоса аласың.', 'Если не согласен, напиши причину. Можно добавить фото.'],
    ['Куратор қарайды. Жауап хабарламаға келеді.', 'Куратор рассмотрит. Ответ придёт в уведомлении.'],
  ];
  replies.forEach(([kz,ru],i)=>{
    const p=ramp(s.t,i*1.7+.6,.6);
    if(!p)return;
    const x=785+55*(1-p)+(i%2)*62, y=250+i*168;
    c.save();c.globalAlpha=p;
    rect(x,y,913,133,i===2?mint:foam,16);
    polygon([[x+25,y+129],[x+25,y+153],[x+55,y+129]],i===2?mint:foam);
    fittedLine(kz,x+28,y+55,852,{size:35,color:sea,weight:800});
    fittedLine(ru,x+28,y+100,852,{size:26,color:'#265263'});
    c.restore();
  });
}
function staffShot(s,time,stageAt){
  staffBackdrop();
  realBrand(90,42,148,s.t);
  label('Командаға  /  Сотрудникам',1823,97,{size:29,align:'right',color:foam});
  if(s.id==='chain'){
    bilingual({...s,kz:[s.kz[0]+' '+s.kz[1]]},91,337,{size:118,max:1630,color:foam,sub:'#c2e7d8'});
    const phase=Math.min(2,Math.floor(s.t/1.5));
    const icons=['photo','appeal','verdict'];
    stageAt(icons[phase],time,s.t%1.5,1600,374,470,{clean:true,zoom:.79,turn:.55-.3*(s.t%1.5),fullScore:true});
    routeNodes(340,644,1228,s.t,phase,{large:true});
  }else if(s.id==='staff-end'){
    bilingual(s,89,431,{size:117,max:1170,color:foam,sub:'#c2e7d8'});
    stageAt('verdict',time,s.t,1470,486,755,{clean:true,zoom:1.12,turn:.32,roll:.09,fullScore:true});
    chip('Оқушы → Куратор → Оқушы',91,813,{fg:sea,bg:mint,size:31,pad:26});
  }else{
    bilingual(s,92,410,{size:86,max:713,space:63,color:foam,sub:'#c2e7d8',ruSize:30});
    const p=ramp(s.t,.1,.57);
    const step={see:0,flag:1,decide:2}[s.id];
    if(step!==undefined){
      c.save();c.globalAlpha=.35+.65*p;
      const push=(1-p)*116;
      if(step===0)page('student-results',878+push,251,923,570,s.t,{
        sourceX:220,sourceW:754,sourceY:638,scrollTo:724,
        focus:[235,1124,725,44],at:3.8
      });
      if(step===1)page('student-appeal',1053+push,161,582,659,s.t,{
        sourceY:229,scrollTo:395,scrollTime:2.1,focus:[16,690,343,40],at:3.8
      });
      if(step===2){
        page('curator-results',891+push,224,905,212,s.t,{sourceY:840,scrollTo:874});
        reviewerForm(891+push,472,905,s.t);
      }
      c.restore();
      routeNodes(199,746,548,s.t,step);
      if(step===0&&s.t>3)chip('Дұрыс / Қате / Табылмады',918,850,{fg:sea,bg:pool,size:25,pad:23});
      if(step===1&&s.t>5)chip('Дәлел / Фото қосу',918,850,{fg:sea,bg:pool,size:25,pad:23});
      if(step===2&&s.t>5)chip('Қабылданды / Қабылданбады',918,850,{fg:sea,bg:mint,size:25,pad:23});
    }
    if(s.id==='answer'){
      staffReply(s);
      label('№ 07 / Үй тапсырмасы',94,741,{size:33,mono:true,color:mint});
    }
  }
  line(94,956,1826,956,'#90bdafa0',2);
  rect(94,956,1732*time/44,5,mint,2);
  label('Үй тапсырмасы  /  Домашняя работа',94,1018,{size:25,color:foam});
  cut(s,1920,1080,pool);
}

export function drawAudience(mode,s,time,stageAt){
  if(mode==='student'){studentShot(s,time,stageAt);return true;}
  if(mode==='curator'){curatorShot(s,time,stageAt);return true;}
  if(mode==='staff'){staffShot(s,time,stageAt);return true;}
  return false;
}

import {drawProduct} from './product-film.mjs';
import {loadFigmaPages} from './figma-pages.mjs';
import {films, fps, shotAt} from './timeline.mjs';
import {makeStage} from './stage.mjs';
import {c,colors as C,clamp,ease,smooth,ramp,rect,line,label,lines,fittedLine,chip,wordmark,setupPaper,note,product} from './graphics.mjs';

const canvas=c.canvas;
await Promise.all([
  document.fonts.load('800 54px "Manrope Variable"','JUZ40 ҰБТ Шешімің Қабылданды өзгерді әғқңөұүһі'),
  document.fonts.load('600 40px "JetBrains Mono Variable"','x = 12 3x АЛГЕБРА'),
  document.fonts.load('400 40px "JetBrains Mono Variable"','x = 12 3x АЛГЕБРА'),
]);
setupPaper();
let stage, backdropCache, film, mode;

function setup(id,notebookImage){
  mode=id; film=films[id]; canvas.width=film.width; canvas.height=film.height;
  if(!notebookImage)stage??=makeStage(960,960);
  backdropCache=new Map();
}
function background(key,color,glow,ox,oy,grid){
  let cached=backdropCache.get(key);
  if(!cached){
    cached=document.createElement('canvas');cached.width=film.width;cached.height=film.height;
    const g=cached.getContext('2d'),{width:w,height:h}=cached;
    const grad=g.createRadialGradient(ox,oy,12,ox,oy,w*.64);
    grad.addColorStop(0,glow);grad.addColorStop(1,color);
    g.fillStyle=grad;g.fillRect(0,0,w,h);
    g.strokeStyle=grid;g.lineWidth=1;g.beginPath();
    for(let x=28;x<w;x+=66){g.moveTo(x,0);g.lineTo(x,h);}
    for(let y=24;y<h;y+=66){g.moveTo(0,y);g.lineTo(w,y);}
    g.stroke();
    for(let i=0;i<24000;i++){
      g.fillStyle=i%2?'#fffaf807':'#0100140d';
      g.fillRect((i*176.833)%w,(i*128.019+i*i*.009)%h,1.5,i%3+1);
    }
    backdropCache.set(key,cached);
  }
  c.drawImage(cached,0,0);
}
function stageAt(kind,time,t,x,y,size,options={}){
  stage.draw(kind,time,t,options);
  c.drawImage(stage.canvas,x-size/2,y-size/2,size,size);
}
function frameTicks(x,y,w,h,color='#b8adff83',l=35){
  for(const [u,v,dx,dy] of [[x,y,1,1],[x+w,y,-1,1],[x,y+h,1,-1],[x+w,y+h,-1,-1]]){
    line(u,v,u+dx*l,v,color,2);line(u,v,u,v+dy*l,color,2);
  }
}
function orbit(x,y,w,h,t,shade){
  c.save();c.translate(x,y);c.rotate(-.28);
  c.strokeStyle=shade;c.lineWidth=1.5;
  for(let i=0;i<3;i++){
    c.beginPath();c.ellipse(0,0,w+i*23,h+i*13,0,t*.22+i*.4,t*.22+4.6+i*.4);c.stroke();
  }
  c.restore();
}
function textIn(kz,ru,x,y,t,opt={}){
  const v=ramp(t,-.07,.57);
  c.save();c.translate(-35*(1-v),0);
  c.globalAlpha=.3+.7*v;
  lines(kz,x,y,{size:opt.size??94,step:opt.step??(opt.size??94)*1.07,
    weight:800,color:opt.color??C.text,max:opt.max,align:opt.align});
  if(ru)label(ru,x,y+(kz.length-1)*(opt.step??(opt.size??94)*1.07)+(opt.gap??68),
    {size:opt.ruSize??34,color:opt.sub??C.pale,max:opt.max,align:opt.align});
  c.restore();
}
function score(x,y,w,t,type='accepted'){
  const progress=ramp(t,.4,.67);
  c.save();c.translate(x,y+25*(1-progress));c.globalAlpha=progress;
  rect(0,0,w,129,'#171932',24,'#8174d8');
  rect(20,20,82,85,C.acid,17);
  label('✓',62,80,{align:'center',size:52,color:'#171832',weight:800});
  label(type==='sent'?'Жіберілді':'Қабылданды',127,57,{size:36,weight:800,color:C.acid,max:w-148});
  label(type==='sent'?'№ 07  /  Апелляция':'№ 07  /  Балл 1 / 1',127,98,{size:26,color:C.pale,max:w-148});
  c.restore();
}
function comparison(x,y,w,td){
  const pulse=ramp(td,0);
  for(let i=0;i<2;i++){
    const width=w*.5-9,bx=x+i*(width+18),v=ramp(td,i*.18);
    c.save();c.globalAlpha=v;c.translate(0,(1-v)*30);
    rect(bx,y,width,117,i?'#30233c':'#202e38',18,i?'#c27e9f':'#bdde88');
    label(i?'ЖИ оқыды':'Дәптерде',bx+22,y+41,{size:24,color:i?C.red:C.acid,weight:800});
    label(i?'x = 17':'x = 12',bx+22,y+89,{size:38,mono:true,color:C.text});
    c.restore();
  }
  rect(x,y+117+13,w*.45*pulse,3,C.acid,2);
}
function endPlate(s,time,isTall){
  const {width:w,height:h}=film;
  const x=w/2,y=isTall?1115:631;
  if(isTall){
    orbit(540,627,325,130,time,'#8f80ea72');
    stageAt('end',time,s.t,514,577,858,{zoom:.87,turn:.16});
  }else{
    stageAt('end',time,s.t,1530,527,750,{zoom:.92,turn:.35});
    orbit(1520,560,255,125,time,'#8f80ea60');
  }
  const xx=isTall?x:99;
  wordmark(isTall?x-157:xx,y-196,isTall?1.55:1.62);
  textIn(s.kz,s.ru,xx,y,s.t,{size:isTall?91:106,align:isTall?'center':'left',max:isTall?930:1120,gap:71,ruSize:isTall?31:36});
  const call=isTall?'JUZ40-та көр  /  Открой JUZ40':'ҰБТ-ға дайындық  /  Подготовка к ЕНТ';
  const chipSize=isTall?29:28;
  c.font=`750 ${chipSize}px "Manrope Variable",sans-serif`;
  const chipX=isTall?x-(c.measureText(call).width+40)/2:xx;
  chip(call,chipX,isTall?1425:904,{size:chipSize,bg:'#302d55'});
  frameTicks(74,158,w-148,h-(isTall?439:254),'#b8adff68');
}

function reel(s,time){
  const accents={hook:['#160e42','#5841c6'],photo:['#10213b','#354fa3'],compare:['#211745','#6747a1'],
    appeal:['#241744','#5638aa'],verdict:['#152242','#417c63'],end:['#101337','#4238a6']};
  const [base,glow]=accents[s.id];
  if(s.id==='compare'){
    reelCompare(s,time);
    return;
  }
  background(s.id,base,glow,545,805,'#c9baff12');
  if(s.id==='end'){endPlate(s,time,true);return;}
  wordmark(80,173,1.12);
  label('Математика / ҰБТ',937,215,{align:'right',size:26,color:C.pale});
  const startY=s.id==='verdict'?424:444;
  textIn(s.kz,s.ru,79,startY,s.t,{size:s.id==='verdict'?102:117,step:116,max:904,gap:68,ruSize:35});
  const cy=s.id==='verdict'?1111:1073;
  orbit(512,cy,404,177,time,'#c2b3ff80');
  const entr=ramp(s.t,-.04,.55);
  stageAt(s.id,time,s.t,527+70*(1-entr),cy+55*(1-entr),1010,{
    zoom:1+(s.id==='hook'?.1*Math.exp(-2*s.t):0),turn:s.id==='photo'?.55-.10*s.t:.35,
    swing:(1-entr)*.52,roll:s.id==='appeal'?.14*Math.sin(s.t):0
  });
  if(s.id==='hook'){
    chip('№ 07  /  Алгебра',84,1419,{size:30,bg:'#30276b'});
    frameTicks(120,757,823,615);
  }
  if(s.id==='photo'){
    if(s.t>1.1)chip('✓  Фото тіркелді',83,1422,{size:31,bg:'#222d44'});
    const shutter=.38*Math.exp(-Math.pow((s.t-.26)/.085,2));
    c.fillStyle=`rgba(225,255,197,${shutter})`;c.fillRect(0,0,1080,1920);
    frameTicks(137,727,789,661,C.acid);
  }
  if(s.id==='appeal'){
    const reply=ramp(s.t,.8);
    c.save();c.translate(623+55*(1-reply),1152+55*(1-reply));c.rotate(-.06);c.globalAlpha=reply;
    note(0,0,248,238,true);c.restore();
    chip('Дәлел + фото',84,1324,{size:28,bg:'#363063'});
    score(82,1421,813,s.t,'sent');
  }
  if(s.id==='verdict')score(82,1411,813,s.t);
  line(84,1634,928,1634,'#b7b3dc55',2);
  line(84,1634,84+844*time/film.duration,1634,C.acid,4);
  label('JUZ40  /  Үй тапсырмасы',84,1687,{size:24,color:C.pale,weight:720});
}
function reelCompare(s,time){
  background('contrast','#25226b','#524de4',553,916,'#e8deff24');
  wordmark(80,173,1.12);
  label('Математика / ҰБТ',937,215,{align:'right',size:26,color:C.text});
  textIn(s.kz,s.ru,82,443,s.t,{size:117,step:116,gap:68,max:912,ruSize:35});
  frameTicks(87,781,816,559,'#e3d9ffbb');
  const p=ramp(s.t,0,.8);
  const flash=Math.exp(-16*(time%.5));
  stageAt('compare',time,s.t,503,1039,1100,{turn:.13,zoom:.90+p*.09,roll:(1-p)*-.16});
  comparison(82,1356,823,s.t-.30);
  if(s.t>1){
    const v=ramp(s.t,1);
    c.save();c.globalAlpha=v;
    chip('№ 07  /  Қате',82,1532,{size:28,bg:'#412e57',fg:'#ffd0cb'});
    c.restore();
  }
  line(84,1634,928,1634,'#d3caff77',2);
  line(84,1634,84+844*time/film.duration,1634,C.acid,3+2*flash);
  label('JUZ40  /  Үй тапсырмасы',84,1687,{size:24,color:C.pale});
}

function macroHook(s,time){
  background('macro','#10152f','#292d7b',1150,564,'#b0ade627');
  const p=smooth(time/2);
  c.save();c.translate(1075-p*114,502);c.rotate(-.18+p*.09);
  note(-537,-705,1074,1376);
  c.restore();
  const vignette=c.createLinearGradient(0,0,1350,0);
  vignette.addColorStop(0,'#0d102d');
  vignette.addColorStop(.54,'#0e1233cc');
  vignette.addColorStop(1,'#0e123300');
  c.fillStyle=vignette;c.fillRect(0,0,1920,1080);
  wordmark(89,69,.97);
  label('№ 07',92,708,{size:36,mono:true,color:C.acid});
  textIn(['Бір цифр'], 'Одна цифра',90,846,time,{size:142,ruSize:37,max:800});
  const v=ramp(time,.43,.51);
  c.save();c.globalAlpha=v;frameTicks(747,563,620,221,C.acid,55);c.restore();
}
function launch(s,time){
  if(s.id==='hook'&&time<2){macroHook(s,time);return;}
  const hues={hook:['#100d2a','#4535b2'],photo:['#100d2a','#4350a4'],scan:['#100d2a','#5151c4'],
    compare:['#140e24','#5951aa'],detail:['#110e2c','#4d3ca0'],appeal:['#190e36','#572d9c'],
    review:['#100f22','#343885'],verdict:['#102231','#398361'],end:['#110f2d','#4835a1']};
  background(s.id,...hues[s.id],1425,565,'#b8b1f31f');
  if(s.id==='end'){endPlate(s,time,false);return;}
  wordmark(89,69,.97);
  const plateX=s.id==='verdict'?1466:s.id==='review'?1380:1400;
  const st=s.id==='hook'?s.t-2:s.t;
  const entr=ramp(st,-.09,.65);
  const z=s.id==='hook'?1.07:s.id==='scan'?1.03:s.id==='review'?.87:1;
  orbit(plateX,544,400,195,time,'#d1c8fe8a');
  stageAt(s.id,time,s.t,plateX+(1-entr)*137,535+(1-entr)*85,1080,
    {turn:s.id==='photo'?.80-.13*s.t:.33,zoom:z*(.86+.14*entr)*(1+.045*Math.sin(s.t)),
      roll:(1-entr)*.25,swing:(1-entr)*-.58,part:s.id==='hook'?.15*Math.sin(s.t):0});
  frameTicks(992,150,827,754,'#b8adff75');
  const head=s.id==='hook'?111:s.id==='compare'?96:s.id==='verdict'?91:99;
  textIn(s.kz,s.ru,91,466,st,{size:head,gap:78,ruSize:36,max:s.id==='verdict'?920:906});
  if(s.id==='photo'||s.id==='scan'){
    if(s.id==='photo'||s.t<1.8){
      chip(s.id==='photo'?'✓  Фото тіркелді':'№ 07  /  Тексеріліп жатыр',98,756,{size:27,bg:'#25234a'});
    }else{
      const status=[['Дұрыс',C.acid,'#253938'],['Қате',C.red,'#3a2946'],['Табылмады',C.iris,'#2a2949']];
      let x=98;
      status.forEach(([text,fg,bg],i)=>{
        const p=ramp(s.t,1.8+i*.20);
        c.save();c.globalAlpha=p;c.translate(0,20*(1-p));
        x+=chip(text,x,756,{size:27,fg,bg})+15;c.restore();
      });
    }
  }
  if(s.id==='compare')comparison(996,754,805,s.t-.6);
  if(s.id==='detail'){
    c.save();c.globalAlpha=ramp(s.t,.5);
    const p=ramp(s.t,.5,.75);
    product('detail',1030+(1-p)*110,350+(1-p)*68,.60+.12*p,s.t*2);c.restore();
  }
  if(s.id==='appeal'){
    c.save();c.globalAlpha=ramp(s.t,.5);
    const p=ramp(s.t,.5,.75);
    product('appeal',1019+(1-p)*110,345+(1-p)*68,.60+.15*p,s.t*2);c.restore();
  }
  if(s.id==='review'){
    c.save();c.globalAlpha=ramp(s.t,.7);
    const p=ramp(s.t,.7,.75);
    product('review',1060+(1-p)*120,380+(1-p)*68,.58+.13*p,s.t*1.85);c.restore();
  }
  if(s.id==='verdict')score(1042,744,768,s.t);
  if(s.id==='hook'&&st<.4){
    const v=Math.exp(-16*st);
    c.fillStyle=`rgba(176,155,255,${.29*v})`;c.fillRect(0,0,1920,1080);
  }
  line(90,970,1827,970,'#a4a0cc50',1.5);
  line(90,970,90+1737*time/film.duration,970,C.acid,3);
  label('Үй тапсырмасы  /  ҰБТ',91,1012,{size:24,color:C.pale});
  label('JUZ40',1820,1012,{size:24,color:C.pale,align:'right',mono:true});
}
const guideItems={
  upload:[['Үй тапсырмасын аш','Открой домашнее задание'],['Дәптердегі шешімді тірке','Прикрепи фото решения'],['«Тапсыру» түймесін бас','Нажми «Сдать»']],
  statuses:[['Дұрыс / Қате / Табылмады','Верно / Ошибка / Не найдено'],['№ 07 есепті аш','Открой задачу № 07']],
  detail:[['ЖИ оқыған жолды тап','Найди распознанную строку'],['Түсіндірмені оқы','Изучи объяснение'],['Фото мен жауапты салыстыр','Сравни ответ с фото']],
  appeal:[['Дәлеліңді жаз','Напиши, с чем споришь'],['Шешімнің фотосын тірке','Приложи фото решения'],['Апелляцияны жібер','Отправь апелляцию']],
  review:[['ЖИ түсіндірмесі мен фото','Разбор ИИ и исходное фото'],['Оқушының дәлелі','Довод ученика'],['Шешім және балл','Решение и балл']],
  verdict:[['«Қабылданды»','Принята'],['«Қабылданбады»','Отклонена']],
};
const activeTimes={upload:[0,2.5,5],statuses:[0,2.6],detail:[0,4.7,7.2],appeal:[0,5,8],review:[0,4,7],verdict:[0,4]};
function guide(s,time){
  background('guide','#0b0e24','#302c60',1470,553,'#c4bbff11');
  if(s.id==='end'){endPlate(s,time,false);return;}
  wordmark(84,68,.95);
  label('Үй тапсырмасы  /  ҰБТ',1832,106,{align:'right',color:C.pale,size:27});
  if(s.id==='intro'){
    stageAt('intro',time,s.t,1456,508,1090,{zoom:1.03,turn:.27});
    orbit(1456,539,337,202,time,'#c2b3ff80');
    textIn(s.kz,s.ru,87,450,s.t,{size:97,max:1040});
    chip('Фото  →  ЖИ  →  Апелляция  →  Куратор',91,726,{size:28,bg:'#2b2a4c'});
    frameTicks(1064,190,721,646);
    return;
  }
  const p=ramp(s.t,-.12,.55);
  const step=s.index;
  chip(`${String(step).padStart(2,'0')} / 06`,85,214,{size:27,bg:'#2a2947'});
  textIn(s.kz,null,83,373,s.t,{size:78,step:80,max:565});
  const ry=s.kz.length===1?435:504;
  fittedLine(s.ru,85,ry,547,{size:33,min:24,color:C.pale});
  const active=activeTimes[s.id].findLastIndex(start=>s.t>=start);
  guideItems[s.id].forEach(([kk,ru],i)=>{
    const y=562+i*104,on=i===active;
    const v=ramp(s.t,.18+i*.13,.65);
    c.save();c.globalAlpha=v;
    if(on)rect(84,y-3,537,91,'#252846',16,'#7366b4');
    rect(103,y+20,7,49,on?C.acid:'#5f5d8a',3);
    label(kk,130,y+37,{size:28,weight:800,max:464,color:on?C.acid:C.text});
    label(ru,130,y+69,{size:23,max:460,color:C.pale});
    c.restore();
  });
  c.save();c.globalAlpha=.28+.72*p;
  product(s.id,729+(1-p)*80,165+(1-p)*30,1.04,s.t);
  c.restore();
  for(let i=0;i<6;i++){
    const dx=85+i*294, width=277;
    const scene=film.scenes[i+1];const end=film.scenes[i+2][0];
    const v=clamp((time-scene[0])/(end-scene[0]));
    rect(dx,972,width,5,'#56547b',2);
    rect(dx,972,width*v,5,C.acid,2);
    label(['Тапсыру','Нәтиже','Түсіндірме','Апелляция','Куратор','Хабарлама'][i],dx,1020,
      {size:23,weight:730,color:i+1===step?C.acid:C.pale});
  }
}
function cuts(s){
  if(!s.index)return;
  const {width:w,height:h}=film;
  const v=clamp(s.t/.32);
  if(v===1)return;
  const remain=1-ease(v);
  c.fillStyle=s.id==='verdict'?'#caff75':'#a898ff';
  c.beginPath();
  c.moveTo(w*(1-remain*.21),0);c.lineTo(w,0);c.lineTo(w,h);c.lineTo(w*(1-remain*.37),h);c.closePath();c.fill();
}
function draw(time){
  const s=shotAt(film,time);
  if(drawProduct(mode,s))return;
  if(mode==='reel')reel(s,time);
  if(mode==='launch')launch(s,time);
  if(mode==='guide')guide(s,time);
  cuts(s);
}
let chunks,encoder,encodeError;
window.prepare=async id=>{
  const notebookImage=['student','curator','staff'].includes(id)?await loadFigmaPages():null;
  setup(id,notebookImage);draw(0);
};
window.still=(time)=>{draw(time);return canvas.toDataURL('image/png').split(',')[1];};
window.beginEncode=async()=>{
  const width=film.width,height=film.height;
  for(const acceleration of ['prefer-hardware','no-preference','prefer-software']){
    const config={codec:'avc1.640029',width,height,framerate:fps,bitrate:16500000,
      latencyMode:'realtime',hardwareAcceleration:acceleration,avc:{format:'annexb'}};
    const support=await VideoEncoder.isConfigSupported(config);
    if(!support.supported)continue;
    chunks=[];encodeError=null;
    encoder=new VideoEncoder({
      output(chunk){
        const data=new Uint8Array(chunk.byteLength);chunk.copyTo(data);chunks.push(data);
      },
      error(e){encodeError=String(e);}
    });
    encoder.configure(config);
    return config;
  }
  throw Error('Chrome did not find a local H.264 encoder');
};
window.encodeBatch=async(first,last)=>{
  for(let i=first;i<last;i++){
    draw(i/fps);
    const frame=new VideoFrame(canvas,{timestamp:Math.round(i*1e6/fps),
      duration:Math.round((i+1)*1e6/fps)-Math.round(i*1e6/fps)});
    encoder.encode(frame,{keyFrame:i%(fps*2)===0});
    frame.close();
    while(encoder.encodeQueueSize>7&&!encodeError)await new Promise(resolve=>setTimeout(resolve,1));
    if(encodeError)throw Error(encodeError);
  }
  await encoder.flush();
  if(encodeError)throw Error(encodeError);
  const data=new Uint8Array(chunks.reduce((total,part)=>total+part.byteLength,0));
  let position=0;
  for(const part of chunks){data.set(part,position);position+=part.byteLength;}
  chunks=[];
  return data.toBase64();
};
window.closeEncode=()=>encoder.close();
window.renderReady=true;

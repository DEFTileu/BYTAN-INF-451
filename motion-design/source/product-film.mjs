import {c,clamp,ramp,smooth,rect,label,fittedLine} from './graphics.mjs';
import {figmaImage} from './figma-pages.mjs';
import {audienceFilms,onBeat} from './audience-timeline.mjs';

const neutral='#f5f5f7', ink='#1d1d1f', secondary='#57575d';
const between=(a,b,t)=>a+(b-a)*t;
function header(s,vertical){
  const w=vertical?1080:1920;
  const mark=figmaImage('juz40-logo');
  const mw=vertical?119:106;
  c.drawImage(mark,w/2-mw/2,vertical?98:29,mw,mw*mark.height/mark.width);
  const enter=ramp(s.t,-.12,.40);
  c.save();
  c.translate(0,(1-enter)*12);c.globalAlpha=.64+.36*enter;
  fittedLine(s.kz[0],w/2,vertical?264:154,w-(vertical?144:280),
    {size:vertical?73:73,weight:800,align:'center',color:ink});
  fittedLine(s.ru,w/2,vertical?329:211,w-(vertical?160:270),
    {size:vertical?33:30,weight:580,align:'center',color:secondary});
  c.restore();
}
function arrow(x,y,t,hit){
  const pressing=hit===undefined?0:Math.exp(-Math.pow((t-hit)/.11,2));
  c.save();c.translate(x,y);c.scale(1-pressing*.20,1-pressing*.20);
  c.shadowColor='#0000004d';c.shadowBlur=7;c.shadowOffsetY=2;
  c.beginPath();c.moveTo(0,0);c.lineTo(4,34);c.lineTo(12,26);
  c.lineTo(17,37);c.lineTo(23,34);c.lineTo(18,23);c.lineTo(29,22);
  c.closePath();c.fillStyle='#181b20';c.fill();
  c.shadowBlur=0;c.shadowOffsetY=0;c.strokeStyle='white';c.lineWidth=2.4;c.stroke();
  c.restore();
}
function cursorFor(t,points){
  if(!points?.length||t<points[0][0]-.24)return null;
  let previous=points[0];
  for(const next of points.slice(1)){
    if(t<=next[0]){
      const v=smooth((t-previous[0])/(next[0]-previous[0]));
      return [between(previous[1],next[1],v),between(previous[2],next[2],v)];
    }
    previous=next;
  }
  return previous.slice(1);
}
function spotlight(x,y,w,h,box,strength){
  const [a,b,bw,bh]=box;
  if(strength<.012||a+bw<0||a>w||b+bh<0||b>h)return;
  const pad=12;
  c.beginPath();
  c.rect(x,y,w,h);
  c.roundRect(a-pad,b-pad,bw+pad*2,bh+pad*2,12);
  c.fillStyle=`rgba(20,24,35,${strength*.29})`;
  c.fill('evenodd');
  c.beginPath();
  c.roundRect(a-pad,b-pad,bw+pad*2,bh+pad*2,12);
  c.strokeStyle=`rgba(17,132,251,${strength*.85})`;
  c.lineWidth=3.5;c.stroke();
}
function screen(name,box,t,opt={}){
  const img=figmaImage(name);
  const [x,y,w,h]=box;
  const {view=[0,0,img.width],to=view,move=[.38,1.3],scroll,button,cursor,hit,
    overlay,subjects=[],device=false,cropRadius=device?35:19,appear=0}=opt;
  const buttonCue=button&&hit!==undefined?[hit-.91,hit+.35,button]:null;
  const cue=[...subjects,buttonCue].find(s=>s&&t>=s[0]&&t<=s[1]+.29);
  const accent=cue?smooth((t-cue[0])/.26)*(1-smooth((t-cue[1])/.29)):0;
  const p=smooth((t-move[0])/move[1]);
  const baseW=between(view[2],to[2],p),baseH=baseW*h/w;
  const push=cue&&cue[2][2]<baseW*.85&&cue[2][3]<baseH*.82?accent*.085:0;
  const sw=baseW*(1-push),sh=sw*h/w;
  const xTarget=between(view[0],to[0],p);
  const yTarget=between(view[1],to[1],p);
  const scrolled=scroll?between(yTarget,scroll[2],smooth((t-scroll[0])/scroll[1])):yTarget;
  const centerX=cue?cue[2][0]+cue[2][2]/2:xTarget+baseW/2;
  const centerY=cue?cue[2][1]+cue[2][3]/2:scrolled+baseH/2;
  const sx=clamp(xTarget+clamp((centerX-xTarget)/baseW)*baseW*push,0,Math.max(0,img.width-sw));
  const sy=clamp(scrolled+clamp((centerY-scrolled)/baseH)*baseH*push,0,Math.max(0,img.height-sh));
  const k=w/sw;
  const v=ramp(t,appear-.11,.38);
  if(v<=0)return;
  c.save();
  c.globalAlpha=v;
  c.translate(x+w/2,y+h/2+22*(1-v));c.scale(.987+.013*v,.987+.013*v);
  c.translate(-w/2,-h/2);
  c.shadowColor='#202a3c22';c.shadowBlur=device?43:36;c.shadowOffsetY=device?19:12;
  rect(-2,-2,w+4,h+4,'#ffffff',cropRadius);
  c.shadowBlur=0;c.shadowOffsetY=0;
  c.save();c.beginPath();c.roundRect(0,0,w,h,cropRadius);c.clip();
  c.drawImage(img,sx,sy,sw,Math.min(sh,img.height),0,0,w,Math.min(sh,img.height)*k);
  if(overlay){
    c.save();c.scale(k,k);c.translate(-sx,-sy);overlay(t);c.restore();
  }
  if(cue){
    const [a,b,bw,bh]=cue[2];
    spotlight(0,0,w,h,[(a-sx)*k,(b-sy)*k,bw*k,bh*k],accent);
  }
  if(button&&hit!==undefined){
    const [bx,by,bw,bh]=button, press=Math.exp(-Math.pow((t-hit)/.13,2));
    if(press>.012){
      const a=(bx-sx)*k,b=(by-sy)*k,ww=bw*k,hh=bh*k,shrink=.04*press;
      rect(a,b,ww,hh,'#1e45662a',6);
      c.drawImage(img,bx,by,bw,bh,a+ww*shrink/2,b+hh*shrink/2,ww*(1-shrink),hh*(1-shrink));
      rect(a,b,ww,hh,`rgba(14,36,68,${.11*press})`,6);
    }
  }
  const pt=cursorFor(t,cursor);
  if(pt)arrow((pt[0]-sx)*k,(pt[1]-sy)*k,t,hit);
  c.restore();
  rect(-1,-1,w+2,h+2,null,cropRadius,'#25283b23');
  c.restore();
}
const wide=[119,273,1682,724], phone=[131,410,818,1280];
const answerBox=[166,379,1588,554];
function answer(t){
  if(t>1.8){
    rect(22,80,45,26,'#fdfdfd',3);
    label('2',26,101,{size:16,weight:720,color:'#172236'});
  }
  if(t>3.0){
    const msg='Вторая ветвь решения есть на фото.';
    rect(24,155,705,30,'#fdfdfd',4);
    label(msg.slice(0,Math.round(clamp((t-3)/1.7)*msg.length)),26,176,
      {size:14,weight:610,color:'#182238'});
  }
}
function grade(t,box=answerBox){
  screen('curator-answer',box,t,{
    view:[0,0,768],overlay:answer,
    cursor:[[.20,443,162],[1.8,63,96],[3,371,172],[5.3,355,174],[6.4,569,231]],
    subjects:[[1.05,2.35,[16,71,240,45]],[2.62,5.08,[16,148,736,47]]],
    button:[391,204,360,48],hit:6.4
  });
}
function updatedTotal(t){
  if(t<.6)return;
  rect(1039,190,33,21,'#e6f8eb',4);
  label('42',1056,205,{size:13,color:'#139c56',align:'center'});
}
function student(s){
  const t=s.t;
  if(s.id==='open'){
    screen('student-lesson',[65,564,950,842],t,{
      view:[16,37,1261],to:[309,99,958],move:[.48,1.09]
    });
    screen('student-lesson',[101,1000,878,344],t,{
      appear:1.3,view:[530,131,470],
      cursor:[[1.72,773,258],[2.52,719,273],[3.22,685,290]],button:[572,270,216,39],hit:3.22
    });
  }
  if(s.id==='analysis'){
    screen('student-mobile',phone,t,{
      device:true,view:[0,85,358],to:[0,675,358],move:[.30,2.38],
      subjects:[[2.45,3.25,[34,731,288,125]]],
      cursor:[[2.62,290,1039],[3.52,197,1138],[4.31,188,1154]],
      button:[31,1136,296,39],hit:4.31
    });
  }
  if(s.id==='appeal'){
    screen('student-appeal',phone,t,{
      device:true,view:[0,130,375],to:[0,222,375],move:[.22,.94],
      subjects:[[.82,2.86,[16,392,343,119]],[3.50,4.56,[16,557,343,111]]],
      cursor:[[.25,276,320],[.9,170,442],[3.12,169,460],[4.15,186,610],[6.21,180,710]],
      button:[16,690,343,40],hit:6.21,
      overlay(time){
        if(time>=3.0)return;
        const a='Екінші тармақты дәптердің 3-бетінде';
        const b='жаздым, фотода бар. Тексеріп';
        const d='беріңізші.';
        const n=Math.floor(clamp((time-.92)/1.83)*(a.length+b.length+d.length));
        rect(27,401,318,103,'#fdfdfd',3);
        label(a.slice(0,n),32,424,{size:16,color:'#1c2841'});
        label(b.slice(0,Math.max(0,n-a.length)),32,448,{size:16,color:'#1c2841'});
        label(d.slice(0,Math.max(0,n-a.length-b.length)),32,472,{size:16,color:'#1c2841'});
      }
    });
  }
  if(s.id==='pending'){
    screen('student-mobile',phone,t,{device:true,view:[0,685,358],to:[0,718,358],move:[0,.7],
      overlay(){rect(28,1127,304,67,'#fdfdfd',6);}
    });
    const p=ramp(t,.12,.46);
    screen('student-pending',[154,1430-30*p,772,134],t,{appear:.18});
  }
  if(s.id==='accepted'){
    screen('student-mobile',phone,t,{device:true,view:[0,105,358],to:[0,720,358],move:[.8,1.48],overlay(){rect(303,143,30,20,'#f4f5f6',5);label('2/2',329,157,{size:12,weight:800,color:'#1c2640',align:'right'});}});
    screen('student-accepted',[154,1381,772,197],t,{appear:1.55});
  }
}

function curator(s){
  const t=s.t;
  if(s.id==='inbox'){
    screen('curator-notification',wide,t,{
      view:[0,0,1300],to:[700,0,585],move:[.48,1.72],
      cursor:[[.20,1139,61],[1.25,1201,23],[2.6,1157,105],[4.3,1042,118]],
      button:[872,88,334,71],hit:4.3
    });
  }
  if(s.id==='panel'){
    screen('curator-student',wide,t,{
      view:[0,0,1300],to:[824,342,455],move:[.52,1.75],
      cursor:[[.4,865,275],[2.06,1066,403],[4.15,1101,452]],
      button:[916,429,369,44],hit:4.15
    });
  }
  if(s.id==='inspect'){
    screen('curator-results',[95,274,1069,724],t,{
      view:[0,0,530],to:[0,425,530],move:[.22,2.55],
      subjects:[[2.52,4.2,[10,466,499,144]]],
      cursor:[[.28,412,251],[2.7,287,490],[3.7,177,529],[5.05,115,703]]
    });
    screen('notebook',[1264,271,441,587],t,{
      appear:3.42,view:[0,0,240],to:[14,108,206],move:[4,2.05]
    });
  }
  if(s.id==='claim'){
    screen('curator-results',wide,t,{
      view:[0,709,530],to:[4,843,520],move:[.30,1.65],
      subjects:[[1.7,3.86,[38,942,462,42]]],
      cursor:[[.34,432,788],[2,417,930],[3.75,371,945]]
    });
  }
  if(s.id==='score'){
    grade(t);
    screen('curator-approved',[1051,271,658,185],t,{appear:6.66});
  }
  if(s.id==='done'){
    screen('curator-student',wide,t,{view:[0,0,1300],to:[256,3,895],move:[.30,2],overlay:updatedTotal});
    screen('curator-approved',[556,349,808,227],t,{appear:.35});
    screen('student-accepted',[724,659,472,122],t,{appear:2.78});
  }
}
function staff(s){
  const t=s.t;
  if(s.id==='overview'){
    screen('student-lesson',wide,t,{
      view:[0,0,1300],to:[323,101,680],move:[.58,1.54],
      cursor:[[.8,780,392],[2.2,721,330],[4.02,668,289]],
      button:[572,270,216,39],hit:4.02
    });
  }
  if(s.id==='find'){
    screen('student-results',wide,t,{
      view:[219,15,756],to:[219,740,756],move:[.49,2.62],scroll:[3.34,1.58,914],
      subjects:[[2.55,3.63,[248,811,510,163]]],
      cursor:[[.4,832,207],[2.32,852,842],[3.56,821,1062],[5.34,592,1145]],
      button:[235,1126,722,36],hit:5.34
    });
  }
  if(s.id==='explain'){
    screen('student-results',wide,t,{view:[218,754,756]});
    c.save();c.globalAlpha=.14*ramp(t,.06,.49);rect(119,273,1682,724,'#151721',19);c.restore();
    screen('student-appeal',[704,289,512,699],t,{
      device:true,appear:.32,view:[0,218,375],to:[0,226,375],move:[1.62,2],
      subjects:[[1.25,3.36,[16,392,343,119]]],
      cursor:[[1,250,449],[3.5,201,513],[4.58,186,614],[6.04,183,711]],
      button:[16,690,343,40],hit:6.04
    });
  }
  if(s.id==='decide')grade(t,[233,364,1454,507]);
  if(s.id==='outcomes'){
    screen('curator-student',wide,t,{view:[0,0,1300],to:[115,10,1070],move:[.25,1.25],overlay:updatedTotal});
    screen('curator-approved',[566,399,788,222],t,{appear:.45});
    screen('student-accepted',[460,687,478,124],t,{appear:2.4});
    screen('student-rejected',[982,687,478,124],t,{appear:3.43});
    const v=ramp(t,3.39,.40);
    if(v){
      c.save();c.globalAlpha=v;
      rect(981,825,480,52,'#fdfdfd',12);
      label('Другой возможный исход',1221,858,{size:23,color:secondary,align:'center'});
      c.restore();
    }
  }
}

export function drawProduct(mode,s){
  const role={student,curator,staff}[mode];
  if(!role)return false;
  const vertical=mode==='student';
  rect(0,0,vertical?1080:1920,vertical?1920:1080,neutral);
  const click=audienceFilms[mode].clicks[s.id];
  const actualClick=click===undefined?null:onBeat(s.start+click)-s.start;
  const t=actualClick===null?s.t:s.t<actualClick?s.t*click/actualClick:s.t+click-actualClick;
  role({...s,t});
  header(s,vertical);
  return true;
}

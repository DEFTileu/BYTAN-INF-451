import {c,clamp,ramp,rect,label,line} from './graphics.mjs';

const assets=new Map();
const names=['juz40-logo','notebook','student-lesson','student-mobile','student-results',
  'student-appeal','student-pending','student-accepted','student-rejected','curator-notification','curator-student',
  'curator-results','curator-answer','curator-approved'];
let ready;
export const figmaImage=name=>assets.get(name);
export function loadFigmaPages(){
  ready??=Promise.all(names.map(async name=>{
    const image=new Image();
    image.src=new URL(`../assets/figma/${name}.png`,import.meta.url);
    await image.decode();
    assets.set(name,image);
  })).then(()=>assets.get('notebook'));
  return ready;
}
export function realBrand(x,y,w,t,large=false){
  const asset=assets.get('juz40-logo');
  const p=ramp(t,-.05,.49),h=w*.52;
  c.save();
  c.translate(x,y+(1-p)*16);
  if(large){
    c.translate(w/2,h/2);
    c.rotate(-.12*(1-p));
    c.scale(.87+.13*p,.87+.13*p);
    c.translate(-w/2,-h/2);
  }
  c.shadowColor='#07192335';c.shadowBlur=26;c.shadowOffsetY=8;
  rect(0,0,w,h,'#fdfdfd',large?22:12);
  c.shadowBlur=0;c.shadowOffsetY=0;
  const iw=w*.76,ih=iw*asset.height/asset.width;
  c.drawImage(asset,(w-iw)/2,(h-ih)/2,iw,ih);
  c.restore();
}
function clickPulse(x,y,t,when,accent){
  if(t<when-.8||t>when+.8)return;
  const p=ramp(t,when-.80,.67),after=clamp((t-when)/.68);
  const a=x+(1-p)*95,b=y+(1-p)*68;
  if(t>=when){
    c.beginPath();c.arc(x,y,12+43*after,0,2*Math.PI);
    c.lineWidth=4;c.strokeStyle=accent;
    c.save();c.globalAlpha=1-after;c.stroke();c.restore();
  }
  c.save();c.translate(a,b);
  c.beginPath();c.moveTo(0,0);c.lineTo(5,35);c.lineTo(13,23);c.lineTo(27,19);c.closePath();
  c.fillStyle='#fffdf1';c.fill();c.lineWidth=2;c.strokeStyle='#192339';c.stroke();c.restore();
}
export function page(name,x,y,w,h,t,options={}){
  const img=assets.get(name);
  const {
    sourceX=0, sourceY=0, sourceW=img.width, scrollTo=sourceY, scrollAt=.45, scrollTime=1.65,
    focus, at=1.65, accent='#0088ff', tilt=.07, floating=true, pointer=true, fill, content
  }=options;
  const viewH=sourceW*h/w;
  const p=ramp(t,-.08,.75);
  const scroll=ramp(t,scrollAt,scrollTime);
  const sy=clamp((sourceY+(scrollTo-sourceY)*scroll)/Math.max(1,img.height-viewH))*Math.max(0,img.height-viewH);
  const scale=w/sourceW;
  c.save();c.translate(x+w/2+40*(1-p),y+h/2+40*(1-p));
  if(floating){
    c.rotate((1-p)*tilt);
    c.transform(.93+.07*p,.07*(1-p),-.12*(1-p),.96+.04*p,0,0);
  }
  c.translate(-w/2,-h/2);
  c.shadowColor='#020b1a9a';c.shadowBlur=39;c.shadowOffsetY=20;
  rect(0,0,w,h,fill??'#fdfdfd',18);
  c.shadowBlur=0;c.shadowOffsetY=0;
  c.save();c.beginPath();c.roundRect(0,0,w,h,18);c.clip();
  c.drawImage(img,sourceX,Math.round(sy),sourceW,Math.min(viewH,img.height),0,0,w,Math.min(viewH,img.height)*scale);
  if(content){
    c.save();c.translate(-sourceX*scale,-sy*scale);c.scale(scale,scale);
    content(t);c.restore();
  }
  if(focus){
    const [fx,fy,fw,fh]=focus;
    const a=(fx-sourceX)*scale,b=(fy-sy)*scale,ww=fw*scale,hh=fh*scale;
    const pulse=ramp(t,at-.55,.44);
    if(pulse){
      c.save();c.globalAlpha=pulse;
      c.strokeStyle=accent;c.lineWidth=4;c.beginPath();c.roundRect(a,b,ww,hh,9);c.stroke();
      c.restore();
    }
    if(pointer)clickPulse(a+ww*.75,b+hh*.66,t,at,accent);
  }
  c.restore();
  rect(0,0,w,h,null,18,'#bdd3e568');
  c.restore();
}
export function photoFrame(x,y,w,h,t){
  page('notebook',x,y,w,h,t,{sourceY:0,tilt:-.13});
}
export function reviewerForm(x,y,w,t){
  page('curator-answer',x,y,w,w*268/768,t,{
    focus:[391,205,360,47],at:5.3,
    content(time){
      if(time>1.4)label('2',26,100,{size:17,color:'#1c2842',weight:700});
      if(time>2.8){
        const reply='Вторая ветвь решения есть на фото.';
        rect(24,156,701,31,'#fdfdfd',4);
        label(reply.slice(0,Math.round(ramp(time,2.8,1.4)*reply.length)),26,177,{size:15,color:'#1c2842'});
      }
    }
  });
}
export function branchBadge(text,x,y,t,opt={}){
  const {fill='#fff1d9',accent='#16496a'}=opt;
  const p=ramp(t,.12,.51);
  c.save();c.translate(x+(1-p)*35,y+24*(1-p));c.rotate(-.038);
  c.globalAlpha=p;
  rect(0,0,310,87,fill,11);
  label(text,155,59,{size:40,weight:800,align:'center',mono:true,color:accent,max:282});
  c.restore();
}

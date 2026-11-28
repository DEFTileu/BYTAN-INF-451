import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';

const ink = 0x232267;
const lime = 0xdfff74;
const paper = 0xf9f1d9;

function surface(color, metalness = .1, roughness = .32) {
  return new T.MeshStandardMaterial({color, metalness, roughness});
}

function box(parent, w, h, d, r, material, x=0, y=0, z=0) {
  const mesh = new T.Mesh(new RoundedBoxGeometry(w,h,d,3,r), material);
  mesh.position.set(x,y,z);
  parent.add(mesh);
  return mesh;
}

function stroke(parent, points, radius, material) {
  const curve = new T.CatmullRomCurve3(points.map(p => new T.Vector3(...p)));
  const mesh = new T.Mesh(new T.TubeGeometry(curve, 32, radius, 8, false), material);
  parent.add(mesh);
  return mesh;
}

function tex(w,h,draw) {
  const c = document.createElement('canvas');
  c.width=w; c.height=h;
  draw(c.getContext('2d'), w, h);
  const map = new T.CanvasTexture(c);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=8;
  return map;
}

export function drawPaper(ctx,w,h) {
  ctx.fillStyle='#f7eeda'; ctx.fillRect(0,0,w,h);
  const tone=ctx.createLinearGradient(0,0,w,h);
  tone.addColorStop(0,'#fff8e6'); tone.addColorStop(1,'#d7ceae');
  ctx.fillStyle=tone; ctx.fillRect(0,0,w,h);
  ctx.strokeStyle='#8098ab55';ctx.lineWidth=1;
  ctx.beginPath();
  for(let x=16;x<w;x+=32){ctx.moveTo(x,0);ctx.lineTo(x,h);}
  for(let y=20;y<h;y+=32){ctx.moveTo(0,y);ctx.lineTo(w,y);}
  ctx.stroke();
  ctx.strokeStyle='#dd777a90';ctx.lineWidth=2;
  ctx.beginPath();ctx.moveTo(112,0);ctx.lineTo(112,h);ctx.stroke();
  for(let i=0;i<2400;i++){
    const x=(i*971.27)%w,y=(i*56.81+i*i*.014)%h;
    ctx.fillStyle=i%2?'#3c294610':'#ffffff70';
    ctx.fillRect(x,y,i%4+1,1);
  }
  ctx.save();ctx.translate(155,0);ctx.rotate(-.025);
  ctx.fillStyle='#242f75';ctx.font='italic 39px "JetBrains Mono Variable"';
  ctx.fillText('07 / АЛГЕБРА',0,138);
  ctx.font='italic 78px "JetBrains Mono Variable"';
  ctx.fillText('3x + 6 = 42',0,329);
  ctx.fillText('3x = 36',0,449);
  ctx.fillText('x = 12',0,576);
  ctx.strokeStyle='#292c76';ctx.lineWidth=5;ctx.beginPath();
  ctx.moveTo(0,605);ctx.quadraticCurveTo(165,589,289,599);ctx.stroke();
  ctx.restore();
}

function face(parent,w,h,z,map,materialOptions={}) {
  const mesh=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshStandardMaterial({map,...materialOptions}));
  mesh.position.z=z;
  parent.add(mesh);
  return mesh;
}

export function makeStage(width,height,notebookImage=null) {
  const renderer=new T.WebGLRenderer({alpha:true,antialias:true});
  renderer.setSize(width,height,false);
  renderer.setClearColor(0x000000,0);
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.27;
  const scene=new T.Scene();
  const room=new RoomEnvironment();
  const pmrem=new T.PMREMGenerator(renderer);
  const env=pmrem.fromScene(room,.04);
  scene.environment=env.texture;
  scene.environmentIntensity=.95;
  room.dispose();pmrem.dispose();
  scene.add(new T.HemisphereLight(0xddd8ff,0x283367,1.6));
  for(const [color,intensity,pos] of [
    [0xffecd5,3.5,[2,5,7]], [0xa1a8ff,2,[-4,0,3]], [0xb7ff51,3,[-4,4,-5]]
  ]){
    const light=new T.DirectionalLight(color,intensity);
    light.position.set(...pos);scene.add(light);
  }
  const camera=new T.PerspectiveCamera(33,width/height,.1,90);
  camera.position.z=11;
  const root=new T.Group(); scene.add(root);
  const notebook=new T.Group();root.add(notebook);
  const violet=surface(0x322ad7,.35,.26);
  const dark=surface(0x10102b,.45,.35);
  const green=surface(lime,.16,.26);
  const silver=surface(0xa9a8e4,.78,.18);
  const sheets=surface(paper,.06,.72);
  box(notebook,3.18,4.03,.16,.07,violet,0,0,-.1);
  box(notebook,3.06,3.91,.135,.05,sheets,.03,.02,.04);
  const paperTexture=tex(768,984,notebookImage
    ? (ctx,w,h)=>ctx.drawImage(notebookImage,0,0,w,h)
    : drawPaper);
  const image=face(notebook,3.02,3.86,.114,paperTexture,{roughness:.77});
  image.material.dispose();
  image.material=new T.MeshBasicMaterial({map:image.material.map});
  for(let i=0;i<12;i++){
    const y=1.72-i*.31;
    stroke(notebook,[[-1.41,y,.16],[-1.63,y,.19],[-1.71,y,.05],[-1.63,y,-.13],[-1.43,y,-.15]],.034,silver);
  }
  const scanner=new T.Group();root.add(scanner);
  const scanMat=new T.MeshBasicMaterial({color:0xdfff8b,transparent:true,opacity:.86});
  box(scanner,3.32,.036,.04,.016,scanMat,0,0,.28);
  const beam=new T.Mesh(new T.PlaneGeometry(3.3,.45), new T.MeshBasicMaterial({
    color:0xaaff74,transparent:true,opacity:.20,depthWrite:false,side:T.DoubleSide
  }));
  scanner.add(beam);beam.position.set(0,-.21,.27);

  const symbols=notebookImage?['+π/6','−π/6','✓','+1','+2']:['12','17','✓','+1','+2'];
  const tiles=symbols.map((label,i)=>{
    const g=new T.Group();root.add(g);
    const color=i===1?0xff9d8c:i===2?lime:i===3?0x9e8fff:0xf3edda;
    box(g,1.8,1.57,.25,.115,surface(color,.25,.28));
    const map=tex(384,336,(c,w,h)=>{
      const size=label.length>2?112:208;
      c.fillStyle='#101025';c.font=`800 ${size}px "Manrope Variable",sans-serif`;
      c.textAlign='center'; c.textBaseline='middle';c.fillText(label,w/2,h*.49);
    });
    face(g,1.8,1.575,.13,map,{transparent:true,roughness:.35,depthWrite:false});
    return g;
  });

  const glass=new T.Group();root.add(glass);
  const glassMat=new T.MeshPhysicalMaterial({color:0x7366ff,metalness:.24,roughness:.27,clearcoat:1,
    transparent:true,opacity:.35,side:T.DoubleSide,depthWrite:false});
  box(glass,3.28,3.75,.12,.06,glassMat);
  for(const x of [-1,1])for(const y of [-1,1]){
    stroke(glass,[[1.44*x,1.40*y,.082],[1.44*x,1.62*y,.082],[1.42*x,1.65*y,.082],[1.20*x,1.65*y,.082]],.027,green);
  }

  const pencil=new T.Group();root.add(pencil);
  const barrel=new T.Mesh(new T.CylinderGeometry(.073,.073,3.04,8),violet);
  pencil.add(barrel);
  const nib=new T.Mesh(new T.ConeGeometry(.075,.36,8),sheets);nib.position.y=-1.7;nib.rotation.z=Math.PI;pencil.add(nib);
  const lead=new T.Mesh(new T.ConeGeometry(.032,.12,8),dark);lead.position.y=-1.86;lead.rotation.z=Math.PI;pencil.add(lead);
  box(pencil,.151,.26,.15,.055,green,0,1.55,0);
  const dossier=new T.Group();root.add(dossier);
  const mustard=surface(0xf2b657,.12,.4);
  const folderInk=surface(0x3d281c,.14,.52);
  box(dossier,4.16,2.90,.17,.11,mustard,0,-.09,-.23);
  box(dossier,1.43,.42,.16,.08,mustard,-1.26,1.5,-.23);
  box(dossier,3.60,2.57,.15,.08,sheets,0,.09,-.09);
  face(dossier,1.76,2.24,-.007,image.material.map,{roughness:.72}).position.set(-.64,.10,-.007);
  const flap=new T.Group();flap.position.set(0,-1.66,.08);dossier.add(flap);
  box(flap,4.18,2.62,.18,.10,mustard,0,1.31,0);
  box(flap,1.52,.59,.055,.05,folderInk,.91,1.14,.11);
  face(flap,1.52,.59,.143,tex(384,150,(ctx,w,h)=>{
    ctx.fillStyle='#ffe2ae';ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.font='700 83px "JetBrains Mono Variable"';ctx.fillText('07',w/2,h*.5);
  }),{transparent:true,roughness:.65,depthWrite:false}).position.set(.91,1.14,.143);

  const rings=new T.Group();root.add(rings);
  for(let i=0;i<4;i++){
    const m=new T.Mesh(new T.TorusGeometry(2.55+i*.26,.013+i*.006,8,120,Math.PI*(.85+i*.25)),
      new T.MeshBasicMaterial({color:i%2?0xa2a0ff:0xc5ff6e,transparent:true,opacity:.60-i*.11}));
    m.rotation.set(Math.PI*.13*i,-.23*i,1.2*i);rings.add(m);
  }
  const stars=new T.InstancedMesh(new T.OctahedronGeometry(.048,0),surface(0xacabff,.4,.3),32);
  const dummy=new T.Object3D();
  for(let i=0;i<32;i++){
    const angle=i*2.39996,r=2.0+(i%9)*.22;
    dummy.position.set(Math.cos(angle)*r,Math.sin(angle)*r,(i%5-2)*.6);
    dummy.rotation.set(i*.3,i*.7,i); dummy.scale.setScalar((i%5+2)/3);
    dummy.updateMatrix(); stars.setMatrixAt(i,dummy.matrix);
  }
  root.add(stars);

  return {
    canvas:renderer.domElement,
    draw(kind,time,local,options={}) {
      const {zoom=1,turn=.36,lift=0,swing=0,roll=0,part=0,clean=false,fullScore=false,folderOpen=0}=options;
      const wave=Math.sin(time*1.18),be=Math.exp(-8*(time%.5));
      const useBook=['hook','photo','scan','review','intro','end'].includes(kind);
      notebook.visible=useBook;
      dossier.visible=kind==='dossier';
      dossier.rotation.set(-.26+wave*.11,turn+.32*Math.sin(local*.86),-.17+wave*.14);
      dossier.position.set(0,wave*.14,0);
      flap.rotation.x=folderOpen;
      stars.visible=!clean;rings.visible=!clean;
      scanner.visible=['photo','scan'].includes(kind);
      glass.visible=['scan','appeal','review','intro'].includes(kind);
      pencil.visible=['hook','photo','intro','end'].includes(kind);
      tiles.forEach(g=>{g.visible=false;});
      root.rotation.set(0,swing,roll);
      root.scale.setScalar(zoom);
      camera.position.set(0,.02,11);
      notebook.position.set(kind==='review'?-.94:0,lift+wave*.11,0);
      notebook.rotation.set(-.21+wave*.09,turn+.16*Math.sin(time*.78),-.16+.12*Math.sin(time*.56)+part);
      pencil.position.set(1.92,.25+wave*.18,.49);
      pencil.rotation.set(-.18,.15,-.43+wave*.09);
      glass.position.set(kind==='scan'?.08:1.04,-.1+wave*.12,.45);
      glass.rotation.set(-.19,turn,-.18+wave*.07);
      scanner.position.copy(notebook.position);
      scanner.rotation.copy(notebook.rotation);
      scanner.translateY(1.81-(local%2.3)/2.3*3.62);
      const picked={compare:[0,1],detail:[1],appeal:[0],review:[0,1],verdict:[2,fullScore?4:3],end:[2]}[kind]??[];
      picked.forEach((i,j)=>{
        const g=tiles[i];g.visible=true;
        const x=(j-(picked.length-1)/2)*1.97;
        const entrance=1-Math.pow(1-T.MathUtils.clamp((local-j*.11)/.70,0,1),3);
        g.position.set(x+(kind==='end'?1.31:0)+(1-entrance)*(j?2.2:-2.2),
          .16+Math.sin(time*1.48+j)*.19+(kind==='end'?-.82:0)+(1-entrance)*(j?1.8:-1.5),
          (kind==='review'?1.20:.72)-(1-entrance)*1.8);
        g.rotation.set(wave*.17+j*.12,turn*(j%2?-1:1)+(1-entrance)*(j?1.5:-1.7),j%2?.15:-.14);
        g.scale.setScalar((kind==='end'?.62:1)+be*.045-(1-entrance)*.28);
      });
      rings.rotation.set(.21,.28+wave*.15,-time*.17);
      rings.position.z=-.58;
      stars.rotation.z=time*.12;
      renderer.render(scene,camera);
    }
  };
}

import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

// The calendar is built in local space, with +z pointing out of the paper.
// The binder, individual sheets, floating seal and accents move independently.
export type Face = { title: string; value: string; percent: number; good: boolean; marks?: number };
export function mountCalendar(canvas: HTMLCanvasElement, initial: Face, ready: () => void) {
  const gl = canvas.getContext('webgl2',{ alpha:true, antialias:true, powerPreference:'low-power' });
  if (!gl) return;
  const renderer = new T.WebGLRenderer({ canvas, context:gl, alpha:true, antialias:true });
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(32,1,.1,30);
  const paper = new T.Group(), rig = new T.Group(), seal = new T.Group();
  scene.add(rig);
  rig.add(paper,seal);
  const materials = new Set<T.Material>();
  const geometries = new Set<T.BufferGeometry>();

  function solid(parent:T.Group, shape:T.BufferGeometry, mat:T.Material, x:number,y:number,z:number) {
    const m = new T.Mesh(shape,mat);
    materials.add(mat);
    geometries.add(shape);
    m.position.set(x,y,z);
    parent.add(m);
    return m;
  }
  const enamel = (color:string,gloss=38,specular=0x424260) =>
    new T.MeshPhongMaterial({color,shininess:gloss,specular});
  const ink = enamel('#151743',55,0x19192d);
  const cobalt = enamel('#344df6',58), cornflower = enamel('#7487ff');
  const white = enamel('#fffef6',24,0x181825);
  const lemon = enamel('#d5ff53',48,0x525534);
  const orange = enamel('#ff7036',65);
  const metal = enamel('#afb7e1',96,0xffffff);
  const box = (w:number,h:number,d:number,r:number,mat:T.Material,y:number,z:number) =>
    solid(paper,new RoundedBoxGeometry(w,h,d,4,r),mat,0,y,z);

  box(3.23,2.98,.36,.19,ink,-.05,-.24);
  box(3.22,2.96,.27,.16,cobalt,-.035,-.14);
  for (let i=0;i<4;i++){
    const sheet=box(3.06,2.76,.12,.062,i===3?white:enamel(i%2?'#dae0ff':'#bdc6ed'),-.07+i*.022,.009+i*.075);
    sheet.rotation.z=.01*(i-3);
  }
  box(3.14,.68,.39,.13,cobalt,1.07,.155);
  box(3.08,.035,.06,.012,cornflower,.76,.315);
  // Little inset holes and thick polished steel wire.
  for (const x of [-1.05,-.53,.53,1.05]) {
    solid(paper,new T.SphereGeometry(.134,18,12),ink,x,1.17,.352).scale.z=.24;
    const loop=solid(paper,new T.TorusGeometry(.343,.073,14,44),metal,x,1.42,.074);
    loop.rotation.y=Math.PI/2;
    loop.scale.x=1.18;
  }

  const sheet = document.createElement('canvas');
  sheet.width=768; sheet.height=516;
  const ctx = sheet.getContext('2d')!;
  const texture = new T.CanvasTexture(sheet);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
  solid(paper,new T.PlaneGeometry(2.94,1.974),new T.MeshBasicMaterial({map:texture,transparent:true}),0,-.312,.296);
  function print(face:Face) {
    ctx.clearRect(0,0,768,516);
    const shadow=ctx.createLinearGradient(0,0,0,40);
    shadow.addColorStop(0,'#24254928'); shadow.addColorStop(1,'#24254900');
    ctx.fillStyle=shadow; ctx.fillRect(0,0,768,40);
    ctx.textAlign='center';
    ctx.fillStyle='#4959dc';
    ctx.font='800 44px "Manrope Variable",sans-serif';
    ctx.fillText(face.title.toUpperCase().split('').join(' '),384,104,660);
    ctx.fillStyle='#121733';
    ctx.font='800 240px "Manrope Variable",sans-serif';
    ctx.fillText(face.value,377,348,662);
    ctx.lineWidth=16;
    ctx.lineCap='round';
    for (let i=0;i<20;i++){
      ctx.strokeStyle=i<Math.round(face.percent/5) ? '#4753f8' : '#dde1ef';
      ctx.beginPath();ctx.moveTo(78+i*24,417);ctx.lineTo(78+i*24,443);ctx.stroke();
    }
    texture.needsUpdate=true;
  }

  // Ridged verification token on a separate pivot.
  const coin = solid(seal,new T.CylinderGeometry(.58,.58,.19,64),lemon,0,0,0);
  coin.rotation.x=Math.PI/2;
  const rim=solid(seal,new T.TorusGeometry(.516,.053,12,60),lemon,0,0,.087);
  const strokes = [-1,1].map(side=>solid(seal,new T.CapsuleGeometry(.064,side<0 ? .24 : .47,5,12),ink,0,0,.122));
  function updateSeal(good:boolean){
    rim.material=coin.material=good?lemon:orange;
    strokes[0].position.set(good?-.175:0,good?-.075:.09,.125);
    strokes[1].position.set(good ? .089 : 0,good?-.002:-.22,.125);
    strokes[0].rotation.z=good ? .81 : 0;
    strokes[1].rotation.z=good?-.69:0;
    strokes[1].scale.y=good?1:.24;
  }

  const star = new T.Shape();
  star.moveTo(0,1);
  star.quadraticCurveTo(.11,.11,.85,0);
  star.quadraticCurveTo(.11,-.11,0,-1);
  star.quadraticCurveTo(-.11,-.11,-.85,0);
  star.quadraticCurveTo(-.11,.11,0,1);
  const bevel = new T.ExtrudeGeometry(star,{depth:.14,bevelThickness:.10,bevelSize:.075,bevelSegments:4});
  const spark = solid(rig,bevel,orange,-1.95,.57,.18);spark.scale.setScalar(.35);
  const twinkle = solid(rig,bevel,lemon,1.9,1.03,.06);twinkle.scale.setScalar(.22);
  const dot=solid(rig,new T.SphereGeometry(.112,20,12),cornflower,-1.86,-.81,.67);
  // A tilted orbital plane and three satellites track the progress ring.
  const halo=new T.Group();
  rig.add(halo);
  halo.position.z=-.54;
  halo.rotation.set(1.11,-.23,.32);
  const radius=2.06;
  const ring=solid(halo,new T.TorusGeometry(radius,.018,8,84),
    new T.MeshBasicMaterial({color:'#cafbff',transparent:true,opacity:.56}),0,0,0);
  ring.scale.y=.82;
  const moons=[lemon,orange,enamel('#74f9ff')].map((mat,i)=>
    solid(halo,new T.IcosahedronGeometry(.12+i*.025,1),mat,0,0,0));
  const flecks=Array.from({length:14},(_,i)=>
    solid(rig,new T.BoxGeometry(.06,.135,.035),[lemon,orange,white,cornflower][i%4],0,0,0));
  let burst=1;
  const sun=new T.DirectionalLight(0xfff5ec,2.15); sun.position.set(-3,6,5);
  const edge=new T.DirectionalLight(0xc3ceff,2.35); edge.position.set(3,2,-3);
  const front=new T.DirectionalLight(0xffffff,.85); front.position.set(1,2,5);
  scene.add(new T.HemisphereLight(0xffffff,0xc5baff,1.55),sun,edge,front);

  // Keep the old print on a flexible page while the new face is already visible.
  const copy=sheet.cloneNode(false) as HTMLCanvasElement;
  const oldPrint=new T.CanvasTexture(copy);
  oldPrint.colorSpace=T.SRGBColorSpace;
  const leafMat=new T.MeshBasicMaterial({map:oldPrint,side:T.DoubleSide,transparent:true,depthWrite:false});
  const leaf=solid(paper,new T.PlaneGeometry(2.94,1.974,10,24),leafMat,0,.675,.31);
  leaf.visible=false;
  let turn=1;
  function flip(){
    const ctx=copy.getContext('2d')!;
    ctx.fillStyle='#fffef6';ctx.fillRect(0,0,copy.width,copy.height);ctx.drawImage(sheet,0,0);
    oldPrint.needsUpdate=true;
    turn=0;leaf.visible=true;
  }
  function curl(dt:number){
    if(!leaf.visible) return;
    turn=Math.min(1,turn+dt/.76);
    const pos=leaf.geometry.getAttribute('position'), uv=leaf.geometry.getAttribute('uv');
    const arc=Math.sin(Math.PI*turn);
    for(let i=0;i<pos.count;i++){
      const u=uv.getX(i),v=1-uv.getY(i);
      const angle=2.85*turn*turn+arc*v*(.84+.28*u);
      pos.setXYZ(i,(u-.5)*2.94,-v*1.974*Math.cos(angle),v*1.974*Math.sin(angle));
    }
    pos.needsUpdate=true;
    leafMat.opacity=Math.min(1,(1-turn)*3);
    leaf.visible=turn<1;
  }
  let face=initial, disposed=false, visible=true, first=true, frame=0, previous=0, time=0;
  let drag=0, tilt=0, spin=0, bounce=0, paused=false, velocity=0, goal=0, pitch=0;
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  function paint(ms:number) {
    frame=0;
    if(disposed || !visible || document.hidden) return;
    const moving = !reduce.matches && !paused;
    if(moving && ms-previous<31){ wake();return; }
    const dt=Math.min(.05,(ms-previous)/1000);
    previous=ms;
    if (moving) {time+=dt;curl(dt);}
    const ease=moving?1-Math.exp(-12*dt):1;
    drag+=(goal-drag)*ease;
    tilt+=(pitch-tilt)*ease;
    velocity*=Math.exp(-4*dt);
    if(moving) goal+=velocity*dt;
    spin*=1-ease*.42;
    bounce*=1-ease*.47;
    rig.rotation.set(.115+tilt+Math.sin(time*1.4)*.055, -.31+drag+Math.sin(time*1.12)*.135+spin, -.13+Math.cos(time*.9)*.045);
    rig.position.set(-.055,.055*Math.sin(time*2)-.10+bounce*.10,0);
    paper.rotation.x=-bounce*.37;
    seal.position.set(1.27,-1.06+Math.sin(time*2+.5)*.075,.545);
    seal.rotation.set(-.15,.3+Math.sin(time*1.25)*.21+bounce*Math.PI*2,.07);
    seal.scale.setScalar(1+bounce*.16);
    spark.rotation.set(.16,time*.67,.14); spark.position.y=.62+Math.sin(time*1.6)*.15;
    twinkle.rotation.y=-time*.96;
    dot.position.y=-.81+Math.cos(time*1.8)*.16;
    moons.forEach((moon,i)=>{
      const angle=time*.55+drag+i*Math.PI*2/3+face.percent*.01;
      moon.position.set(radius*Math.cos(angle),radius*.82*Math.sin(angle),0);
      moon.rotation.set(angle,2*angle,0);
    });
    if(moving)burst=Math.min(1,burst+dt);
    flecks.forEach((piece,i)=>{
      piece.visible=moving && burst<1;
      if(!piece.visible)return;
      const a=i*2.4;
      piece.position.set(1.14+Math.cos(a)*burst*2.5,-1+(4.7+Math.sin(a)*2)*burst-5*burst*burst,.8+burst*Math.sin(a));
      piece.rotation.set(a+burst*8,burst*9,a);
      piece.scale.setScalar(1-burst*burst);
    });
    renderer.render(scene,camera);
    if (first) {first=false;ready();}
    if(moving) wake();
  }
  function wake() {
    if(!frame && !disposed && visible && !document.hidden) frame=requestAnimationFrame(paint);
  }
  function resize() {
    const {clientWidth:w,clientHeight:h}=canvas;
    if(!w || !h) return;
    renderer.setPixelRatio(Math.min(2,devicePixelRatio || 1));
    renderer.setSize(w,h,false);
    camera.aspect=w/h;
    camera.position.z=Math.max(7.9,9.2/camera.aspect);
    camera.updateProjectionMatrix();
    wake();
  }
  function reset() {burst=1;leaf.visible=false;spin=bounce=velocity=0;wake();}
  print(face); updateSeal(face.good);
  void document.fonts.ready.then(()=>{if(!disposed){print(face);wake();}});
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  const visibility=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;wake();});
  visibility.observe(canvas);
  document.addEventListener('visibilitychange',wake);
  reduce.addEventListener('change',reset);
  canvas.addEventListener('webglcontextrestored',wake);
  resize();
  return {
    update(next:Face,stop:boolean){
      const changed=face.value!==next.value || face.marks!==next.marks || face.percent!==next.percent || face.title!==next.title || face.good!==next.good;
      if(!stop && !reduce.matches && (next.marks??0)>(face.marks??0) && next.percent>=face.percent)burst=0;
      face=next; paused=stop;
      if(stop || reduce.matches) reset();
      else if (changed) {bounce=1;flip();}
      if (changed) {print(face);updateSeal(face.good);}
      wake();
    },
    rotate(dx:number,dy:number) {
      goal+=dx*.016;pitch=Math.max(-.55,Math.min(.5,pitch+dy*.012));velocity=0;wake();
    },
    release(dx:number,tap:boolean){
      if(tap){if(!paused&&!reduce.matches)burst=0;goal=0;pitch=0;spin=reduce.matches||paused?0:Math.PI*2;}
      else if(!reduce.matches && !paused) velocity=Math.min(7,Math.max(-7,dx*.37));
      wake();
    },
    dispose(){
      disposed=true;
      cancelAnimationFrame(frame);observer.disconnect();visibility.disconnect();
      reduce.removeEventListener('change',reset);
      document.removeEventListener('visibilitychange',wake);
      canvas.removeEventListener('webglcontextrestored',wake);
      materials.forEach(m=>m.dispose());
      geometries.forEach(g=>g.dispose());
      oldPrint.dispose();texture.dispose();renderer.dispose();renderer.forceContextLoss();
    }
  };
}

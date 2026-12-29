import { useEffect, useRef, useState } from 'react';
import { Check, AlertCircle, Pause, Play, Rotate3d } from 'lucide-react';
import type { Face, mountCalendar } from './calendarScene';

type Scene = ReturnType<typeof mountCalendar>;

// Keep the same controls and information on phones with WebGL disabled.
export function DeskCalendar(face:Face) {
  const [paused,setPaused]=useState(()=>localStorage.getItem('attendwise.pause3d')==='1');
  const [ready,setReady]=useState(false);
  const [angle,setAngle]=useState(0);
  const canvas=useRef<HTMLCanvasElement>(null);
  const scene=useRef<Scene>(undefined);
  const latest=useRef({face,paused});
  const pointer=useRef<{id:number;x:number;y:number;dx:number;travel:number}>();
  useEffect(()=>{
    latest.current={face,paused};
    scene.current?.update(face,paused);
  },[face.title,face.value,face.percent,face.good,face.marks,paused]);
  useEffect(()=>{
    let stopped=false;
    const surface=canvas.current!;
    const lost=()=>setReady(false);
    const restored=()=>setReady(!!scene.current);
    surface.addEventListener('webglcontextlost',lost);
    surface.addEventListener('webglcontextrestored',restored);
    void import('./calendarScene').then(({mountCalendar})=>{
      if(stopped) return;
      scene.current=mountCalendar(surface,latest.current.face,()=>setReady(true));
      scene.current?.update(latest.current.face,latest.current.paused);
    }).catch(lost);
    return ()=>{
      stopped=true;
      surface.removeEventListener('webglcontextlost',lost);
      surface.removeEventListener('webglcontextrestored',restored);
      scene.current?.dispose();
    };
  },[]);
  function turn(x:number,y:number) {
    scene.current?.rotate(x,y);
    if(!ready) setAngle(prev=>prev+x*.8);
  }
  function spin() {
    scene.current?.release(0,true);
    setAngle(prev=>paused?0:Math.ceil(prev/360)*360+360);
  }
  return <div className={'model'+(paused?' paused':'')}>
    <button type="button" className="model-hit" aria-label={face.title+' '+face.value+'. Drag or use arrow keys to rotate. Press to spin and reset.'}
      onPointerDown={e=>{
        if(!e.isPrimary || e.button!==0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        pointer.current={id:e.pointerId,x:e.clientX,y:e.clientY,dx:0,travel:0};
      }}
      onPointerMove={e=>{
        const p=pointer.current;
        if(!p || p.id!==e.pointerId) return;
        const dx=e.clientX-p.x,dy=e.clientY-p.y;
        p.travel+=Math.hypot(dx,dy);
        if(p.travel>4) turn(dx,dy);
        p.dx=dx;p.x=e.clientX;p.y=e.clientY;
      }}
      onPointerUp={e=>{
        const p=pointer.current;
        if(!p || p.id!==e.pointerId) return;
        pointer.current=undefined;
        if(p.travel<=4) spin(); else scene.current?.release(p.dx,false);
      }}
      onPointerCancel={()=>{pointer.current=undefined;}}
      onClick={e=>{if(e.detail===0) spin();}}
      onKeyDown={e=>{
        if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
          e.preventDefault(); turn(e.key==='ArrowLeft'?-23:23,0);
        }
      }}>
      <canvas data-renderer={ready?'webgl':'paper'} ref={canvas} aria-hidden="true" style={{opacity:ready?1:0}}/>
      {!ready && <span className="paper-fallback" aria-hidden="true">
        <span className="sheet" style={{transform:'rotateY('+(angle-18)+'deg) rotateZ(-8deg)'}}>
          <span className="spine"/><small>{face.title}</small><b>{face.value}</b>
          <i style={{background:face.good?'#d5ff53':'#ff8854'}}>{face.good?<Check/>:<AlertCircle/>}</i>
        </span>
      </span>}
    </button>
    <span className="drag-hint" aria-hidden="true"><Rotate3d size={16}/>Drag to rotate</span>
    <button type="button" className="pause" aria-label={paused?'Play 3D animation':'Pause 3D animation'}
      onClick={()=>{
        localStorage.setItem('attendwise.pause3d',paused?'0':'1');
        setPaused(!paused);
      }}>{paused?<Play size={15}/>:<Pause size={15}/>}</button>
  </div>;
}

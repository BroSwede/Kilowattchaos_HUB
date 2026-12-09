'use client';

import { useEffect, useRef, useState } from 'react';
import { createField, type View } from './mobile-scene';
import { hive, type Flight, type Settings } from './physics';
import { drawSection } from './section';

export function Field({ settings, flight, shot, initialView='Orbit' }: { settings: Settings; flight: Flight; shot: number; initialView?:View }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<ReturnType<typeof createField> | null>(null);
  const [status,setStatus] = useState<'loading'|'ready'|'still'>('loading');
  const [view,setView] = useState<View>(initialView);
  const canOrbit=view==='Orbit'||view==='Robot'||view==='Hive';
  const [yaw,setYaw] = useState(-0.65);
  const [pitch,setPitch] = useState(0.34);
  const drag = useRef<{ x: number; y:number; yaw: number; pitch:number } | null>(null);
  const time = useRef<{shot: number; start: number}>({shot: 0,start: 0});
  const previousAim=useRef([settings.angle,settings.drive,settings.side]);
  useEffect(()=>{
    const aim=[settings.angle,settings.drive,settings.side];
    if(aim.some((v,i)=>v!==previousAim.current[i]))setView(view=>view==='Robot'?'Orbit':view);
    previousAim.current=aim;
  },[settings.angle,settings.drive,settings.side]);
  const fallback=useRef<HTMLCanvasElement>(null);
  const section=useRef<HTMLCanvasElement>(null);
  const [whole,setWhole]=useState(false);
  useEffect(()=>{
    if(!canvas.current)return;
    const el=canvas.current;
    const lost=()=>setStatus('still');
    el.addEventListener('webglcontextlost',lost);
    try {scene.current=createField(el,()=>setStatus('ready'),lost);}
    catch {lost();}
    return ()=>{el.removeEventListener('webglcontextlost',lost);scene.current?.dispose();scene.current=null;};
  },[]);
  useEffect(()=>{
    if(shot)setView(previous=>previous==='Robot'||previous==='Hive'?'Orbit':previous);
  },[shot]);
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    let frame = 0;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    if (time.current.shot !== shot) time.current = { shot, start: performance.now() };
    const paint = () => {
      cancelAnimationFrame(frame);
      const fraction = shot ? (reduced.matches ? 1 : Math.min(1,(performance.now()-time.current.start)/(1000*flight.seconds))) : null;
      if(section.current)drawSection(section.current,flight,fraction,whole);
      if(status==='ready')scene.current?.render(settings,flight,view,yaw,pitch,fraction);
      if(status==='still' && fallback.current && view!=='Robot' && view!=='Hive') {
        const c=fallback.current,g=c.getContext('2d');
        if(g){
          const w=c.width=c.clientWidth*2,h=c.height=c.clientHeight*2;
          const scale=Math.min((w-40)/96,(h-48)/Math.max(78,flight.peak+5));
          const x=(v:number)=>(w-90*scale)/2+v*scale, z=(v:number)=>h-26-v*scale;
          g.fillStyle='#23322c';g.fillRect(0,0,w,h);g.fillStyle='#9eaf99';g.fillRect(x(settings.drive),z(5),17.8*scale,5*scale);
          g.beginPath();g.moveTo(x(hive.x),z(hive.lip));g.lineTo(x(hive.x+hive.run),z(hive.lip+hive.rise));
          g.lineTo(x(hive.x+hive.run+hive.depth),z(hive.lip+hive.rise-hive.drop));g.lineTo(x(hive.x+hive.depth),z(hive.lip-hive.drop));
          g.fillStyle='#e7b65d';g.fill();g.strokeStyle='#e8f542';g.lineWidth=3;g.beginPath();
          flight.points.forEach((p,i)=>{if(i)g.lineTo(x(p.x),z(p.z));else g.moveTo(x(p.x),z(p.z));});g.stroke();
          const p=flight.points[Math.round((fraction??.52)*(flight.points.length-1))];
          g.fillStyle='#edf64e';g.beginPath();g.arc(x(p.x),z(p.z),1.4*scale,0,Math.PI*2);g.fill();
        }
      }
      if (fraction !== null && fraction < 1) frame=requestAnimationFrame(paint);
    };
    paint();
    const resize = new ResizeObserver(paint);
    resize.observe(element);
    const scheme=matchMedia('(prefers-color-scheme: dark)');
    scheme.addEventListener('change',paint);
    reduced.addEventListener('change',paint);
    return () => { resize.disconnect(); scheme.removeEventListener('change',paint); reduced.removeEventListener('change',paint); cancelAnimationFrame(frame); };
  },[view,yaw,pitch,settings,flight,shot,status,whole]);
  return <div className="sl-field">
    <div className="sl-fieldbar"><h2>{view==='Robot'?'Team 37690':view==='Hive'?'Red hive':'Practice field'}</h2><div className="sl-views" role="group" aria-label="Camera view">
      {(['Orbit','Robot','Hive','Side','Top'] as View[]).map(v=><button type="button" key={v} aria-pressed={v===view} onClick={()=>setView(v)}>{v}</button>)}
    </div></div>
    <div className="sl-camera" data-renderer={status}><canvas ref={canvas} className={canOrbit?'orbit':''} tabIndex={canOrbit?0:undefined}
      aria-label={canOrbit?'Orbit view of the StarterBot and hive. Drag or use arrow keys to rotate and tilt.':view+' view of the StarterBot and hive.'}
      onKeyDown={e=>{
        if(!canOrbit || !['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)) return;
        e.preventDefault();
        if(e.key==='ArrowLeft' || e.key==='ArrowRight') setYaw(v=>v+(e.key==='ArrowLeft'?-0.12:0.12));
        else setPitch(v=>Math.max(0.06,Math.min(1.35,v+(e.key==='ArrowUp'?0.1:-0.1))));
      }}
      onPointerDown={e=>{if(canOrbit){drag.current={x:e.clientX,y:e.clientY,yaw,pitch};e.currentTarget.setPointerCapture(e.pointerId);}}}
      onPointerMove={e=>{
        const start=drag.current;
        if(start){setYaw(start.yaw+(e.clientX-start.x)/150);setPitch(Math.max(0.06,Math.min(1.35,start.pitch+(e.clientY-start.y)/180)));}
      }}
      onPointerUp={()=>{drag.current=null;}} onLostPointerCapture={()=>{drag.current=null;}} />
      {status!=='ready' && (status==='loading' || view==='Robot' || view==='Hive'
        ? <img className="sl-still" alt={view==='Hive'?'The red BIOBUZZ hive':'The Kilowatt Chaos StarterBot'} src={view==='Hive'?'/hub/assets/shot-hive.webp':'/hub/assets/shot-robot.webp'}/>
        : <canvas className="sl-still" ref={fallback} aria-label="Animated side elevation of the current shot"/>)}
    </div>
    <div className="sl-legend"><span>{view==='Robot'?'StarterBot · club CAD':<><i/> Pollen trajectory</>}</span><span>{status==='loading'?'Loading club CAD…':status==='still'?(view==='Robot'||view==='Hive'?'CAD still':'Side elevation'):canOrbit?'Drag to orbit':view==='Side'?'Side elevation':'Overhead alignment'}</span></div>
    <div className="sl-section-film">
      <div className="sl-section-toolbar"><h2>Side cutaway</h2><div role="group" aria-label="Section framing">
        <button type="button" aria-pressed={!whole} onClick={()=>setWhole(false)}>At the hive</button>
        <button type="button" aria-pressed={whole} onClick={()=>setWhole(true)}>Whole path</button>
      </div></div>
      <canvas ref={section} aria-label="Side cross-section showing the low lip, roof, floor and the same airborne pollen ball as the field view."/>
    </div>
  </div>;
}

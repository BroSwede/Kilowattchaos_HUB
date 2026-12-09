'use client';

import { useEffect, useRef, useState } from 'react';
import { drawField, type View } from './draw-field';
import { type Flight, type Settings } from './physics';

export function Field({ settings, flight, shot, initialView='Orbit' }: { settings: Settings; flight: Flight; shot: number; initialView?:View }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [view,setView] = useState<View>(initialView);
  const canOrbit=view==='Orbit'||view==='Robot'||view==='Hive';
  const [yaw,setYaw] = useState(-0.65);
  const [pitch,setPitch] = useState(0.34);
  const drag = useRef<{ x: number; y:number; yaw: number; pitch:number } | null>(null);
  const time = useRef<{shot: number; start: number}>({shot: 0,start: 0});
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
      drawField(element,settings,flight,view,yaw,pitch,fraction);
      if (fraction !== null && fraction < 1) frame=requestAnimationFrame(paint);
    };
    paint();
    const resize = new ResizeObserver(paint);
    resize.observe(element);
    reduced.addEventListener('change',paint);
    return () => { resize.disconnect(); reduced.removeEventListener('change',paint); cancelAnimationFrame(frame); };
  },[view,yaw,pitch,settings,flight,shot]);
  return <div className="sl-field">
    <div className="sl-fieldbar"><h2>{view==='Robot'?'Team 37690':view==='Hive'?'Red hive':'Practice field'}</h2><div className="sl-views" role="group" aria-label="Camera view">
      {(['Orbit','Robot','Hive','Side','Top'] as View[]).map(v=><button type="button" key={v} aria-pressed={v===view} onClick={()=>setView(v)}>{v}</button>)}
    </div></div>
    <canvas ref={canvas} className={canOrbit?'orbit':''} tabIndex={canOrbit?0:undefined}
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
    <div className="sl-legend"><span>{view==='Robot'?'StarterBot · club CAD':<><i/> Pollen trajectory</>}</span><span>{canOrbit?'Drag to orbit':view==='Side'?'Side elevation':'Overhead alignment'}</span></div>
  </div>;
}

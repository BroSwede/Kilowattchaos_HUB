'use client';

import { useEffect, useRef, useState } from 'react';
import { drawField, type View } from './draw-field';
import { type Flight, type Settings } from './physics';

export function Field({ settings, flight, shot }: { settings: Settings; flight: Flight; shot: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [view,setView] = useState<View>('Orbit');
  const [yaw,setYaw] = useState(0.55);
  const drag = useRef<{ x: number; yaw: number } | null>(null);
  const time = useRef<{shot: number; start: number}>({shot: 0,start: 0});
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    let frame = 0;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    if (time.current.shot !== shot) time.current = { shot, start: performance.now() };
    const paint = () => {
      cancelAnimationFrame(frame);
      const fraction = shot ? (reduced.matches ? 1 : Math.min(1,(performance.now()-time.current.start)/(1000*flight.seconds))) : null;
      drawField(element,settings,flight,view,yaw,fraction);
      if (fraction !== null && fraction < 1) frame=requestAnimationFrame(paint);
    };
    paint();
    const resize = new ResizeObserver(paint);
    resize.observe(element);
    reduced.addEventListener('change',paint);
    return () => { resize.disconnect(); reduced.removeEventListener('change',paint); cancelAnimationFrame(frame); };
  },[view,yaw,settings,flight,shot]);
  return <div className="sl-field">
    <div className="sl-fieldbar"><h2>Practice field</h2><div className="sl-views" role="group" aria-label="Camera view">
      {(['Orbit','Side','Top'] as View[]).map(v=><button type="button" key={v} aria-pressed={v===view} onClick={()=>setView(v)}>{v}</button>)}
    </div></div>
    <canvas ref={canvas} className={view==='Orbit'?'orbit':''} tabIndex={view==='Orbit'?0:undefined}
      aria-label={view==='Orbit'?'Orbit view of the StarterBot and hive. Drag horizontally or use the left and right arrow keys to rotate.':view+' view of the StarterBot and hive.'}
      onKeyDown={e=>{if(view==='Orbit' && ['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();setYaw(v=>Math.max(-0.85,Math.min(1.15,v+(e.key==='ArrowLeft'?-0.12:0.12))));}}}
      onPointerDown={e=>{if(view==='Orbit'){drag.current={x:e.clientX,yaw};e.currentTarget.setPointerCapture(e.pointerId);}}}
      onPointerMove={e=>{if(drag.current) setYaw(Math.max(-0.85,Math.min(1.15,drag.current.yaw+(e.clientX-drag.current.x)/150)));}}
      onPointerUp={()=>{drag.current=null;}} onLostPointerCapture={()=>{drag.current=null;}} />
    <div className="sl-legend"><span><i/> Pollen trajectory</span><span>{view==='Orbit'?'Drag to orbit':view==='Side'?'Side elevation':'Overhead alignment'}</span></div>
  </div>;
}

'use client';

import { useEffect, useRef, type RefObject } from 'react';
import { hive, robotDepth, type Flight, type Settings } from './physics';

type Pen = CanvasRenderingContext2D;
type XY = [number, number];
type Paint = (g: Pen, w: number, h: number) => void;
export interface Trial { label: string; flight: Flight; speed: number; angle: number }
export interface SpeedRow { speed: number; flight: Flight }

function usePlot(ref: RefObject<HTMLCanvasElement | null>, paint: Paint) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    function render() {
      if (!el) return;
      const g=el.getContext('2d');
      if (!g) return;
      const w=el.clientWidth, h=el.clientHeight, dpr=Math.min(2,window.devicePixelRatio||1);
      el.width=Math.round(w*dpr); el.height=Math.round(h*dpr);
      g.setTransform(dpr,0,0,dpr,0,0);
      g.font='11px Inter, Arial, sans-serif';
      paint(g,w,h);
    }
    const observer=new ResizeObserver(render);
    observer.observe(el); render();
    return ()=>observer.disconnect();
  },[ref,paint]);
}
function path(g: Pen, points: XY[], color: string, width=1, dash: number[]=[]) {
  g.beginPath(); g.strokeStyle=color; g.lineWidth=width;
  points.forEach(([x,y],i)=>{if (i) g.lineTo(x,y); else g.moveTo(x,y);});
  g.setLineDash(dash); g.stroke(); g.setLineDash([]);
}
function shape(g: Pen, points: XY[], fill: string, stroke: string) {
  path(g,[...points,points[0]],stroke,1.5);
  g.fillStyle=fill; g.fill(); g.stroke();
}
function text(g: Pen, label: string, x: number, y: number, align: CanvasTextAlign='left') {
  g.fillStyle='#465344'; g.textAlign=align; g.fillText(label,x,y);
}
function dot(g: Pen, x: number,y: number,color: string, r=3) {
  g.fillStyle=color; g.beginPath(); g.arc(x,y,r,0,2*Math.PI); g.fill();
}
function sidePlot(g: Pen,w: number,h: number,s: Settings,cases: Trial[]) {
  const scale=Math.min((w-56)/80,(h-40)/82);
  const left=(w-80*scale)/2, ground=h-23;
  const pt=(x:number,z:number):XY=>[left+x*scale,ground-z*scale];
  for(let z=0;z<=80;z+=10) {
    path(g,[pt(0,z),pt(80,z)],'#d1d7ca');
    text(g,String(z),left-6,ground-z*scale+4,'right');
  }
  for(let x=0;x<=80;x+=12) {
    path(g,[pt(x,0),pt(x,80)],'#e0e4db');
    text(g,String(x),left+x*scale,ground+14,'center');
  }
  g.save(); g.beginPath(); g.rect(left,ground-82*scale,80*scale,82*scale); g.clip();
  shape(g,[pt(hive.x,hive.lip),pt(hive.x+hive.depth,hive.lip-hive.drop),
    pt(hive.x+hive.run+hive.depth,hive.lip+hive.rise-hive.drop),pt(hive.x+hive.run,hive.lip+hive.rise)],'#e8cb8c','#815821');
  shape(g,[pt(s.drive,0),pt(s.drive+robotDepth,0),pt(s.drive+robotDepth,4.5),pt(s.drive,4.5)],'#73806b','#324239');
  for(const [i,trial] of cases.entries()){
    if(i===0) continue;
    path(g,trial.flight.points.map(p=>pt(p.x,p.z)),i<=2?'#448da0':'#ab6c35',1.6,i<=2?[5,3]:[1.5,3]);
  }
  path(g,cases[0].flight.points.map(p=>pt(p.x,p.z)),'#263c2a',2.3);
  const origin=cases[0].flight.points[0];
  dot(g,...pt(origin.x,origin.z),'#263c2a');
  g.restore();
  const [peakX,peakY]=pt(hive.x+hive.run,hive.lip+hive.rise);
  text(g,'Upward cell',peakX,peakY-5,'center');
}
function topPlot(g: Pen,w: number,h: number,s: Settings,flight: Flight) {
  const scale=Math.min((w-62)/72,(h-43)/72);
  const left=(w-72*scale)/2, base=h-24;
  const pt=(across:number,forward:number):XY=>[left+(across-24)*scale,base-forward*scale];
  for(let col=2;col<=4;col++) for(let row=1;row<=3;row++) {
    const [x,y]=pt((col-1)*24,row*24);
    g.fillStyle=(col+row)%2?'#e9ece2':'#dce2d4';
    g.fillRect(x,y,24*scale,24*scale);
    text(g,`(${col},${row})`,x+4,y+13);
  }
  path(g,[pt(24,0),pt(96,0)],'#384636',2.5);
  text(g,'Bottom wall',left+36*scale,base+15,'center');
  const mouth:XY[]=[[0,-10],[0,10],[0.55,10],[1,0],[0.55,-10]].map(([u,dy])=>pt(hive.y+dy,hive.x+u*hive.run));
  shape(g,mouth,'#ecd093','#805c29');
  const x=s.side, front=s.drive+robotDepth, exit=flight.points[0].x;
  shape(g,[pt(x-8.9,s.drive),pt(x+8.9,s.drive),pt(x+8.9,front),pt(x-8.9,front)],'#62745c','#314031');
  const half=s.width/2;
  shape(g,[pt(x-half,exit),pt(x+half,exit),pt(x+half,hive.x),pt(x-half,hive.x)],'rgba(145,177,71,0.25)','#769043');
  path(g,[pt(x,exit),pt(x,hive.x)],'#273d28',1.7,[4,3]);
  dot(g,...pt(x,exit),'#e8f542');
  if(flight.entry!==null) {
    const at=hive.x+hive.run*(flight.entry-hive.lip)/hive.rise;
    path(g,[pt(hive.y-flight.room,at),pt(hive.y+flight.room,at)],'#267894',3);
  }
  const [cellX,cellY]=pt(hive.y,hive.x+hive.run);
  text(g,'Hive',cellX,cellY-4,'center');
  const [bodyX,bodyY]=pt(s.side,s.drive+robotDepth/2);
  g.fillStyle='#fff'; g.textAlign='center'; g.fillText('Robot',bodyX,bodyY+4);
}
export function Measurements({s,cases}:{s:Settings;cases:Trial[]}) {
  const side=useRef<HTMLCanvasElement>(null), top=useRef<HTMLCanvasElement>(null);
  usePlot(side,(g,w,h)=>sidePlot(g,w,h,s,cases));
  usePlot(top,(g,w,h)=>topPlot(g,w,h,s,cases[0].flight));
  return <section className="sl-measure" aria-label="Measured field views">
    <figure><figcaption><h2>Side elevation</h2><p>Distance from the wall and height above the tiles, both in inches.</p></figcaption>
      <canvas ref={side} aria-label="Equal-scale side view of the robot, upward cell and five release paths."/>
      <div className="sl-plotkey"><span><i/>Nominal</span><span><i/>Speed limits</span><span><i/>Angle limits</span></div>
    </figure>
    <figure><figcaption><h2>Overhead alignment</h2><p>Each tile is 24 in square. The shaded lane shows sideways spread.</p></figcaption>
      <canvas ref={top} aria-label="Nine field tiles showing the robot footprint, shot lane, and hive opening."/>
      <div className="sl-plotkey">Robot center {s.side.toFixed(2)} in from the left wall · lane {s.width.toFixed(1)} in wide</div>
    </figure>
  </section>;
}
export function HeightChart({rows,cases}:{rows:SpeedRow[];cases:Trial[]}) {
  const chart=useRef<HTMLCanvasElement>(null);
  usePlot(chart,(g,w,h)=>{
    const low=Math.min(80,cases[1].speed), high=Math.max(450,cases[2].speed);
    const x=(v:number)=>40+(v-low)/(high-low)*(w-59);
    const y=(v:number)=>h-30-(v-10)/85*(h-49);
    g.fillStyle='#d9e7b3'; g.fillRect(x(low),y(hive.lip+hive.rise),x(high)-x(low),y(hive.lip)-y(hive.lip+hive.rise));
    for(const z of [20,40,60,80]) {
      path(g,[[x(low),y(z)],[x(high),y(z)]],'#ced6c9');
      text(g,String(z),x(low)-8,y(z)+4,'right');
    }
    for(let v=100;v<high;v+=100){
      path(g,[[x(v),y(10)],[x(v),y(95)]],'#d8ddcf');
      text(g,String(v),x(v),h-13,'center');
    }
    const segments: XY[]=[];
    for(const r of rows) {
      if(r.flight.planeHeight!==null) segments.push([x(r.speed),y(r.flight.planeHeight)]);
      else if(segments.length) {path(g,segments,'#2a462e',2);segments.length=0;}
    }
    path(g,segments,'#2a462e',2);
    for(const idx of [1,2,0]){
      const trial=cases[idx], value=trial.flight.planeHeight;
      if(value!==null) dot(g,x(trial.speed),y(value),idx===0?'#19271b':'#378399',idx===0?4:3);
    }
    text(g,'Height (in)',6,13);
  });
  return <figure className="sl-height"><canvas ref={chart} aria-label="Height at the plane of the opening by exit speed. Numeric results follow in the speed table."/>
    <figcaption>Exit speed (in/s) · Green band spans the opening at 53.5–65.6 in.</figcaption></figure>;
}

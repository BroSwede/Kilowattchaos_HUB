import { plotColors } from './plot-colors';
import { hive, radius, type Flight } from './physics';

// Longitudinal section at the hive center, in the same inches and time samples as the CAD field.
export function drawSection(canvas:HTMLCanvasElement,flight:Flight,fraction:number|null,whole:boolean) {
  const w=canvas.clientWidth,h=canvas.clientHeight,g=canvas.getContext('2d');
  if(!g||!w||!h)return;
  const c=plotColors(canvas);
  const ratio=Math.min(2,window.devicePixelRatio||1);
  if(canvas.width!==Math.round(w*ratio)||canvas.height!==Math.round(h*ratio)){
    canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);
  }
  g.setTransform(ratio,0,0,ratio,0,0);
  g.fillStyle=c.surface;g.fillRect(0,0,w,h);
  const xmin=whole?0:35,xmax=whole?Math.max(90,flight.points.at(-1)!.x):78;
  const zmin=whole?0:40,zmax=whole?Math.max(74,flight.peak+4):73;
  const scale=Math.min((w-38)/(xmax-xmin),(h-22)/(zmax-zmin));
  const x=(u:number)=>(w-(xmax-xmin)*scale)/2+(u-xmin)*scale;
  const z=(v:number)=>h-7-(v-zmin)*scale;
  g.font='12px Inter, Arial, sans-serif';g.textAlign='left';
  for(const level of (whole?[0,24,48,72]:[45,55,65])){
    g.strokeStyle=c.grid;g.lineWidth=1;g.beginPath();g.moveTo(32,z(level));g.lineTo(w-8,z(level));g.stroke();
    g.fillStyle=c.label;g.fillText(level+'″',4,z(level)-2);
  }
  const {x:lip,lip:low,rise,run,drop,depth}=hive;
  g.beginPath();g.moveTo(x(lip),z(low));g.lineTo(x(lip+depth),z(low-drop));
  g.lineTo(x(lip+depth+run),z(low+rise-drop));g.lineTo(x(lip+run),z(low+rise));
  g.fillStyle=c.hive;g.fill();g.strokeStyle=c.edge;g.lineWidth=3;g.stroke();
  g.beginPath();g.moveTo(x(lip),z(low));g.lineTo(x(lip+run),z(low+rise));
  g.setLineDash([3,4]);g.strokeStyle=c.edge;g.lineWidth=1;g.stroke();g.setLineDash([]);
  g.beginPath();flight.points.forEach((p,i)=>{if(i)g.lineTo(x(p.x),z(p.z));else g.moveTo(x(p.x),z(p.z));});
  g.strokeStyle=c.ink;g.lineWidth=2;g.stroke();
  const pos=flight.points[Math.round((fraction??0.60)*(flight.points.length-1))];
  g.beginPath();g.arc(x(pos.x),z(pos.z),Math.max(3,radius*scale),0,2*Math.PI);g.fillStyle=c.ball;g.fill();
  g.strokeStyle=c.edge;g.lineWidth=1.5;g.stroke();
  g.fillStyle=c.ink;g.textAlign='right';g.fillText('Low lip',x(lip)-5,z(low)-5);
  g.textAlign='left';g.fillText('Roof',x(lip+run+depth/2)+4,z(low+rise-drop/2)-5);
  if(!whole)g.fillText('Cell floor',x(lip+depth)-6,z(low-drop)+17);
}

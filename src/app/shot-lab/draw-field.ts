import { drawCad } from './cad';
import { hive, radius, type Flight, type Point, type Settings } from './physics';

export type View = 'Orbit' | 'Robot' | 'Hive' | 'Side' | 'Top';
export function drawField(canvas: HTMLCanvasElement, s: Settings, flight: Flight, view: View, yaw: number, pitch: number, progress: number | null) {
  const ctx = canvas.getContext('2d');
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!ctx || !w || !h) return;
  const g = ctx, dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (canvas.width !== Math.round(w*dpr) || canvas.height !== Math.round(h*dpr)) {
    canvas.width = Math.round(w*dpr); canvas.height = Math.round(h*dpr);
  }
  g.setTransform(dpr,0,0,dpr,0,0);
  g.clearRect(0,0,w,h);
  type XYZ = [number,number,number];
  type XY = [number,number];
  const close = view==='Robot' || view==='Hive';
  const turn = view === 'Orbit' || close ? yaw : 0;
  const tilt = view === 'Orbit' || close ? pitch : view === 'Top' ? Math.PI/2 : 0;
  let scale = Math.min(w/(view === 'Top' ? 108 : 102), h/(view === 'Top' ? 66 : 83));
  let centerX=w/2, groundY=h*(view === 'Top' ? 0.53 : 0.86);
  let focusX=45,focusY=hive.y,focusZ=0;
  if(close) {
    focusX=view==='Robot'?s.drive+8.9:74;
    focusY=view==='Robot'?s.side:hive.y;
    focusZ=view==='Robot'?5.8:43;
    scale=view==='Robot'?Math.min(w/29,h/23):Math.min(w/64,h/74);
    groundY=h*0.5;
  }
  function project([x,y,z]: XYZ): XY {
    x -= focusX; y = focusY-y; z -= focusZ;
    const horizontal = x*Math.cos(turn) + y*Math.sin(turn);
    const depth = y*Math.cos(turn) - x*Math.sin(turn);
    return [centerX + scale*horizontal, groundY - scale*(depth*Math.sin(tilt)+z*Math.cos(tilt))];
  }
  // Widen the camera for long misses so the moving ball remains on screen.
  let left=0, right=w, top=0, bottom=h;
  for(const p of close ? [] : flight.points) {
    const [x,y]=project([p.x,p.y,p.z]);
    left=Math.min(left,x-14); right=Math.max(right,x+14);
    top=Math.min(top,y-15); bottom=Math.max(bottom,y+15);
  }
  const fit=Math.min(w/(right-left),h/(bottom-top));
  centerX=w/2+(centerX-(left+right)/2)*fit;
  groundY=h/2+(groundY-(top+bottom)/2)*fit;
  scale*=fit;
  function line(a: XYZ,b: XYZ,color: string,weight=1) {
    g.strokeStyle=color; g.lineWidth=weight; g.beginPath(); g.moveTo(...project(a)); g.lineTo(...project(b)); g.stroke();
  }
  function polygon(points: XYZ[],fill: string,edge?: string,weight=1) {
    g.beginPath(); points.forEach((p,i)=>{const [x,y]=project(p); if(i)g.lineTo(x,y);else g.moveTo(x,y);}); g.closePath();
    g.fillStyle=fill; g.fill();
    if(edge){g.strokeStyle=edge; g.lineWidth=weight; g.stroke();}
  }
  const floor = '#2a3733', seam = '#46544a';
  const bg = g.createLinearGradient(0,0,0,h);
  bg.addColorStop(0,'#141d1b'); bg.addColorStop(0.68,'#22312c'); bg.addColorStop(1,'#34423a');
  g.fillStyle=bg; g.fillRect(0,0,w,h);
  const wash=g.createRadialGradient(w*0.7,-h*0.14,0,w*0.7,-h*0.14,w*0.75);
  wash.addColorStop(0,'rgba(165,192,168,.35)');wash.addColorStop(1,'rgba(165,192,168,0)');
  g.fillStyle=wash;g.fillRect(0,0,w,h);
  // Field tiles and the two alliance tape marks anchor the robot to a fixed wall.
  const wall = hive.y-72;
  polygon([[-240,wall,0],[240,wall,0],[240,wall+180,0],[-240,wall+180,0]],floor);
  for (let x=-216;x<=240;x+=24) line([x,wall,0],[x,wall+168,0],seam);
  for(let y=wall;y<=wall+168;y+=24) line([-216,y,0],[240,y,0],seam);
  for(const x of [0,24,48,72,96]) for(const y of [wall+48,wall+72,wall+96]){
    line([x-0.7,y,0.1],[x+0.7,y,0.1],'#778476');
    line([x,y-0.7,0.1],[x,y+0.7,0.1],'#778476');
  }
  if(view==='Side'){
    g.font='11px Inter, Arial, sans-serif';
    for(const z of [12,24,36,48,60,72]){
      const [,y]=project([0,hive.y,z]);
      g.strokeStyle='#3c4d43'; g.beginPath(); g.moveTo(44,y); g.lineTo(w-12,y); g.stroke();
      g.fillStyle='#bac9ba'; g.fillText(z+' in',9,y+3);
    }
  }
  polygon([[0,wall+38,0.1],[1,wall+38,0.1],[1,wall+99,0.1],[0,wall+99,0.1]],'#ab7758');
  polygon([[47,wall+33,0.1],[72,wall+33,0.1],[72,wall+34,0.1],[47,wall+34,0.1]],'#778c97');
  function shadow(x:number,y:number,span:number){
    const [px,py]=project([x,y,0]);
    g.save();g.translate(px,py);g.scale(1,Math.max(0.13,Math.sin(tilt)));
    const blur=g.createRadialGradient(0,0,0,0,0,span*scale);
    blur.addColorStop(0,'rgba(4,10,9,.63)');blur.addColorStop(.65,'rgba(4,10,9,.32)');blur.addColorStop(1,'rgba(4,10,9,0)');
    g.fillStyle=blur;g.fillRect(-span*scale,-span*scale,2*span*scale,2*span*scale);g.restore();
  }
  shadow(s.drive+8.9,s.side,16);shadow(72,hive.y,21);
  drawCad(g,project,turn,tilt,s.drive,s.side,view);
  if(view==='Robot' && progress===null)return;
  const xyz = (p: Point): XYZ => [p.x,p.y,p.z];
  const points=flight.points;
  // Plot the centerline projected onto the tiles and the ball's actual flight above it.
  g.setLineDash([3,6]);
  line([points[0].x,points[0].y,0.15],[points.at(-1)!.x,points.at(-1)!.y,0.15],'#8c987b');
  g.setLineDash([]);
  if(view!=='Side' && s.width>0){
    for(const offset of [-s.width/2,s.width/2]){
      const edge=points.map((p):XYZ=>[p.x,p.y+offset,p.z]);
      g.beginPath(); edge.forEach((p,i)=>{const [x,y]=project(p);if(i)g.lineTo(x,y);else g.moveTo(x,y);});
      g.strokeStyle='rgba(210,226,167,0.52)'; g.lineWidth=1; g.setLineDash([2,5]); g.stroke();
    }
    g.setLineDash([]);
  }
  g.beginPath(); points.forEach((p,i)=>{const [x,y]=project(xyz(p));if(i)g.lineTo(x,y);else g.moveTo(x,y);});
  g.strokeStyle='#e8f542'; g.lineWidth=2.3; g.lineJoin='round';
  g.setLineDash(progress === null ? [5,4] : []); g.stroke(); g.setLineDash([]);
  const index=Math.round((progress ?? 0.56)*(points.length-1));
  const [bx,by]=project(xyz(points[index]));
  const r=Math.max(4,radius*scale);
  const ball=g.createRadialGradient(bx-r*0.3,by-r*0.4,r*0.1,bx,by,r);
  ball.addColorStop(0,'#fff9a0'); ball.addColorStop(0.63,'#edee45'); ball.addColorStop(1,'#a4aa1c');
  g.fillStyle=ball; g.beginPath(); g.arc(bx,by,r,0,Math.PI*2); g.fill();
  for(const [u,v] of [[-0.4,-0.23],[0.35,-0.5],[0.18,0.36]]) {
    g.fillStyle='#858922'; g.beginPath(); g.ellipse(bx+u*r,by+v*r,r*0.18,r*0.28,0.5,0,7); g.fill();
  }
  // Callout leaders attach to geometry, so they follow the field camera when it turns.
  function tag(p: XYZ,txt: string,dir: number,dy: number) {
    const [x,y]=project(p);
    g.font='600 10px Inter, Arial, sans-serif';
    const width=g.measureText(txt).width;
    const ex=Math.min(w-width-18,Math.max(12,x+dir*22-(dir<0?width:0)));
    const ey=Math.max(27,Math.min(h-15,y+dy));
    g.strokeStyle='#91a296'; g.lineWidth=1; g.beginPath(); g.moveTo(x,y);g.lineTo(ex+(dir<0?width:0),ey+3);g.stroke();
    g.fillStyle='#deeadc'; g.fillText(txt,ex,ey);
  }
  if(view!=='Robot')tag([hive.x+hive.run,hive.y,hive.lip+hive.rise],'Upward cell',1,-12);
  if(!close)tag([s.drive+2,s.side,4],'StarterBot',-1,24);
}

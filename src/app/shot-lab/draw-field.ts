import { hive, radius, type Flight, type Point, type Settings } from './physics';

export type View = 'Orbit' | 'Side' | 'Top';
export function drawField(canvas: HTMLCanvasElement, s: Settings, flight: Flight, view: View, yaw: number, progress: number | null) {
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
  const turn = view === 'Orbit' ? yaw : 0;
  const tilt = view === 'Orbit' ? 0.34 : view === 'Top' ? Math.PI/2 : 0;
  let scale = Math.min(w/(view === 'Top' ? 108 : 102), h/(view === 'Top' ? 66 : 83));
  let centerX=w/2, groundY=h*(view === 'Top' ? 0.53 : 0.86);
  function project([x,y,z]: XYZ): XY {
    x -= 38; y -= hive.y;
    const horizontal = x*Math.cos(turn) + y*Math.sin(turn);
    const depth = y*Math.cos(turn) - x*Math.sin(turn);
    return [centerX + scale*horizontal, groundY - scale*(depth*Math.sin(tilt)+z*Math.cos(tilt))];
  }
  // Widen the camera for long misses so the moving ball remains on screen.
  let left=0, right=w, top=0, bottom=h;
  for(const p of flight.points) {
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
  function box(x: number,y: number,z: number,dx: number,dy: number,dz: number,colors: string[]) {
    const a: XYZ=[x,y,z], b: XYZ=[x+dx,y,z], c: XYZ=[x+dx,y+dy,z], d: XYZ=[x,y+dy,z];
    const up = ([u,v,q]: XYZ): XYZ => [u,v,q+dz];
    const left = Math.sin(turn) >= 0;
    polygon(left?[a,d,up(d),up(a)]:[b,c,up(c),up(b)],colors[0]);
    polygon([a,b,up(b),up(a)],colors[1]);
    polygon([up(a),up(b),up(c),up(d)],colors[2]);
  }
  const floor = '#2a3733', seam = '#46544a';
  const bg = g.createLinearGradient(0,0,0,h);
  bg.addColorStop(0,'#141d1b'); bg.addColorStop(0.68,'#22312c'); bg.addColorStop(1,'#34423a');
  g.fillStyle=bg; g.fillRect(0,0,w,h);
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
  const graphite = ['#253331','#35443f','#65736b'];
  const steel = ['#48534f','#758078','#b1b8a6'];
  const post = hive.x+13;
  box(post-8,hive.y-12,0.1,16,24,1.6,graphite);
  for (const y of [hive.y+8,hive.y-8]) {
    box(post-1,y-0.6,1.7,2,1.2,48,steel);
    for(let z=3;z<46;z+=3) line([post-0.45,y-0.65,z],[post+0.45,y-0.65,z],'#26352f',1.5);
  }
  for(let z=4;z<44;z+=10) {
    line([post,hive.y-8,z],[post,hive.y+8,z+8],'#718277',1.6);
    line([post,hive.y+8,z],[post,hive.y-8,z+8],'#627066',1.6);
  }
  // Build the five-sided opening and bucket from the same dimensions used for scoring.
  const face: XYZ[] = [[0,-10],[0,10],[0.55,10],[1,0],[0.55,-10]].map(([u,y])=>[hive.x+u*hive.run,hive.y+y,hive.lip+u*hive.rise]);
  const rear: XYZ[] = face.map(([x,y,z])=>[x+hive.depth,y,z-hive.drop]);
  polygon(rear,'#7b5529','#c89952');
  const shell = ['#936529','#6d491f','#c9923d','#e7b256','#a77836'];
  for(let i=0;i<5;i++){
    const j=(i+1)%5;
    polygon([face[i],face[j],rear[j],rear[i]],shell[i],'#f1c378',1);
  }
  polygon(face,'#503b24','#ffdb86',2.3);
  const inner: XYZ[] = face.map(([x,y,z])=>[hive.x+(x-hive.x)*0.78+0.8,hive.y+(y-hive.y)*0.78,hive.lip+(z-hive.lip)*0.78+1.3]);
  polygon(inner,'#302b20','#c2934f',1);
  for(let i=0;i<face.length;i++) line(face[i],inner[i],'#dda34b');
  // Mecanum wheels, perforated chassis rails, launcher plates and flywheel.
  const robotX=s.drive, robotY=s.side-8.9;
  for (const y of [robotY+16,robotY]) for(const x of [robotX+1,robotX+12]) {
    box(x,y,0.2,4.4,2.2,4.5,['#101716','#131b18','#333d38']);
    for(let k=0;k<4;k++) line([x+k,y-0.05,0.7],[x+k+1.3,y-0.05,3.7],'#8a9183',1.4);
  }
  box(robotX,robotY+2,2.3,17.8,13.8,2,steel);
  box(robotX+4,robotY+3,4.3,8,10.5,2,graphite);
  for (const y of [robotY+2,robotY+14]) {
    polygon([[robotX+5,y,4],[robotX+13.3,y,4],[robotX+16.5,y,10.3],[robotX+13.5,y,11]],'#99a58b','#c4ceba');
    line([robotX+7,y,5],[robotX+14.7,y,9.8],'#37473b',2);
  }
  box(robotX+1.4,robotY+1.8,3.8,7,0.6,2.4,['#737e25','#c4d83e','#e8f542']);
  for(let i=0;i<13;i++) line([robotX+1+i*1.2,robotY+1.95,2.8],[robotX+1+i*1.2,robotY+1.95,3.3],'#283730',1.2);

  const xyz = (p: Point): XYZ => [p.x,p.y,p.z];
  const points=flight.points;
  // Plot the centerline projected onto the tiles and the ball's actual flight above it.
  g.setLineDash([3,6]);
  line([points[0].x,points[0].y,0.15],[points.at(-1)!.x,points.at(-1)!.y,0.15],'#8c987b');
  g.setLineDash([]);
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
  tag(face[3],'Upward cell',1,-12);
  tag([robotX+2,s.side,4],'StarterBot',-1,24);
}

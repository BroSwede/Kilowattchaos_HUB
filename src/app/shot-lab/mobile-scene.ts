import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { hive, radius, robotDepth, type Flight, type Point, type Settings } from './physics';

export type View = 'Orbit' | 'Robot' | 'Hive' | 'Side' | 'Top';
type ModelName='bot'|'addons'|'field';
const inch=0.0254;
const fieldPoint=(p:Point)=>new T.Vector3((p.y-72)*inch,p.z*inch,(72-p.x)*inch);
async function mobileModel(name:ModelName) {
  // The single-file player carries the exact gzip bytes from public/hub/play/model.
  const embedded=(globalThis as typeof globalThis & {kwcMobileModels?:Record<ModelName,string>}).kwcMobileModels?.[name];
  let compressed:Blob;
  if(embedded) compressed=new Blob([Uint8Array.from(atob(embedded),c=>c.charCodeAt(0))]);
  else {
    const response=await fetch('/hub/play/model/'+name+'.glb.gz.bin');
    if(!response.ok)throw new Error('Could not load '+name);
    compressed=await response.blob();
  }
  const glb=await new Response(compressed.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return (await new GLTFLoader().parseAsync(glb,'')).scene;
}
function release(root:T.Object3D) {
  const geometries=new Set<T.BufferGeometry>(), materials=new Set<T.Material>();
  root.traverse(obj=>{
    const mesh=obj as T.Mesh;
    if(!mesh.geometry)return;
    geometries.add(mesh.geometry);
    for(const m of [mesh.material].flat())materials.add(m);
  });
  geometries.forEach(g=>g.dispose()); materials.forEach(m=>m.dispose());
}
export function createField(canvas:HTMLCanvasElement, ready:()=>void, failed:()=>void) {
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'low-power'});
  renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.75));
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=0.9;
  const scene=new T.Scene();
  scene.background=new T.Color('#25312e');
  scene.fog=new T.FogExp2('#34433e',0.12);
  const studio=new RoomEnvironment(), env=new T.PMREMGenerator(renderer);
  const lighting=env.fromScene(studio,0.04);
  scene.environment=lighting.texture; env.dispose();studio.dispose();
  scene.add(new T.HemisphereLight(0xf6ffed,0x485746,1.05));
  const sun=new T.DirectionalLight(0xfff0cf,2.1);sun.position.set(1.5,4,2.7);scene.add(sun);
  const rim=new T.DirectionalLight(0xc7e9ff,1.2);rim.position.set(-2,2,-2);scene.add(rim);
  const floor=new T.Mesh(new T.PlaneGeometry(24,24),new T.MeshStandardMaterial({color:'#35443e',roughness:0.9}));
  floor.rotation.x=-Math.PI/2;floor.position.y=-0.004;scene.add(floor);
  const grid=new T.GridHelper(12*24*inch,12,'#687971','#52635c');grid.position.y=-0.002;scene.add(grid);
  const robot=new T.Group(), arena=new T.Group();
  scene.add(robot,arena);
  const shadowCanvas=document.createElement('canvas');shadowCanvas.width=128;shadowCanvas.height=128;
  const brush=shadowCanvas.getContext('2d')!;
  const fade=brush.createRadialGradient(64,64,9,64,64,64);
  fade.addColorStop(0,'rgba(0,0,0,.7)');fade.addColorStop(0.59,'rgba(0,0,0,.41)');fade.addColorStop(1,'rgba(0,0,0,0)');
  brush.fillStyle=fade;brush.fillRect(0,0,128,128);
  const texture=new T.CanvasTexture(shadowCanvas);
  const shadow=new T.Mesh(new T.PlaneGeometry(.80,.80),new T.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false}));
  shadow.rotation.x=-Math.PI/2;shadow.position.y=0.001;robot.add(shadow);
  const curveMat=new T.LineDashedMaterial({color:'#e8f542',dashSize:0.035,gapSize:0.017,depthTest:false});
  const arc=new T.Line(new T.BufferGeometry(),curveMat);arc.renderOrder=4;scene.add(arc);
  const pollen=new T.Mesh(new T.SphereGeometry(radius*inch,24,14),new T.MeshStandardMaterial({color:'#e6fa28',roughness:.58}));
  // Dark recessed marks make the small perforated game ball readable while it moves.
  const holeGeo=new T.CircleGeometry(radius*inch*.17,12),holeMat=new T.MeshBasicMaterial({color:'#535d15'});
  for(let i=0;i<12;i++){
    const y=1-2*(i+0.5)/12,theta=i*2.399963,r=Math.sqrt(1-y*y);
    const direction=new T.Vector3(r*Math.cos(theta),y,r*Math.sin(theta));
    const mark=new T.Mesh(holeGeo,holeMat);mark.position.copy(direction).multiplyScalar(radius*inch*.992);
    mark.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),direction);pollen.add(mark);
  }
  scene.add(pollen);
  const camera=new T.PerspectiveCamera(35,1,0.015,30);
  let disposed=false,previous:Flight|undefined;
  let lastWidth=0,lastHeight=0;
  Promise.allSettled((['bot','addons','field'] as ModelName[]).map(async name=>{
    const model=await mobileModel(name);
    if(disposed){release(model);return;}
    model.traverse(obj=>{
      if(!(obj instanceof T.Mesh))return;
      for(const m of [obj.material].flat())if(m.transparent){m.depthWrite=false;obj.renderOrder=2;}
    });
    if(name==='bot'){
      const box=new T.Box3().setFromObject(model),center=box.getCenter(new T.Vector3());
      model.position.set(-center.x,-box.min.y,-center.z);
    }
    if(name==='field'){const opposite=model.getObjectByName('hive_blue');if(opposite)opposite.visible=false;}
    (name==='field'?arena:robot).add(model);
  })).then(loaded=>{
    if(!disposed){if(loaded.some(r=>r.status==='rejected'))failed();else ready();}
  });
  function render(s:Settings,flight:Flight,view:View,yaw:number,pitch:number,fraction:number|null) {
    const width=canvas.clientWidth,height=canvas.clientHeight;
    if(!width||!height||disposed)return;
    if(width!==lastWidth||height!==lastHeight){
      renderer.setSize(width,height,false);camera.aspect=width/height;
      lastWidth=width;lastHeight=height;
    }
    robot.position.copy(fieldPoint({x:s.drive+robotDepth/2,y:s.side,z:0}));
    if(flight!==previous){
      arc.geometry.dispose();arc.geometry=new T.BufferGeometry().setFromPoints(flight.points.map(fieldPoint));
      arc.computeLineDistances();previous=flight;
    }
    const closeRobot=view==='Robot',closeHive=view==='Hive';
    // In close-up, isolate the selected assembly from other large foreground objects.
    arena.visible=!closeRobot;robot.visible=!closeHive;
    arc.visible=!closeRobot;pollen.visible=!closeRobot;
    const index=Math.round((fraction??0.54)*(flight.points.length-1));
    pollen.position.copy(fieldPoint(flight.points[index]));pollen.rotation.y=(fraction??0)*5;
    let target=fieldPoint({x:47,y:hive.y,z:30}), extent=1.03;
    if(closeRobot){target=robot.position.clone().add(new T.Vector3(0,.15,0));extent=.27;}
    if(closeHive){target=fieldPoint({x:72,y:hive.y,z:48});extent=.69;}
    if(view==='Top'){pitch=Math.PI/2-.001;yaw=0;target=fieldPoint({x:44,y:hive.y,z:2});extent=1.11;}
    if(view==='Side'){pitch=.025;yaw=0;}
    const direction=new T.Vector3(Math.cos(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.sin(yaw)*Math.cos(pitch));
    const right=new T.Vector3(direction.z,0,-direction.x).normalize(),up=direction.clone().cross(right);
    const tangent=Math.tan(T.MathUtils.degToRad(camera.fov/2));
    let distance=extent/tangent;
    function include(point:T.Vector3){
      const rel=point.sub(target);
      distance=Math.max(distance,rel.dot(direction)+1.1*Math.max(Math.abs(rel.dot(right))/camera.aspect,Math.abs(rel.dot(up)))/tangent);
    }
    if(!closeHive){
      for(const x of [-.23,.23])for(const y of [0,.32])for(const z of [-.25,.25])
        include(new T.Vector3(x,y,z).add(robot.position));
    }
    if(!closeRobot){
      for(const x of [-.60,-.05])for(const y of [.78,1.68])for(const z of [-.64,.52])include(new T.Vector3(x,y,z));
      if(!closeHive)for(let i=0;i<flight.points.length;i+=6)include(fieldPoint(flight.points[i]));
    }
    camera.position.copy(target).addScaledVector(direction,distance);
    camera.lookAt(target);camera.updateProjectionMatrix();
    renderer.render(scene,camera);
  }
  return {render,dispose(){disposed=true;release(scene);texture.dispose();lighting.dispose();renderer.dispose();}};
}

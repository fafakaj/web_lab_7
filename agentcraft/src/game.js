import * as T from 'three';
import {B,slots,names,atlasTexture,uvRect,icon,loadImages,imageURL} from './materials.js';
import {SIZE,HEIGHT,get,inside,solid,top,faces,generate,restore,buildWorld,pickMeshes,change} from './world.js';
import {sheep} from './scenery.js';
import {packMaterial,packRenderer} from './makeup.js';
import {drawLogo} from './logo.js';
import {balcony,onStairs} from './balcony.js';
import {buildVillage} from './village.js';
import {createResidents} from './residents.js';
import {marketStalls} from './lab-stations.js';

const $=id=>document.getElementById(id);
const embedded=window.parent!==window&&/^https?:$/.test(location.protocol);
function notifyLab(type,details={}){
 if(embedded)window.parent.postMessage({type:'agentcraft.'+type,...details},location.origin);
}
drawLogo($('logo'));
function start(){
 const renderer=new T.WebGLRenderer({canvas:$('world'),antialias:true,powerPreference:'high-performance'});

 renderer.setPixelRatio(Math.min(devicePixelRatio,1.3,1440/innerWidth));renderer.autoClear=false;
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(69,1,.04,230);
 camera.rotation.order='YXZ';camera.layers.enable(1);
 atlasTexture.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
 const renderWorld=packRenderer(renderer,scene,camera);
 generate();restore();buildWorld(scene);
 const blockHeight=id=>id===B.path?15/16:1;
 function ground(x,z){for(let y=HEIGHT-2;y>=0;y--){const id=get(x,y,z);if(solid(id))return y+blockHeight(id);}return 1;}
 const stalls=embedded?marketStalls(scene,ground):null;
 const village=buildVillage(scene);
 const updateResidents=createResidents(scene,(x,z,currentY)=>{
   const i=Math.floor(x),k=Math.floor(z);
   for(let j=Math.floor(currentY+.5);j>=Math.floor(currentY)-2;j--){
     const id=get(i,j,k);
     if(!solid(id)||solid(get(i,j+1,k))||solid(get(i,j+2,k)))continue;
     const h=j+blockHeight(id);
     if(Math.abs(h-currentY)<=1.05&&!village.blocks(x,h,z)&&!stalls?.blocks(x,h,z))return h;
   }
   return null;
 });
 let labOpen=false,station=null,lastHint=null,adminRole=null;
 const flock=[[77,91,-.6],[79,93,1.2],[76,95,2]].map(([x,z,a])=>sheep(scene,x+.5,ground(x,z),z+.5,a));
 const outlineGeometry=new T.BoxGeometry(1.004,1.004,1.004);
 const outline=new T.LineSegments(new T.EdgesGeometry(outlineGeometry),new T.RawShaderMaterial({
  glslVersion:T.GLSL3,vertexShader:'in vec3 position;uniform mat4 projectionMatrix,modelViewMatrix;void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:'precision highp float;layout(location=0) out vec4 col;layout(location=1) out vec4 mask;void main(){col=vec4(.04,.04,.04,1.);mask=vec4(0.);}'
 }));
 outline.layers.set(1);
 outlineGeometry.dispose();outline.visible=false;scene.add(outline);
 const heldScene=new T.Scene(),heldCamera=new T.PerspectiveCamera(52,1,.01,8);
 const heldGeom=new T.BoxGeometry(1,1,1), heldUV=heldGeom.attributes.uv;
 const heldColors=[];
 for(const [, ,shade] of faces)for(let i=0;i<4;i++)heldColors.push(shade,shade,shade);
 heldGeom.setAttribute('color',new T.Float32BufferAttribute(heldColors,3));
 const held=new T.Mesh(heldGeom,packMaterial('gbuffers_hand',atlasTexture));
 held.rotation.set(.19,-.47,-.17);held.scale.setScalar(.56);heldScene.add(held);
 function resize(){
   renderer.setSize(innerWidth,innerHeight,false);
   for(let c of [camera,heldCamera]){c.aspect=innerWidth/innerHeight;c.updateProjectionMatrix();}
   // Minecraft reserves a short depth interval in front of the world for the held item.
   for(const i of [2,6,10,14])heldCamera.projectionMatrix.elements[i]*=.125;
   held.scale.setScalar(.56*Math.min(1,heldCamera.aspect));
 }
 resize();window.addEventListener('resize',resize);
 let mode='home',returnTo='home',selected=0,labelTimer,elapsed=0,swing=0,bob=0,target=null;
 let yaw=.33,pitch=-.13,vy=0,flying=false,onGround=false,lastJump=-1000,drag=null,mouseFallback=false;
 const keys=new Set(),p=new T.Vector3(),ray=new T.Raycaster();ray.far=6;
 const coarse=matchMedia('(pointer:coarse)').matches,reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
 const saves=embedded?'agentcraft.market.player.v2':'agentcraft.player.v1';
 function spawn(){p.set(54.5,ground(54,91)+.01,91.3);yaw=.055;pitch=.09;vy=0;}
 spawn();
 function collision(x,y,z){
   if(village.blocks(x,y,z)||stalls?.blocks(x,y,z))return true;
   if(x<.31||z<.31||x>SIZE-.31||z>SIZE-.31||y<0||y>HEIGHT+14)return true;
   for(let j=Math.floor(y+.001);j<=Math.floor(y+1.79);j++)
    for(let i=Math.floor(x-.29);i<=Math.floor(x+.29);i++)
     for(let k=Math.floor(z-.29);k<=Math.floor(z+.29);k++){
      const id=get(i,j,k);if(solid(id)&&y+.001<j+blockHeight(id))return true;
     }
   return false;
 }
 function restorePlayer(){try{
   const state=JSON.parse(localStorage.getItem(saves));
   if(state&&[state.x,state.y,state.z,state.yaw,state.pitch].every(Number.isFinite)&&!collision(state.x,state.y,state.z)){
    p.set(state.x,state.y,state.z);yaw=state.yaw;pitch=state.pitch;flying=!!state.flying;
    if(Number.isInteger(state.slot)&&state.slot>=0&&state.slot<9)selected=state.slot;
   }
 }catch{}}
 if(!embedded)restorePlayer();
 function save(){if(embedded&&adminRole!==false)return;try{localStorage.setItem(saves,JSON.stringify({x:p.x,y:p.y,z:p.z,yaw,pitch,flying,slot:selected}));}catch{}}
 window.addEventListener('pagehide',save);
 function label(text){$('itemName').textContent=text;$('itemName').classList.add('show');clearTimeout(labelTimer);labelTimer=setTimeout(()=>$('itemName').classList.remove('show'),1350);}
 function select(i,notify=true){
   selected=(i+9)%9;const id=slots[selected];
   [...$('bar').children].forEach((el,j)=>{el.classList.toggle('selected',j===selected);el.setAttribute('aria-pressed',j===selected);});
   faces.forEach(([n],j)=>{const [a,b,c,d]=uvRect(id,n[1],j);[[a,d],[c,d],[a,b],[c,b]].forEach(([u,v],k)=>heldUV.setXY(4*j+k,u,v));});
   heldUV.needsUpdate=true;if(notify)label(names[id]);
 }
 slots.forEach((id,i)=>{const el=document.createElement('button');el.className='slot';el.title=(i+1)+' · '+names[id];el.setAttribute('aria-label',el.title);el.append(icon(id));el.onclick=()=>select(i);$('bar').append(el);});
 select(selected,false);
 function show(next){
   mode=next;keys.clear();drag=null;target=null;outline.visible=false;
   $('overlay').hidden=mode==='game';$('hud').hidden=mode!=='game';$('brand').hidden=mode!=='home';
   $('overlay').classList.toggle('modal',mode!=='home');
   for(let id of ['home','pause','guide'])$(id).hidden=mode!==id;
   if(next!=='game'){if(document.pointerLockElement)document.exitPointerLock();save();$(next==='home'?'play':next==='pause'?'resume':'back').focus({preventScroll:true});}
 }
 function playerCamera(){camera.position.set(p.x,p.y+1.62,p.z);camera.rotation.set(pitch,yaw,0,'YXZ');}
 function play(){
   if(labOpen)return;
   show('game');playerCamera();select(selected);
   if(!coarse){
     try{const req=$('world').requestPointerLock();req?.catch(()=>{mouseFallback=true;label('Для обзора ведите мышью с зажатой кнопкой');});}
     catch{mouseFallback=true;label('Для обзора ведите мышью с зажатой кнопкой');}
   }
 }
 $('play').onclick=play;$('resume').onclick=play;$('menuKey').onclick=()=>show('pause');$('quit').onclick=()=>show('home');
 function guide(){returnTo=mode;show('guide');}
 $('pauseHelp').onclick=guide;$('help').onclick=guide;$('back').onclick=()=>show(returnTo);
 document.addEventListener('pointerlockchange',()=>{if(document.pointerLockElement)mouseFallback=false;else if(mode==='game'&&!embedded)show('pause');else keys.clear();});
 window.addEventListener('blur',()=>{keys.clear();drag=null;if(mode==='game'&&!embedded)show('pause');});
 function jump(){
   let now=performance.now();
   if(now-lastJump<300){flying=!flying;vy=0;lastJump=-1000;label(flying?'Полёт включён':'Полёт выключен');}
   else{lastJump=now;if(onGround){vy=8;onGround=false;}}
 }
 document.addEventListener('keydown',e=>{
   if(labOpen)return;
   if(embedded&&mode==='game'&&e.code==='KeyE'&&!e.repeat){aim();useStation(true);return;}
   if(embedded&&e.code==='Escape'&&mode==='game'){keys.clear();return;}
   if(e.code==='Escape'){if(mode==='guide')show(returnTo);else if(mode==='game')show('pause');return;}
   if(mode!=='game')return;
   if(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Tab'].includes(e.code))e.preventDefault();
   keys.add(e.code);if(e.repeat)return;
   if(e.code==='Space')jump();if(/^Digit[1-9]$/.test(e.code))select(Number(e.code.slice(5))-1);
 });
 document.addEventListener('keyup',e=>keys.delete(e.code));
 window.addEventListener('wheel',e=>{if(mode==='game'){e.preventDefault();select(selected+Math.sign(e.deltaY));}},{passive:false});
 function look(dx,dy){yaw-=dx*.0023;pitch=T.MathUtils.clamp(pitch-dy*.0023,-1.54,1.54);}
 document.addEventListener('mousemove',e=>{if(mode==='game'&&document.pointerLockElement)look(e.movementX,e.movementY);});
 function nearbyAction(){
  if(adminRole&&stalls.nearJournal(p))return 'journal';
  return stalls?.nearBook(p.x,p.z)?'book':null;
 }
 function aim(){
  camera.updateMatrixWorld();ray.setFromCamera({x:0,y:0},camera);const hit=ray.intersectObjects(pickMeshes(p.x,p.z),false)[0];
  if(stalls){
   const next=stalls.pick(ray,hit?.distance??ray.far);
   station=next;
   const hint=station||nearbyAction();
   if(hint!==lastHint){lastHint=hint;notifyLab('hint',{action:hint});}
   if(station){target=null;outline.visible=false;return;}
  }
  target=null;outline.visible=false;if(!hit)return;
  const n=hit.face.normal,pos=hit.point.clone().addScaledVector(n,-.002).floor();if(!inside(pos.x,pos.y,pos.z))return;
  target={pos,n};outline.position.copy(pos).addScalar(.5);outline.visible=true;
 }
 function act(place){
   if(mode!=='game'||labOpen)return;aim();if(useStation())return;swing=1;if(!target)return;
   const cell=target.pos.clone();if(place)cell.add(target.n).round();
   let {x,y,z}=cell;if(!inside(x,y,z)||y===0)return;
   if(place&&(solid(get(x,y,z))||(p.x+.3>x&&p.x-.3<x+1&&p.z+.3>z&&p.z-.3<z+1&&p.y+1.8>y&&p.y<y+1)))return;
   const saved=change(scene,x,y,z,place?slots[selected]:B.air);

   if(!saved)label('Браузер не смог сохранить изменение');scene.updateMatrixWorld();aim();
 }
 const canvas=$('world');canvas.addEventListener('contextmenu',e=>e.preventDefault());
 function useStation(nearby=false){
  const action=station||(nearby&&nearbyAction());
  if(!action||labOpen)return false;
  notifyLab('action',{action});return true;
 }
 if(embedded)window.addEventListener('message',e=>{
  if(e.origin!==location.origin||e.source!==window.parent||e.data?.type!=='lab.state')return;
  const s=e.data;labOpen=!!s.open;
  if(typeof s.admin==='boolean'&&adminRole!==s.admin){
   adminRole=s.admin;keys.clear();vy=0;flying=false;onGround=false;
   if(adminRole){
    p.set(balcony.x,balcony.y,balcony.z);yaw=balcony.yaw;pitch=balcony.pitch;
   }else{spawn();restorePlayer();}
   playerCamera();aim();
  }
  stalls.update({...s,...s.filters});
  if(labOpen){
   keys.clear();drag=null;station=null;lastHint=null;target=null;outline.visible=false;
   if(document.pointerLockElement)document.exitPointerLock();
   notifyLab('hint',{action:null});
  }
 });
 canvas.addEventListener('pointerdown',e=>{
   if(mode!=='game'||labOpen)return;
   if(embedded&&!document.pointerLockElement&&e.pointerType!=='touch'&&!mouseFallback){play();return;}
   if(document.pointerLockElement){if(e.button===0||e.button===2)act(e.button===2);return;}
   if(e.pointerType==='touch'||mouseFallback||!document.pointerLockElement){
     canvas.setPointerCapture(e.pointerId);drag={id:e.pointerId,x:e.clientX,y:e.clientY,moved:0,button:e.button};
   }
 });
 canvas.addEventListener('pointermove',e=>{if(drag?.id!==e.pointerId)return;let dx=e.clientX-drag.x,dy=e.clientY-drag.y;drag.moved+=Math.abs(dx)+Math.abs(dy);look(dx,dy);drag.x=e.clientX;drag.y=e.clientY;});
 canvas.addEventListener('pointerup',e=>{if(drag?.id===e.pointerId){if(drag.moved<5){if(e.pointerType!=='touch')act(drag.button===2);else if(embedded){aim();useStation();}}drag=null;}});
 canvas.addEventListener('pointercancel',()=>drag=null);
 document.querySelectorAll('[data-move]').forEach(el=>{
  const key=el.dataset.move;el.onpointerdown=e=>{e.preventDefault();el.setPointerCapture(e.pointerId);keys.add(key);if(key==='Space')jump();};el.onlostpointercapture=()=>keys.delete(key);
 });
 document.querySelectorAll('[data-act]').forEach(el=>el.onclick=()=>act(el.dataset.act==='place'));
 function move(dt){
   const f=Number(keys.has('KeyW')||keys.has('ArrowUp'))-Number(keys.has('KeyS')||keys.has('ArrowDown'));
   const s=Number(keys.has('KeyD')||keys.has('ArrowRight'))-Number(keys.has('KeyA')||keys.has('ArrowLeft'));
   const speed=(flying?9:4.7)*dt/Math.max(1,Math.hypot(f,s));
   const dx=(Math.cos(yaw)*s-Math.sin(yaw)*f)*speed,dz=(-Math.cos(yaw)*f-Math.sin(yaw)*s)*speed;
   if(onGround&&(dx||dz)&&collision(p.x+dx,p.y,p.z+dz)){
    const maxSteps=onStairs(p.x+dx,p.z+dz)?7:1;
    for(let n=1;n<=maxSteps;n++){
     const y=p.y+n/16;
     if(!collision(p.x,y,p.z)&&!collision(p.x+dx,y,p.z+dz)){p.y=y;break;}
    }
   }
   if(!collision(p.x+dx,p.y,p.z))p.x+=dx;if(!collision(p.x,p.y,p.z+dz))p.z+=dz;
   const wet=get(Math.floor(p.x),Math.floor(p.y+.7),Math.floor(p.z))===B.water;
   if(flying)vy=(Number(keys.has('Space'))-Number(keys.has('ShiftLeft')||keys.has('ShiftRight')))*7;
   else if(wet)vy=keys.has('Space')?3.2:Math.max(-2,vy-6*dt);
   else vy=Math.max(-28,vy-22*dt);
   const dy=vy*dt;
   if(!collision(p.x,p.y+dy,p.z)){p.y+=dy;onGround=false;}
   else{if(dy<0){p.y=Math.floor((p.y+.001)*16)/16;onGround=true;}vy=0;}
   if((f||s)&&onGround)bob+=dt*9;
 }
 let last=performance.now(),aimClock=0;
 function frame(now){
   requestAnimationFrame(frame);const frameDt=Math.min(.20,(now-last)/1000),dt=Math.min(.05,frameDt);last=now;elapsed+=dt;
   if(labOpen)return;
   if(mode==='game'){
    for(let k=0;k<3;k++)move(dt/3);
    playerCamera();aimClock+=dt;if(aimClock>.045){aim();aimClock=0;}
   }else if(mode==='home'||(mode==='guide'&&returnTo==='home')){
    const turn=reduced?0:Math.sin(elapsed*.055);
    camera.position.set(67+turn*2.7,29.3,96);camera.lookAt(69+turn*1.6,20.8,53);
   }
   village.update(frameDt);
   updateResidents(frameDt,camera);
   const underwater=get(Math.floor(camera.position.x),Math.floor(camera.position.y),Math.floor(camera.position.z))===B.water;

   camera.userData.frameTime=now;
   flock.forEach((o,i)=>{if(!reduced)o.rotation.y=[-.6,1.2,2][i]+Math.sin(elapsed*.42+i)*.12;});

   if(mode==='game'){
    swing=Math.max(0,swing-dt*4.5);
    const arc=Math.sin(swing*Math.PI);held.position.set(heldCamera.aspect*.50-.16*arc,-.47+.013*Math.sin(bob)-.07*arc,-1.43+.06*arc);
    held.rotation.x=.19-.6*arc;
   }
   renderWorld(mode==='game'?heldScene:null,heldCamera,reduced?0:elapsed,dt,underwater);
 }
 $('play').textContent='Играть';$('play').disabled=false;
 if(embedded){
  $('quit').hidden=true;$('menuKey').hidden=true;
  show('game');playerCamera();scene.updateMatrixWorld(true);
 }
 frame(performance.now());
 notifyLab('ready');
}
loadImages().then(()=>{for(const key of ['hotbar','hotbar_selection','crosshair'])document.documentElement.style.setProperty('--'+key,'url('+imageURL(key)+')');start();}).catch(err=>{console.error(err);$('play').textContent='Не удалось загрузить игру';notifyLab('error');});


import * as T from 'three';
import {B,atlasTexture,loadImages,imageURL} from './materials.js';
import {SIZE,HEIGHT,get,solid,generate,buildWorld,pickMeshes} from './world.js';
import {sheep} from './scenery.js';
import {createHeldBook} from './held-book.js';
import {packRenderer} from './makeup.js';
import {createArrival} from './arrival.js';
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

 renderer.autoClear=false;
 let renderScale=1,frameSamples=0,sampleTime=0;
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(69,1,.04,230);
 camera.rotation.order='YXZ';camera.layers.enable(1);
 atlasTexture.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
 const renderWorld=packRenderer(renderer,scene,camera);
 generate();buildWorld(scene);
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
 const heldScene=new T.Scene(),heldCamera=new T.PerspectiveCamera(52,1,.01,8);
 const held=createHeldBook();heldScene.add(held);
 function resize(){
   renderer.setPixelRatio(renderScale*Math.min(devicePixelRatio,1.3,1440/innerWidth));
   renderer.setSize(innerWidth,innerHeight,false);
   for(let c of [camera,heldCamera]){c.aspect=innerWidth/innerHeight;c.updateProjectionMatrix();}
   // Minecraft reserves a short depth interval in front of the world for the held item.
   for(const i of [2,6,10,14])heldCamera.projectionMatrix.elements[i]*=.125;
   held.scale.setScalar(.54*Math.min(1,heldCamera.aspect));
 }
 resize();window.addEventListener('resize',resize);
 let mode='home',returnTo='home',labelTimer,elapsed=0,swing=0,bob=0;
 let yaw=.33,pitch=-.13,vy=0,onGround=false,drag=null,mouseFallback=false,lockRequested=false;
 const canvas=$('world');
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
   if(!state||state.flying||![state.x,state.y,state.z,state.yaw,state.pitch].every(Number.isFinite))return;
   const {x,y,z}=state;
   if(collision(x,y,z)||!collision(x,y-.15,z))return;
   p.set(x,y,z);yaw=state.yaw;pitch=T.MathUtils.clamp(state.pitch,-1.54,1.54);return true;
 }catch{}}
 const restoredStandalone=!embedded&&restorePlayer();
 function save(){if(embedded&&adminRole!==false)return;try{localStorage.setItem(saves,JSON.stringify({x:p.x,y:p.y,z:p.z,yaw,pitch}));}catch{}}
 window.addEventListener('pagehide',save);
 function label(text){$('itemName').textContent=text;$('itemName').classList.add('show');clearTimeout(labelTimer);labelTimer=setTimeout(()=>$('itemName').classList.remove('show'),1350);}
 function show(next){
   mode=next;clearInput();
   $('overlay').hidden=mode==='game';$('hud').hidden=mode!=='game';$('brand').hidden=mode!=='home';
   $('overlay').classList.toggle('modal',mode!=='home');
   for(let id of ['home','pause','guide'])$(id).hidden=mode!==id;
   if(next!=='game'){if(document.pointerLockElement)document.exitPointerLock();save();$(next==='home'?'play':next==='pause'?'resume':'back').focus({preventScroll:true});}
 }
 function playerCamera(){camera.position.set(p.x,p.y+1.62,p.z);camera.rotation.set(pitch,yaw,0,'YXZ');}
 const arrival=createArrival(camera,focus=>{
   show('game');vy=0;onGround=false;playerCamera();lookHint();
   if(focus&&!labOpen&&!document.hidden)canvas.focus({preventScroll:true});
 });
 function beginArrival(admin,restored){
   clearInput();playerCamera();
   if(labOpen||!arrival.start(admin,restored))return false;
   mode='intro';$('hud').hidden=true;$('overlay').hidden=true;lockRequested=false;
   if(document.pointerLockElement===canvas)document.exitPointerLock();
   return true;
 }
 function clearInput(){
   keys.clear();const previous=drag;drag=null;
   if(previous&&canvas.hasPointerCapture(previous.id))canvas.releasePointerCapture(previous.id);
 }
 function lookHint(){
   const hint=$('resumeLook');
   hint.hidden=coarse||labOpen||mode!=='game'||document.pointerLockElement===canvas;
   hint.textContent=mouseFallback?'Для обзора ведите мышью с зажатой левой кнопкой':'Щёлкните по миру для обзора';
 }
 function lockFailed(){if(lockRequested){lockRequested=false;mouseFallback=true;lookHint();}}
 function acquire(){
   canvas.focus({preventScroll:true});
   if(coarse||mouseFallback||lockRequested||document.pointerLockElement===canvas)return;
   lockRequested=true;
   try{canvas.requestPointerLock()?.catch(lockFailed);}catch{lockFailed();}
 }
 function play(){if(!labOpen){show('game');playerCamera();if(!embedded&&beginArrival(false,restoredStandalone))return;acquire();lookHint();}}
 $('play').onclick=play;$('resume').onclick=play;$('menuKey').onclick=()=>show('pause');$('quit').onclick=()=>show('home');
 function guide(){returnTo=mode;show('guide');}
 $('pauseHelp').onclick=guide;$('help').onclick=guide;$('back').onclick=()=>show(returnTo);
 document.addEventListener('pointerlockerror',lockFailed);
 document.addEventListener('pointerlockchange',()=>{
   lockRequested=false;
   if(document.pointerLockElement===canvas){
     mouseFallback=false;if(labOpen||mode!=='game')document.exitPointerLock();
   }else{clearInput();if(mode==='game'&&!embedded)show('pause');}
   lookHint();
 });
 function loseFocus(){clearInput();if(mode==='game'&&!embedded)show('pause');}
 window.addEventListener('blur',loseFocus);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)loseFocus();});
 function jump(){if(onGround){vy=8;onGround=false;}}
 const walkingKeys=new Set(['KeyW','KeyS','KeyA','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space']);
 document.addEventListener('keydown',e=>{
   if(labOpen||e.defaultPrevented||e.metaKey||e.ctrlKey||e.altKey)return;
   if(e.code==='Escape'){clearInput();if(mode==='guide')show(returnTo);else if(mode==='game')show('pause');else if(mode==='pause'){show('game');playerCamera();canvas.focus();lookHint();}return;}
   if(mode!=='game'||e.target.closest?.('button,input,textarea,select,[contenteditable=true]'))return;
   if(e.code==='KeyE'||e.code==='KeyB'||e.code==='Digit1'){
     e.preventDefault();if(!e.repeat){if(e.code==='KeyE'){aim();useStation();}else openBook();}return;
   }
   if(!walkingKeys.has(e.code))return;
   e.preventDefault();keys.add(e.code);if(e.code==='Space'&&!e.repeat)jump();
 });
 document.addEventListener('keyup',e=>keys.delete(e.code));
 function look(dx,dy){yaw-=dx*.0023;pitch=T.MathUtils.clamp(pitch-dy*.0023,-1.54,1.54);}
 document.addEventListener('mousemove',e=>{if(mode==='game'&&!labOpen&&document.pointerLockElement===canvas)look(e.movementX,e.movementY);});
 function aimedAt(x=0,y=0){
   if(!stalls)return null;
   camera.updateMatrixWorld();ray.setFromCamera({x,y},camera);
   const hit=ray.intersectObjects(pickMeshes(p.x,p.z),false)[0];
   return stalls.pick(ray,hit?.distance??ray.far);
 }
 function actionHere(){return station||(adminRole&&stalls?.nearJournal(p)?'journal':null);}
 function aim(){
   station=aimedAt();const hint=actionHere();
   if(hint!==lastHint){lastHint=hint;notifyLab('hint',{action:hint});}
 }
 function activate(action){
   if(mode!=='game'||labOpen||!action)return;
   if(!embedded){if(action==='book')label('Барахолка доступна на странице лабораторной /rag');return;}
   if(!['price','recent','reset'].includes(action))clearInput();
   swing=1;notifyLab('action',{action});
 }
 function openBook(){activate('book');}
 function useStation(){activate(actionHere());}
 $('bookSlot').onclick=openBook;
 if(embedded)window.addEventListener('message',e=>{
   if(e.origin!==location.origin||e.source!==window.parent||e.data?.type!=='lab.state')return;
   const s=e.data,wasOpen=labOpen;labOpen=!!s.open;
   if(typeof s.admin==='boolean'&&adminRole!==s.admin){
     arrival.stop(false);adminRole=s.admin;clearInput();vy=0;onGround=false;let restored=false;
     if(adminRole){p.set(balcony.x,balcony.y,balcony.z);yaw=balcony.yaw;pitch=balcony.pitch;}
     else{spawn();restored=restorePlayer();}
     canvas.style.visibility='';
     if(!beginArrival(adminRole,restored)&&!labOpen){
       aim();
       if(!document.hidden)canvas.focus({preventScroll:true});
     }
   }
   stalls.update({...s,...s.filters});
   if(labOpen&&!wasOpen){
     arrival.stop(false);clearInput();lockRequested=false;station=null;lastHint=null;
     if(document.pointerLockElement===canvas)document.exitPointerLock();
     notifyLab('hint',{action:null});
   }
   if(wasOpen&&!labOpen){clearInput();if(s.restoreWorldFocus&&!document.hidden)canvas.focus({preventScroll:true});aim();}
   lookHint();
 });
 canvas.addEventListener('contextmenu',e=>e.preventDefault());
 canvas.addEventListener('pointerdown',e=>{
   if(mode!=='game'||labOpen||drag)return;
   if(e.button===2){e.preventDefault();openBook();return;}if(e.button!==0)return;
   canvas.focus({preventScroll:true});
   if(document.pointerLockElement===canvas){aim();useStation();return;}
   if(e.pointerType==='mouse'&&!mouseFallback&&!coarse){acquire();return;}
   canvas.setPointerCapture(e.pointerId);drag={id:e.pointerId,x:e.clientX,y:e.clientY,moved:0};
 });
 canvas.addEventListener('pointermove',e=>{
   if(drag?.id!==e.pointerId||labOpen)return;
   const dx=e.clientX-drag.x,dy=e.clientY-drag.y;drag.moved+=Math.abs(dx)+Math.abs(dy);
   look(dx,dy);drag.x=e.clientX;drag.y=e.clientY;
 });
 canvas.addEventListener('pointerup',e=>{
   if(drag?.id!==e.pointerId)return;const tap=drag.moved<7;drag=null;if(!tap||labOpen)return;
   const r=canvas.getBoundingClientRect();
   const hit=aimedAt((e.clientX-r.left)*2/r.width-1,1-(e.clientY-r.top)*2/r.height);
   if(hit)activate(hit);else if(e.pointerType==='touch')openBook();
 });
 for(const event of ['pointercancel','lostpointercapture'])canvas.addEventListener(event,e=>{if(drag?.id===e.pointerId)drag=null;});
 document.querySelectorAll('[data-move]').forEach(el=>{
   const key=el.dataset.move;
   el.onpointerdown=e=>{if(mode!=='game'||labOpen)return;e.preventDefault();el.setPointerCapture(e.pointerId);keys.add(key);if(key==='Space')jump();};
   el.onlostpointercapture=el.onpointercancel=el.onpointerup=()=>keys.delete(key);
 });
 $('interact').onclick=()=>{aim();useStation();};
 function move(dt){
   const f=Number(keys.has('KeyW')||keys.has('ArrowUp'))-Number(keys.has('KeyS')||keys.has('ArrowDown'));
   const s=Number(keys.has('KeyD')||keys.has('ArrowRight'))-Number(keys.has('KeyA')||keys.has('ArrowLeft'));
   const speed=4.7*dt/Math.max(1,Math.hypot(f,s));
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
   if(wet)vy=keys.has('Space')?3.2:Math.max(-2,vy-6*dt);
   else vy=Math.max(-28,vy-22*dt);
   const dy=vy*dt;
   if(!collision(p.x,p.y+dy,p.z)){p.y+=dy;onGround=false;}
   else{if(dy<0){let free=p.y,blocked=p.y+dy;
     for(let i=0;i<5;i++){const mid=(free+blocked)/2;if(collision(p.x,mid,p.z))blocked=mid;else free=mid;}
     p.y=free;onGround=true;}vy=0;}
   if((f||s)&&onGround)bob+=dt*9;
 }
 let last=performance.now(),aimClock=0;
 function frame(now){
   requestAnimationFrame(frame);
   const interval=(now-last)/1000,frameDt=Math.min(.20,interval),dt=Math.min(.05,frameDt);
   last=now;elapsed+=dt;
   if(labOpen||document.hidden){frameSamples=0;sampleTime=0;return;}
   // Adapt only the 3D framebuffer. Text, controls and book pages keep their native resolution.
   if(interval>0&&interval<2){frameSamples++;sampleTime+=interval;}
   if(frameSamples>=12&&sampleTime>=1.5){
     const average=sampleTime/frameSamples;
     const next=average>.055?Math.max(.66,renderScale-.17):average<.018?Math.min(1,renderScale+.08):renderScale;
     if(next!==renderScale){renderScale=next;resize();}
     sampleTime=0;frameSamples=0;
   }
   if(arrival.active)arrival.update(now);
   else if(mode==='game'){
    const steps=Math.max(1,Math.ceil(frameDt*60));
    for(let k=0;k<steps;k++)move(frameDt/steps);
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
    const arc=Math.sin(swing*Math.PI);held.position.set(heldCamera.aspect*.49-.12*arc,-.43+.013*Math.sin(bob)-.07*arc,-1.43+.06*arc);
    held.rotation.x=-.11-.48*arc;
   }
   renderWorld(mode==='game'?heldScene:null,heldCamera,reduced?0:elapsed,dt,underwater);
 }
 $('play').textContent='Играть';$('play').disabled=false;
 if(embedded){
  $('quit').hidden=true;canvas.style.visibility='hidden';
  show('game');playerCamera();scene.updateMatrixWorld(true);lookHint();
 }
 frame(performance.now());
 notifyLab('ready');
}
Promise.all([loadImages(),document.fonts.load('16px Pixel','Ёлка, Йошкар-Ола, 300 ₽').catch(()=>{})]).then(()=>{for(const key of ['hotbar_selection','crosshair','book'])document.documentElement.style.setProperty('--'+key,'url('+imageURL(key)+')');start();}).catch(err=>{console.error(err);$('play').textContent='Не удалось загрузить игру';notifyLab('error');});


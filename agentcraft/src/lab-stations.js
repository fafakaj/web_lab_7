import * as T from 'three';
import {bitmap,packMaterial} from './makeup.js';
import {bake,box as block,bar,group,lamp} from './village-art.js';
import {desk as balconyDesk} from './balcony.js';

export function marketStalls(scene,ground){
 const targets=[],solids=[],levers={};
 const material=name=>packMaterial('gbuffers_entities',bitmap(name));
 const wood=material('oak_planks'),posts=material('oak_log'),stone=material('cobblestone'),dark=material('spruce_planks'),books=material('bookshelf');
 function box(group,id,mat,x,y,z,w,h,d){
  const m=new T.Mesh(new T.BoxGeometry(w,h,d),mat);
  m.position.set(x,y,z);group.add(m);m.userData.action=id;targets.push(m);return m;
 }
 function sign(group,id,text,x,y,z,w,h,foreground='#fff4c9',background='#382919'){
  const c=document.createElement('canvas');c.height=48;c.width=Math.round(c.height*w/h);
  const g=c.getContext('2d'),texture=new T.CanvasTexture(c);texture.magFilter=T.NearestFilter;
  function paint(value){
   g.fillStyle=background;g.fillRect(0,0,c.width,c.height);
   g.fillStyle=foreground;g.font='28px Pixel, monospace';g.textAlign='center';g.textBaseline='middle';const size=Math.min(28,Math.floor(28*(c.width-10)/Math.max(1,g.measureText(value).width)));g.font=size+'px Pixel, monospace';g.fillText(value,Math.round(c.width/2),24);texture.needsUpdate=true;
  }
  paint(text);
  const mesh=new T.Mesh(new T.PlaneGeometry(w,h),packMaterial('gbuffers_entities',texture,{side:T.DoubleSide}));
  mesh.material.uniforms.acBlockLight.value=.85;
  mesh.position.set(x,y,z);mesh.userData.action=id;group.add(mesh);targets.push(mesh);return paint;
 }
 function stall(x,z,width,id,title){
  const group=new T.Group();group.position.set(x,ground(Math.floor(x),Math.floor(z)),z);scene.add(group);
  for(const a of [-1,1])box(group,id,posts,a*(width/2-.14),1.2,0,.24,2.4,.24);
  box(group,id,wood,0,1.53,0,width,1.47,.24);
  box(group,id,dark,0,2.3,0,width+.3,.17,.56);
  sign(group,id,title,0,2,.14,width-.15,.37);
  solids.push(new T.Box3(new T.Vector3(x-width/2,group.position.y,z-.25),new T.Vector3(x+width/2,group.position.y+2.42,z+.25)));
  return group;
 }
 const board=group(scene,50.5,ground(50,82),82.4),shell=group(board);
 function register(node,id){
   bake(node,solids);
   for(const mesh of node.children){mesh.userData.action=id;targets.push(mesh);}
 }
 for(const x of [-2.84,2.84])for(const z of [-1.12,.88]){
   block(shell,'stone',x,.18,z,.39,.36,.39,true);
   block(shell,'beam',x,1.56,z,.24,2.74,.24,true);
 }
 for(let i=-3;i<=3;i++){
   const z=i*.48-.12,y=3.62-Math.abs(i)*.16;
   block(shell,'dark',0,y,z,6.53,.24,.53);
   block(shell,'frost',0,y+.15,z,6.59,.13,.54);
 }
 for(let i=0;i<13;i++){
   const x=(i-6)*.47,c=i%2?'wine':'cream';
   block(shell,c,x,3.01,1.28,.47,.21,.21);
   if(i%2)block(shell,c,x,2.86,1.27,.34,.12,.19);
 }
 for(const x of [-2.56,2.56]){
   bar(shell,'dark',[x,2.8,.89],[x,2.8,1.48],.10);lamp(shell,x,2.37,1.47);
 }
 block(shell,'dark',0,2.65,-1.12,5.75,.22,.21);
 block(shell,'dark',0,.52,-1.10,5.7,1.03,.22,true);
 for(const x of [-2.56,-1.44,.95,2.03]){
   block(shell,'oak',x,.77,-.80,.84,1.53,.48);
   block(shell,'dark',x,1.55,-.77,1.01,.115,.61);
 }
 for(let i=0;i<10;i++){
   const h=.27+(i%3)*.10;
   block(shell,['teal','wine','honey'][i%3],-2.46+i*.52,1.63+h/2,-.77,.33,h,.23);
 }
 block(shell,'oak',0,.49,.59,5.64,.98,.91,true);
 block(shell,'dark',0,1.015,.60,5.85,.13,1.10,true);
 for(let i=0;i<8;i++)block(shell,i%2?'wine':'cream',(i-3.5)*.64,.65,1.073,.64,.59,.036);
 for(const x of [-1.56,1.56])block(shell,'iron',x,3.03,1.51,.065,.51,.065);
 block(shell,'dark',0,2.88,1.52,4.36,.63,.17);
 block(shell,'gold',0,3.16,1.615,4.08,.034,.024);
 register(shell,null);
 sign(board,'book','Барахолка',0,2.88,1.617,3.98,.49,'#fff2c7','#34271f');
 const codex=group(board,-1.88,1.085,.69);
 block(codex,'beam',0,.19,0,.39,.38,.39);
 block(codex,'oak',0,.41,0,1.24,.15,.78).rotation.x=.26;
 for(const side of [-1,1]){
   const page=group(codex,side*.258,.57,0);page.rotation.set(.28,0,side*.12);
   block(page,'wine',0,-.038,0,.54,.091,.68);
   block(page,'cream',0,.025,0,.495,.067,.62);
   for(let i=0;i<4;i++)block(page,'brow',-.015,.064,-.19+i*.111,.32-(i%3)*.055,.009,.023);
 }
 block(codex,'wine',.029,.51,.31,.06,.02,.22);
 register(codex,'book');
 const lenses={},onLamp=material('redstone_lamp_on'),offLamp=material('redstone_lamp');
 onLamp.uniforms.acBlockLight.value=.99;
 for(const [id,x,caption] of [['price',-.39,'С ценой'],['recent',.87,'За 30 дней'],['reset',2.03,'Сброс']]){
   const stand=group(board,x,1.085,.77);
   block(stand,'stone',0,.09,0,.80,.18,.58);
   if(id==='reset')block(stand,'slate',0,.23,.015,.42,.14,.31);
   register(stand,id);
   sign(board,id,caption,x,.85,1.211,1.06,.30,'#fff2c7','#392c22');
   if(id==='reset')continue;
   const pivot=group(board,x,1.26,.78);
   block(pivot,'oak',0,.27,0,.12,.54,.12);
   block(pivot,'dark',0,.55,0,.19,.15,.18);
   register(pivot,id);levers[id]=pivot;
   lenses[id]=box(board,id,offLamp,x+.28,1.34,.66,.23,.24,.23);
 }
 const shed=stall(62,75,4.9,'journal','БУДКА АРХИВАРИУСА');
 const updateBoothSign=sign(shed,'journal','Архив',0,1.59,.14,4.5,.35,'#322c22','#d5c293');
 for(const [id,x,mat,caption] of [['upload',-1.53,wood,'Выгрузка'],['start',0,stone,'Пуск'],['journal',1.53,books,'Журнал']]){
  box(shed,id,mat,x,.89,.34,1.16,.65,.6);
  sign(shed,id,caption,x,.87,.65,1.05,.24);
 }
 // A lectern by the entrance opens the same noticeboard as the one on the square.
 const lectern=new T.Group();
 lectern.position.set(56.7,ground(56,89),89.2);lectern.rotation.y=-.35;scene.add(lectern);
 box(lectern,'book',stone,0,.12,0,.89,.24,.68);
 box(lectern,'book',posts,0,.58,0,.31,.80,.34);
 const desk=box(lectern,'book',wood,0,1.04,0,1.30,.16,.85);
 desk.rotation.x=.22;
 const parchment=document.createElement('canvas');parchment.width=32;parchment.height=24;
 const ink=parchment.getContext('2d');ink.fillStyle='#edcf91';ink.fillRect(0,0,32,24);
 ink.fillStyle='#71523b';for(let row=0;row<5;row++)ink.fillRect(5,4+row*3,20-row%3*3,1);
 const pages=new T.CanvasTexture(parchment);pages.magFilter=T.NearestFilter;
 const pageMat=packMaterial('gbuffers_entities',pages);
 for(const side of [-1,1]){
  const page=box(lectern,'book',pageMat,side*.235,1.176,0,.48,.055,.61);
  page.rotation.set(.22,0,side*.095);
 }
 solids.push(new T.Box3(new T.Vector3(56.14,lectern.position.y,88.81),new T.Vector3(57.26,lectern.position.y+1.23,89.59)));
 const logbook=lectern.clone(true);
 logbook.position.set(balconyDesk.x,balconyDesk.y,balconyDesk.z);
 logbook.rotation.y=-.7;
 logbook.traverse(part=>{if(part.isMesh){part.userData.action='journal';targets.push(part);}});
 scene.add(logbook);
 solids.push(new T.Box3(new T.Vector3(balconyDesk.x-.63,balconyDesk.y,balconyDesk.z-.5),
                        new T.Vector3(balconyDesk.x+.63,balconyDesk.y+1.23,balconyDesk.z+.5)));
 let previousBooth;
 return {
  nearJournal(p){return Math.abs(p.y-balconyDesk.y)<1.2&&Math.hypot(p.x-balconyDesk.x,p.z-balconyDesk.z)<2.65;},
  pick(ray,limit){
   const hit=ray.intersectObjects(targets,false)[0];return hit&&hit.distance<=limit+.02?hit.object.userData.action:null;
  },
  blocks(x,y,z){return solids.some(b=>x+.29>b.min.x&&x-.29<b.max.x&&z+.29>b.min.z&&z-.29<b.max.z&&y+1.79>b.min.y&&y<b.max.y);},
  update(state){
   for(const id of ['price','recent']){
    levers[id].rotation.x=state[id]?-.69:.69;
    lenses[id].material=state[id]?onLamp:offLamp;
   }
   const booth=state.booth?.slice(0,100);
   if(booth&&booth!==previousBooth){updateBoothSign(booth);previousBooth=booth;}
  }
 };
}

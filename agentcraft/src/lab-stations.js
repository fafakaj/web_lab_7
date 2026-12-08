import * as T from 'three';
import {bitmap,packMaterial} from './makeup.js';
import {desk as balconyDesk} from './balcony.js';

export const labActions={book:'Доска объявлений',price:'С ценой в ₽',recent:'За 30 дней',reset:'Сбросить фильтры',upload:'Сундук с выгрузкой',start:'Построить индекс',journal:'Журнал архивариуса'};

export function marketStalls(scene,ground){
 const targets=[],solids=[],levers={},labels={};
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
   g.fillStyle=foreground;g.font='23px Pixel, monospace';g.textAlign='center';g.textBaseline='middle';g.fillText(value,c.width/2,24,c.width-8);texture.needsUpdate=true;
  }
  paint(text);
  const mesh=new T.Mesh(new T.PlaneGeometry(w,h),packMaterial('gbuffers_entities',texture,{side:T.DoubleSide}));
  mesh.material.uniforms.acBlockLight.value=.67;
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
 const board=stall(50.6,83,4.7,'book','ВЯЗЬМА · БАРАХОЛКА');
 labels.book=sign(board,'book','Доска объявлений',0,1.56,.14,4.2,.36,'#322c22','#d5c293');
 for(const [id,x] of [['price',-1.42],['recent',0],['reset',1.42]]){
  sign(board,id,id==='reset'?'Сбросить':labActions[id],x,1.09,.15,1.36,.24);
  box(board,id,stone,x,.83,.21,.42,.23,.22);
  if(id!=='reset')levers[id]=box(board,id,wood,x,.94,.34,.105,.35,.105);
 }
 labels.range=sign(board,'recent','Даты архива',0,.49,.15,2.95,.22);
 const shed=stall(62,75,4.9,'journal','БУДКА АРХИВАРИУСА');
 labels.booth=sign(shed,'journal','Архив',0,1.59,.14,4.5,.35,'#322c22','#d5c293');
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
 const prev={};
 return {
  nearJournal(p){return Math.abs(p.y-balconyDesk.y)<1.2&&Math.hypot(p.x-balconyDesk.x,p.z-balconyDesk.z)<2.65;},
  nearBook(x,z){return (z>board.position.z&&Math.hypot(x-board.position.x,z-board.position.z)<4.9)||Math.hypot(x-lectern.position.x,z-lectern.position.z)<3.7;},
  pick(ray,limit){
   const hit=ray.intersectObjects(targets,false)[0];return hit&&hit.distance<=limit+.02?hit.object.userData.action:null;
  },
  blocks(x,y,z){return solids.some(b=>x+.29>b.min.x&&x-.29<b.max.x&&z+.29>b.min.z&&z-.29<b.max.z&&y+1.79>b.min.y&&y<b.max.y);},
  update(state){
   for(const id of ['price','recent'])levers[id].rotation.x=state[id]?-.64:.64;
   for(const [id,key] of [['book','stateText'],['range','range'],['booth','booth']]){
    const value=typeof state[key]==='string'?state[key].slice(0,100):'';
    if(value&&value!==prev[key])labels[id](value);prev[key]=value;
   }
  }
 };
}

import * as T from 'three';
import {B,random,atlasTexture,plantTexture,uvRect} from './materials.js';
import {packMaterial} from './makeup.js';
export const SIZE=144, HEIGHT=60, SEA=10;
const CHUNK=16, SIDE=SIZE/CHUNK;
const data=new Uint8Array(SIZE*SIZE*HEIGHT), surface=new Uint8Array(SIZE*SIZE);
const skyline=new Uint8Array(SIZE*SIZE);
const index=(x,y,z)=>x+SIZE*(z+SIZE*y);
export const inside=(x,y,z)=>x>=0&&z>=0&&x<SIZE&&z<SIZE&&y>=0&&y<HEIGHT;
export const get=(x,y,z)=>inside(x,y,z)?data[index(x,y,z)]:0;
export const solid=(id)=>!!id&&id!==B.water;
export const top=(x,z)=>surface[x+z*SIZE];
function set(x,y,z,id){if(inside(x,y,z))data[index(x,y,z)]=id;}
const rng=random(24731);
function hash(x,z){
 let n=Math.imul(x,374761393)+Math.imul(z,668265263);
 n=Math.imul(n^(n>>>13),1274126177); return ((n^(n>>>16))>>>0)/4294967295;
}
function noise(x,z,scale){
 let a=Math.floor(x/scale), b=Math.floor(z/scale);
 let u=x/scale-a,v=z/scale-b;u*=u*(3-2*u);v*=v*(3-2*v);
 return (hash(a,b)*(1-u)+hash(a+1,b)*u)*(1-v)+(hash(a,b+1)*(1-u)+hash(a+1,b+1)*u)*v;
}
const ease=(t)=>Math.max(0,Math.min(1,t));
function terrain(x,z){
 const lake=((x-90)/22)**2+((z-61)/14)**2;
 let land=12+noise(x,z,20)*4+noise(x,z,7)*1.6;
 land+=Math.max(0,10-Math.hypot((x-68)*.53,(z-95)*.62));
 land+=Math.max(0,6-Math.hypot((x-38)*.36,(z-74)*.42));
 let ridge=0;
 for(let [px,pz,h,s] of [[15,29,25,.75],[38,23,36,1.05],[52,19,29,.92],[70,32,20,.84],[95,12,35,.95],[117,27,26,.76],[134,39,22,.86],[7,62,18,.73],[124,106,17,.75]]){
   ridge=Math.max(ridge,h-Math.hypot(x-px,(z-pz)*1.14)*s);
 }
 land+=Math.max(0,ridge)*(0.86+noise(x,z,7)*.23)+Math.max(0,ridge/12)*(noise(x,z,3)-.5);
 const basin=ease((1.55-lake)*1.45);
 land=land*(1-basin)+(7.5+lake*2+noise(x,z,5))*basin;
 const pad=ease((11-Math.max(Math.abs(x-53),Math.abs(z-62)))/4);
 return Math.floor(land*(1-pad)+15*pad);
}
function plantTree(x,z,y,pine){
 let trunk=pine?6+(rng()*3|0):4+(rng()*2|0);
 for(let dy=pine?2:trunk-2;dy<=trunk+1;dy++){
   let radius=pine?(dy===trunk+1?0:dy>=trunk-1?1:(dy%2?1:2)):(dy>=trunk?1:2);
   for(let dz=-radius;dz<=radius;dz++) for(let dx=-radius;dx<=radius;dx++){
     if(radius&&Math.abs(dx)===radius&&Math.abs(dz)===radius&&rng()<.68)continue;
     set(x+dx,y+dy,z+dz,pine?B.spruceLeaves:B.leaves);
   }
 }
 for(let dy=1;dy<=trunk;dy++)set(x,y+dy,z,pine?B.spruceLog:B.log);
}
function workshop(){
 for(let z=59;z<=65;z++)for(let x=48;x<=58;x++){
   set(x,15,z,B.cobble); set(x,16,z,B.planks);
   const edge=x===48||x===58||z===59||z===65;
   if(!edge)continue;
   for(let y=17;y<=20;y++){
     const post=(x===48||x===58)&&(z===59||z===65);
     const door=z===65&&x>=53&&x<=54&&y<20;
     const window=(y===18||y===19)&&((x>=50&&x<=51)||(x>=55&&x<=56)||((x===48||x===58)&&z>=61&&z<=63));
     if(!door&&!window)set(x,y,z,post?B.log:B.planks);
   }
 }
 for(let z=58;z<=66;z++){
   const lift=4-Math.abs(62-z);
   for(let x=47;x<=59;x++){
     set(x,21+lift,z,B.roof);
     if((x===48||x===58)&&lift>0)for(let y=21;y<21+lift;y++)set(x,y,z,B.planks);
   }
 }
 for(let y=21;y<28;y++)set(50,y,61,B.brick);
 for(let x=49;x<=52;x++)set(x,17,60,B.bench);
 for(let y=17;y<20;y++)for(let x=55;x<=57;x++)set(x,y,60,B.shelf);
 for(let x=50;x<57;x++)set(x,16,66,B.planks);
 // A covered porch gives the open doorway depth and keeps the entrance visible.
 for(let z=66;z<=68;z++)for(let x=51;x<=56;x++){
   set(x,16,z,B.planks);
   set(x,21,z,B.roof);
 }
 for(let x of [51,56])for(let y=17;y<=20;y++)set(x,y,68,B.log);
 for(let x=52;x<=55;x++)set(x,15,69,B.cobble);
}
const flowers=new Map();
const lanes=[
 [53,95,54,67,2],[43,84,66,84,1.35],[44,72,65,72,1.55],
 [47,84,48,62,1.35],[59,84,61,65,1.45],[48,64,41,57,1.2]
];
function laneDistance(x,z,[ax,az,bx,bz,radius]){
 const dx=bx-ax,dz=bz-az,t=ease(((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz));
 return Math.hypot(x-ax-t*dx,z-az-t*dz)-radius;
}
export function generate(){
 for(let z=0;z<SIZE;z++)for(let x=0;x<SIZE;x++){
   const pad=ease(1-Math.max(34-x,x-72,50-z,z-94,0)/6);
   const h=Math.round(terrain(x,z)*(1-pad)+15*pad);surface[x+z*SIZE]=h;
   const snow=h>32+noise(x,z,6)*5, rock=h>26+noise(x,z,7)*7;
   const beach=h<=SEA+1 && x>60 && z>38 && z<88;
   for(let y=0;y<=Math.max(SEA,h);y++){
     const id=y>h?B.water:y===0?B.bedrock:y<h-3?B.stone:beach?B.sand:snow&&y===h?B.snow:rock?B.stone:y===h?B.grass:B.dirt;
     set(x,y,z,id);
   }
 }
 for(let z=3;z<SIZE-4;z+=3)for(let x=3;x<SIZE-4;x+=3){
   let a=x+(rng()*3|0),b=z+(rng()*3|0),h=top(a,b);
   if(a>=31&&a<=75&&b>=47&&b<=97)continue;
   if(get(a,h,b)===B.grass&&rng()<(.09+.46*noise(a,b,13)**2))plantTree(a,b,h,b<50||h>23);
 }
 for(const [x,z] of [[35,72],[35,90],[71,55],[72,83],[43,92],[47,53],[70,80]])plantTree(x,z,top(x,z),false);
 for(let z=51;z<=95;z++)for(let x=36;x<=73;x++){
   const plaza=(Math.hypot((x-54.5)/8.3,(z-77)/9.6)-1)*8;
   const edge=Math.min(plaza,...lanes.map(l=>laneDistance(x+.5,z+.5,l)));
   if(edge<=0)set(x,top(x,z),z,edge>-.48||hash(x,z)<.034?B.cobble:B.path);
 }
 workshop();
 for(let z=2;z<SIZE-2;z++)for(let x=2;x<SIZE-2;x++){
   let h=top(x,z);
   if(get(x,h,z)!==B.grass||get(x,h+1,z)||rng()>.13)continue;
   let r=rng();flowers.set(index(x,h+1,z),r<.06?1:r<.12?2:r<.17?3:0);
 }
}
// Counterclockwise corners viewed from outside. Vertical UVs follow the trunk grain.
export const faces=[
 [[1,0,0],[[1,0,1],[1,0,0],[1,1,0],[1,1,1]],.79],
 [[-1,0,0],[[0,0,0],[0,0,1],[0,1,1],[0,1,0]],.69],
 [[0,1,0],[[0,1,1],[1,1,1],[1,1,0],[0,1,0]],1],
 [[0,-1,0],[[0,0,0],[1,0,0],[1,0,1],[0,0,1]],.54],
 [[0,0,1],[[0,0,1],[1,0,1],[1,1,1],[0,1,1]],.9],
 [[0,0,-1],[[1,0,0],[0,0,0],[0,1,0],[1,1,0]],.74]
];
const opaque=packMaterial('gbuffers_terrain',atlasTexture);
const flora=packMaterial('gbuffers_terrain',plantTexture,{side:T.DoubleSide});
const waterMaterial=packMaterial('gbuffers_water',atlasTexture,{side:T.DoubleSide});
waterMaterial.defaultAttributeValues.mc_Entity=[10008,0,0,0];
const chunks=new Map(), surfaces=new Map();
const empty=()=>({pos:[],uv:[],col:[],idx:[]});
function quad(out,points,rect,shades){
 let i=out.pos.length/3;out.pos.push(...points.flat());let [a,b,c,d]=rect;out.uv.push(a,b,c,b,c,d,a,d);
 if(shades)for(let s of shades)out.col.push(s,s,s);
 out.idx.push(i,i+1,i+2,i,i+2,i+3);
}
function mesh(out,mat){
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(out.pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(out.uv,2));
 if(out.col.length)g.setAttribute('color',new T.Float32BufferAttribute(out.col,3));g.setIndex(out.idx);g.computeVertexNormals();g.computeBoundingSphere();return new T.Mesh(g,mat);
}
const isLeaf=id=>id===B.leaves||id===B.spruceLeaves;
const tileUV=Array.from({length:Math.max(...Object.values(B))+1},(_,id)=>id?faces.map(([n],i)=>uvRect(id,n[1],i)):[]);
function columnTop(x,z){return x>=0&&x<SIZE&&z>=0&&z<SIZE?skyline[x+SIZE*z]:0;}
function refreshColumn(x,z){
 let y=HEIGHT-1;while(y>0&&!solid(get(x,y,z)))y--;skyline[x+SIZE*z]=y;
}
function cornerLight(x,y,z,n,v){
 let q=[x+n[0],y+n[1],z+n[2]];
 const axes=n[0]?[1,2]:n[1]?[0,2]:[0,1];
 let a=[...q],b=[...q];a[axes[0]]+=v[axes[0]]?1:-1;b[axes[1]]+=v[axes[1]]?1:-1;
 const s=+solid(get(...a)),t=+solid(get(...b));
 a[axes[1]]=b[axes[1]];return 1-.105*(s&&t?3:s+t+Number(solid(get(...a))));
}
function rebuild(scene,cx,cz){
 if(cx<0||cz<0||cx>=SIDE||cz>=SIDE)return;
 const key=cx+cz*SIDE,prev=chunks.get(key);
 if(prev){scene.remove(prev);prev.children.forEach(o=>o.geometry.dispose());}
 const group=new T.Group(),land=empty(),water=empty(),plants=empty(),blockIds=[],grassIds=[],grassMid=[],waterTangents=[];
 for(let z=cz*CHUNK;z<(cz+1)*CHUNK;z++)for(let x=cx*CHUNK;x<(cx+1)*CHUNK;x++)for(let y=0;y<HEIGHT;y++){
   let id=get(x,y,z);
   if(!id){let kind=flowers.get(index(x,y,z));
     if(kind!==undefined&&get(x,y-1,z)===B.grass){
       const r=[kind/4,0,(kind+1)/4,1],a=.14645,b=.85355;
       for(let j=0;j<8;j++){grassIds.push(kind===0?10031:10059);grassMid.push((kind+.5)/4,.5);}
       quad(plants,[[x+a,y,z+a],[x+b,y,z+b],[x+b,y+1,z+b],[x+a,y+1,z+a]],r);
       quad(plants,[[x+b,y,z+a],[x+a,y,z+b],[x+a,y+1,z+b],[x+b,y+1,z+a]],r);
     }continue;
   }
   for(let i=0;i<faces.length;i++){
     let [n,verts]=faces[i];let adj=get(x+n[0],y+n[1],z+n[2]);if((solid(adj)&&!isLeaf(adj)&&adj!==B.path)||adj===id||(y===0&&n[1]===-1))continue;
     const wet=id===B.water, points=verts.map(([a,b,c])=>[x+a,y+b*(id===B.path?.9375:1)-(wet&&b&&get(x,y+1,z)!==B.water?.13:0),z+c]);
     if(wet){
       const tx=verts[1][0]-verts[0][0],tz=verts[1][2]-verts[0][2];
       for(let j=0;j<4;j++)waterTangents.push(tx,0,tz,1);
       quad(water,points,tileUV[id][i]);
     }else{
       const ambient=columnTop(x+n[0],z+n[2])>y+1?.76:1;
       const materialId=isLeaf(id)?10018:id===B.sand?10410:0;
       for(let j=0;j<4;j++)blockIds.push(materialId);
       quad(land,points,tileUV[id][i],verts.map(v=>ambient*cornerLight(x,y,z,n,v)));
     }
   }
 }
 const ground=mesh(land,opaque);
 ground.geometry.setAttribute('mc_Entity',new T.Float32BufferAttribute(blockIds,1));
 ground.receiveShadow=ground.castShadow=true;group.add(ground);surfaces.set(key,ground);
 if(water.idx.length){
   const w=mesh(water,waterMaterial);
   w.geometry.setAttribute('mc_Entity',new T.Float32BufferAttribute(new Float32Array(w.geometry.attributes.position.count).fill(10008),1));
   w.geometry.setAttribute('at_tangent',new T.Float32BufferAttribute(waterTangents,4));
   w.layers.set(1);group.add(w);
 }
 if(plants.idx.length){const grass=mesh(plants,flora);grass.geometry.setAttribute('mc_Entity',new T.Float32BufferAttribute(grassIds,1));grass.geometry.setAttribute('mc_midTexCoord',new T.Float32BufferAttribute(grassMid,2));group.add(grass);}
 scene.add(group);chunks.set(key,group);
}
export function buildWorld(scene){
 for(let z=0;z<SIZE;z++)for(let x=0;x<SIZE;x++)refreshColumn(x,z);
 for(let z=0;z<SIDE;z++)for(let x=0;x<SIDE;x++)rebuild(scene,x,z);
}
export function pickMeshes(x,z){
 let meshes=[];const a=x>>4,b=z>>4;
 for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++){let chunk=surfaces.get(a+dx+(b+dz)*SIDE);if(chunk)meshes.push(chunk);}
 return meshes;
}
const edits=new Map(),saveKey='agentcraft.workshop.v1';
export function restore(){
 try{const saved=JSON.parse(localStorage.getItem(saveKey)||'[]');
 for(let [key,id] of saved){if(Number.isInteger(key)&&key>=SIZE*SIZE&&key<data.length&&[0,...Object.values(B).filter(v=>v>0&&v<B.bedrock)].includes(id)){edits.set(key,id);data[key]=id;}}
 }catch{}
}
export function change(scene,x,y,z,id){
 if(!inside(x,y,z)||y===0)return false;
 set(x,y,z,id);edits.set(index(x,y,z),id);
 refreshColumn(x,z);
 for(let cx=(x-1)>>4;cx<=(x+3)>>4;cx++)for(let cz=(z-3)>>4;cz<=(z+1)>>4;cz++)rebuild(scene,cx,cz);
 try{localStorage.setItem(saveKey,JSON.stringify([...edits]));}catch{return false;}return true;
}


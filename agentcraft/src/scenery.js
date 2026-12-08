import * as T from 'three';
import {bitmap,packMaterial} from './makeup.js';
let skin,wool;
// Java's ModelPart unfolds each cuboid from a texture offset on the 64×32 sheep skin.
function cuboid(group,mat,origin,size,inflate,x,y,z,rotation=0){
 const [u,v]=origin,[w,h,d]=size;
 const g=new T.BoxGeometry((w+2*inflate)/16,(h+2*inflate)/16,(d+2*inflate)/16),uv=g.attributes.uv;
 const rectangles=[[u+d+w,v+d,d,h],[u,v+d,d,h],[u+d,v,w,d],[u+d+w,v,w,d],[u+d,v+d,w,h],[u+2*d+w,v+d,w,h]];
 rectangles.forEach(([a,b,s,t],face)=>{[[a,b],[a+s,b],[a,b+t],[a+s,b+t]].forEach(([i,j],k)=>uv.setXY(4*face+k,i/64,1-j/32));});
 const mesh=new T.Mesh(g,mat);mesh.position.set(x/16,y/16,z/16);mesh.rotation.x=rotation;group.add(mesh);
}
export function sheep(scene,x,y,z,angle){
 skin??=packMaterial('gbuffers_entities',bitmap('sheep'));wool??=packMaterial('gbuffers_entities',bitmap('sheep_fur'));
 const g=new T.Group();g.position.set(x,y,z);g.rotation.y=angle;
 cuboid(g,skin,[0,0],[6,6,8],0,0,18,10);
 cuboid(g,wool,[0,0],[6,6,6],.6,0,18,8);
 cuboid(g,skin,[28,8],[8,16,6],0,0,15,0,-Math.PI/2);
 cuboid(g,wool,[28,8],[8,16,6],1.75,0,15,0,-Math.PI/2);
 for(const a of [-3,3])for(const b of [-7,5]){
  cuboid(g,skin,[0,16],[4,12,4],0,a,6,b);
  cuboid(g,wool,[0,16],[4,6,4],.5,a,9,b);
 }
 scene.add(g);return g;
}


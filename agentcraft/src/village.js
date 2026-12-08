import * as T from 'three';
import { bake, bar, box, group, lamp } from './village-art.js';

import {buildBalcony} from './balcony.js';
import {lightVillage} from './makeup.js';

const floor = 16;
function windowBox(parent,x,y,z,width=1.5) {
    box(parent,'dark',x,y,z,width+.2,1.42,.15);
    box(parent,'glass',x,y,z+.10,width,1.20,.06);
    box(parent,'oak',x,y,z+.16,.095,1.25,.075);
    box(parent,'oak',x,y+.12,z+.16,width,.09,.075);
    for(const side of [-1,1]) {
        box(parent,'teal',x+side*(width/2+.24),y,z+.015,.34,1.24,.12);
        box(parent,'iron',x+side*(width/2+.24),y-.33,z+.09,.28,.065,.045);
    }
    box(parent,'oak',x,y-.78,z+.17,width+.35,.24,.46);
    box(parent,'fern',x,y-.61,z+.18,width+.12,.18,.33);
    for(let i=0;i<5;i++) box(parent,i%2?'white':'pink',x+(i-2)*.24,y-.46+(i%2)*.045,z+.20,.17,.17,.16);
}
function cottage(parent,x,z,yaw,w,d,roof,walls,upper=false) {
    const home = group(parent,x,0,z,yaw), eaves=upper?7.8:3.45;
    box(home,'stone',0,.23,0,w,.46,d,true);
    box(home,walls,0,1.92,0,w,3.10,d,true);
    for(const side of [-1,1]){
        for(const end of [-1,1]) box(home,'beam',side*(w/2-.10),1.85,end*(d/2-.09),.32,3.62,.32);
        box(home,'dark',side*w/2,1.10,0,.14,.18,d+.24);
        box(home,'dark',side*w/2,3.28,0,.24,.30,d+.35);
        const sideWall=group(home,side*(w/2+.05),0,0,side*Math.PI/2);
        windowBox(sideWall,0,2.1,0,1.45);
    }
    const front = d/2;
    box(home,'dark',0,3.30,front,w+.30,.29,.26);
    for(const side of [-1,1]) {
        box(home,'beam',side*(w/2-1.10),2.16,front+.10,.19,2.12,.17).rotation.z=side*-.49;
        windowBox(home,side*(w/2-1.35),1.93,front+.12,1.17);
    }
    box(home,'beam',0,1.27,front+.11,1.36,2.54,.20);
    box(home,'oak',0,1.21,front+.24,1.06,2.30,.12);
    box(home,'gold',.34,1.02,front+.34,.12,.15,.11);
    box(home,'glass',0,1.76,front+.32,.53,.42,.04);
    box(home,'stone',0,.14,front+.43,1.7,.28,.76);
    bar(home,'iron',[.96,2.45,front+.1],[.96,2.45,front+.69],.10);
    lamp(home,.96,2.10,front+.66);
    if(upper){
        box(home,walls,0,5.60,0,w,4.35,d,true);
        for(const side of [-1,1]){
            for(const end of [-1,1])box(home,'beam',side*(w/2-.10),5.58,end*(d/2-.09),.32,4.43,.32);
            windowBox(home,side*1.93,6.1,front+.10,1.10);
        }
        box(home,'dark',0,4.4,front,w+.2,.27,.25);
        box(home,'beam',0,5.65,front+.09,1.28,2.4,.15);
        box(home,'oak',0,5.64,front+.19,1.05,2.23,.12);
        box(home,'glass',0,6.13,front+.27,.54,.67,.06);
        box(home,'gold',-.36,5.52,front+.29,.11,.13,.06);
    }
    // Stepped overhanging shingles, a timbered front gable and an attic light.
    const steps=Math.ceil(w/1.2), half=w/2+.48, step=half/steps;
    for(let i=0;i<steps;i++){
        const height=eaves+i*.46;
        for(const side of [-1,1]) {
            const rx=side*(half-(i+.5)*step);
            box(home,roof,rx,height,0,step+.07,.52,d+1.05);
            box(home,'dark',rx,height-.20,front+.53,step+.06,.14,.13);
        }
        if(i>0) box(home,walls,0,height-.15,0,2*(half-i*step),.54,d);
    }
    box(home,'dark',0,eaves+steps*.46-.25,0,.38,.35,d+1.12);
    box(home,'beam',0,eaves+.64,front+.04,.21,1.47,.14);
    box(home,'glass',0,eaves+.58,front+.14,.45,.51,.08);
    box(home,'brick',w*.26,eaves+1.40,-d*.20,.65,2.85,.69);
    box(home,'stone',w*.26,eaves+2.86,-d*.20,.85,.23,.90);
}
function well(parent) {
    const g=group(parent,55,0,74.5);
    for(const side of [-1,1]){
        box(g,'stone',side*1.03,.47,0,.43,.94,2.58,true);
        box(g,'stone',0,.47,side*1.03,1.69,.94,.46,true);
        box(g,'chalk',side*1.04,.99,0,.48,.15,2.67);
        box(g,'chalk',0,.99,side*1.04,1.70,.15,.48);
        box(g,'beam',side*1.07,1.99,0,.24,2.2,.27,true);
        bar(g,'oak',[side*1.08,2.44,0],[side*.54,3.01,0],.15);
    }
    box(g,'water',0,.55,0,1.75,.12,1.78);
    box(g,'oak',0,2.12,0,2.65,.18,.18);
    box(g,'rope',.10,1.54,0,.05,1.10,.05);
    box(g,'iron',.10,1.10,0,.37,.31,.38);
    for(let i=-2;i<=2;i++) box(g,'slate',0,3.59-Math.abs(i)*.26,i*.50,3.12,.33,.56);
    lamp(g,-.91,2.50,.66);
}
function mill(parent) {
    const m=group(parent,40,0,55);
    box(m,'stone',0,.54,0,4.35,1.08,4.25,true);
    box(m,'chalk',0,3.63,0,3.85,5.25,3.76,true);
    for(const x of [-1.76,1.76]) box(m,'beam',x,3.72,1.86,.24,5.46,.19);
    box(m,'plaster',0,8.05,0,3.54,3.72,3.59,true);
    for(const x of [-1.6,1.6])box(m,'beam',x,8.08,1.75,.22,3.70,.20);
    box(m,'dark',0,6.31,0,4,.27,4);
    for(let i=0;i<4;i++) box(m,'clay',0,9.95+i*.53,0,5.1-i*1.18,.63,5.1-i*1.18);
    windowBox(m,0,2,1.94,1.1);
    const sails=group(parent,40,9.10,57.35);
    for(let i=0;i<4;i++){
        const arm=group(sails);arm.rotation.z=i*Math.PI/2;
        box(arm,'dark',0,1.81,0,.13,3.62,.16);
        box(arm,'cream',.40,2.18,.03,.69,2.70,.095);
        for(let j=0;j<5;j++) box(arm,'oak',.39,1.01+j*.57,.11,.84,.075,.05);
    }
    box(sails,'honey',0,0,.13,.51,.51,.23);
    return sails;
}
function lampPost(parent,x,z){
    box(parent,'stone',x,.19,z,.52,.38,.52,true);
    box(parent,'beam',x,2,z,.24,3.65,.24,true);
    box(parent,'oak',x+.31,3.66,z,.92,.17,.18);
    bar(parent,'dark',[x,3.05,z],[x+.48,3.59,z],.13);
    lamp(parent,x+.65,3.26,z);
}
function bunting(parent,a,b,count) {
    const point=t=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t-.95*4*t*(1-t),a[2]+(b[2]-a[2])*t];
    const colors=['wine','cream','teal','honey'];
    for(let i=0;i<count;i++){
        bar(parent,'rope',point(i/count),point((i+1)/count),.048);
        const [x,y,z]=point((i+.5)/count);
        if(i%4===2){lamp(parent,x,y-.22,z);continue;}
        const flag=group(parent,x,y,z,Math.atan2(-(b[2]-a[2]),b[0]-a[0]));
        for(let j=0;j<3;j++) box(flag,colors[i%4],0,-.08-.13*j,0,.50-j*.14,.16,.048);
    }
}
function garden(parent,x,z,width) {
    for(let i=0;i<width;i++){
        box(parent,'fern',x+i,.24,z,.77,.38,.58);
        for(let k=0;k<3;k++){
            const h=.55+((i+k)%3)*.10, px=x+i+(k-1)*.23, pz=z+((i*k)%3-1)*.14;
            box(parent,'moss',px,h/2,pz,.055,h,.055);
            const c=['pink','white','violet'][(i+k)%3];
            box(parent,c,px,h,pz,.22,.11,.12);box(parent,c,px,h,pz,.12,.11,.22);
            box(parent,'gold',px,h+.06,pz,.08,.04,.08);
        }
    }
}
function bench(parent,x,z,yaw) {
    const g=group(parent,x,0,z,yaw);
    for(const side of [-1,1]) box(g,'stone',side*.77,.23,0,.26,.46,.58,true);
    box(g,'oak',0,.50,0,2.05,.17,.66,true);
    box(g,'dark',0,.94,-.31,2.05,.30,.15);
}
export function buildVillage(scene) {
    const root=group(scene,0,floor,0), colliders=[];
    cottage(root,41,71,Math.PI/2,6.2,5.2,'slate','chalk');
    cottage(root,43,61,.03,6.0,4.7,'clay','plaster');
    cottage(root,65,62,-.08,6.6,5.2,'slate','chalk');
    cottage(root,69,72,-Math.PI/2,6.6,5.0,'clay','sage');
    cottage(root,40,84,Math.PI/2,5.7,5.1,'honey','plaster');
    cottage(root,68,88,-Math.PI/2,6.0,4.9,'clay','chalk',true);
    buildBalcony(root);
    // The workshop's porch opens onto the square. Cloth hangs from its front beam.
    for(let i=0;i<9;i++){
        const color=i%2?'cream':'olive', x=51.66+i*.58;
        box(root,color,x,4.91,69.34,.59,.19,1.10).rotation.x=.15;
        box(root,color,x,4.72,69.85,.57,.23,.10);
    }
    for(const x of [51.6,56.35])lamp(root,x,4.28,69.39);
    // A timber dormer and a clock face break up the long workshop roof.
    const clock=group(root,54,7.15,65.72);
    box(clock,'dark',0,.17,-.27,2.60,2.57,2.9);
    box(clock,'plaster',0,.12,1.21,2.25,2.31,.10);
    for(let j=0;j<4;j++)box(clock,'slate',0,1.50+j*.29,-.15,3.22-j*.78,.35,3.30);
    box(clock,'gold',0,.12,1.30,1.82,1.82,.12);
    box(clock,'cream',0,.12,1.38,1.59,1.59,.055);
    for(const side of [-1,1]){
        box(clock,'brow',side*.64,.12,1.42,.16,.08,.04);
        box(clock,'brow',0,.12+side*.64,1.42,.08,.16,.04);
    }
    bar(clock,'iron',[0,.12,1.45],[-.37,.46,1.45],.11);
    bar(clock,'iron',[0,.12,1.47],[.42,.53,1.47],.085);
    box(clock,'gold',0,.12,1.51,.15,.15,.07);
    const blades=mill(root);
    // Detach the rotor before batching the buildings so its axle remains a pivot.
    root.updateWorldMatrix(true,true);
    scene.attach(blades);
    bake(blades);
    well(root);
    for(const [x,z] of [[45,81],[63,81],[47,68],[64,69],[46,90],[62,91]]) lampPost(root,x,z);
    bunting(root,[45,3.80,81],[63,3.80,81],15);
    bunting(root,[47,3.80,68],[64,3.80,69],13);
    for(const [x,z,w] of [[39,78,5],[61,64.9,5],[48,68.2,3],[66,82.6,3],[37,88,5]]) garden(root,x,z,w);
    for(const [x,z] of [[48,88],[58.8,90.4]]){
        box(root,'dark',x+.70,.17,z,2.38,.36,.78,true);
        garden(root,x,z,2);
    }
    bench(root,46.6,76,Math.PI/2);bench(root,60.9,69.9,Math.PI);
    // The booth's shelter is open on the plaza side.
    const canopy=group(root,62,0,75);
    for(const x of [-2.84,2.84])for(const z of [-1.08,1.18])
        box(canopy,'beam',x,1.60,z,.15,3.2,.15,true);
    for(let i=0;i<11;i++){
        const x=(i-5)*.57, c=i%2?'cream':'wine';
        box(canopy,c,x,3.17,0,.58,.15,3.02).rotation.x=.12;
        box(canopy,c,x,2.92,1.48,.57,.23,.12);
    }
    lamp(canopy,-2.62,2.54,.97);lamp(canopy,2.62,2.54,.97);
    // A low produce cart, crates and bread under the trees.
    const cart=group(root,47.9,0,74,-.24);
    box(cart,'oak',0,.65,0,1.8,.26,1.14,true);
    for(const side of [-1,1]) {
        box(cart,'dark',side*.76,.39,.39,.19,.65,.64);
        box(cart,'oak',0,.92,side*.54,1.85,.36,.13);
    }
    for(let i=0;i<6;i++) box(cart,i%2?'gold':'wine',-.6+i%3*.45,1.03,Math.floor(i/3)*.39-.2,.31,.31,.31);
    lightVillage(root);
    bake(root,colliders);
    blades.rotation.z=.55;
    return {
        blocks(x,y,z){return colliders.some(b=>x+.29>b.min.x&&x-.29<b.max.x&&z+.29>b.min.z&&z-.29<b.max.z&&y+1.79>b.min.y&&y<b.max.y);},
        update(dt){blades.rotation.z+=dt*.10;}
    };
}

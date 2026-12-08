import {bar,box,lamp} from './village-art.js';

export const balcony={x:62.24,z:88.05,y:20.5,yaw:.59,pitch:-.13};
export const desk={x:63.44,z:89.96,y:balcony.y};
export const onStairs=(x,z)=>x>63.3&&x<65.64&&z>77.9&&z<85.6;

export function buildBalcony(root){
    // Local heights are relative to the village floor at y=16.
    const level=4.5;
    box(root,'oak',63.75,level-.14,88.10,4,.28,6.20,true);
    for(const z of [85.17,91.03]){
        box(root,'beam',61.96,level/2,z,.24,level,.24,true);
        bar(root,'dark',[61.97,level-1.10,z],[62.95,level-.17,z],.18);
        bar(root,'dark',[64.58,level-.18,z],[65.42,level-1.1,z],.18);
    }
    function rail(x1,z1,x2,z2){
        for(const h of [.48,.91])bar(root,'dark',[x1,level+h,z1],[x2,level+h,z2],.085);
        const length=Math.hypot(x2-x1,z2-z1),steps=Math.ceil(length/1.1);
        for(let i=0;i<=steps;i++){
            const t=i/steps;
            box(root,'oak',x1+(x2-x1)*t,level+.45,z1+(z2-z1)*t,.11,.90,.11);
        }
        // The narrow collider spans the gaps between the visible balusters.
        box(root,'oak',(x1+x2)/2,level+.90,(z1+z2)/2,Math.abs(x2-x1)+.14,.12,Math.abs(z2-z1)+.14,true);
    }
    rail(61.82,85.10,61.82,91.10);
    rail(61.82,91.10,65.53,91.10);
    rail(61.82,85.10,63.48,85.10);
    for(const z of [85.13,91.06]){
        box(root,'dark',61.87,level+.96,z,.21,.25,.21);
        lamp(root,61.87,level+1.30,z);
    }
    // Twelve walkable oak treads join the lane to the opening in the north rail.
    for(let i=0;i<12;i++){
        const top=(i+1)*.375,z=78.40+(i+.5)*.55;
        box(root,'oak',64.55,top/2,z,1.82,top,.551,true);
    }
    for(const x of [63.61,65.49]){
        bar(root,'dark',[x,1.22,78.66],[x,level+.91,84.73],.10);
        for(let i=0;i<12;i+=3)box(root,'beam',x,(i+1)*.375+.42,78.4+(i+.5)*.55,.105,.87,.105);
    }
}

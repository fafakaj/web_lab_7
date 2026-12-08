import * as T from 'three';
import {random} from './materials.js';
import {bar,box,group,lamp} from './village-art.js';

const bulbs=['berryLamp','amberLamp','mintLamp','amberLamp'];
function garland(parent,a,b,count,sag){
    const point=t=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t-4*sag*t*(1-t),a[2]+(b[2]-a[2])*t];
    for(let i=0;i<count;i++){
        bar(parent,'iron',point(i/count),point((i+1)/count),.038);
        const [x,y,z]=point((i+.5)/count);
        box(parent,'dark',x,y-.065,z,.078,.15,.078);
        box(parent,bulbs[i%4],x,y-.185,z,.16,.19,.16);
    }
}
function parcel(tree,x,z,w,h,color){
    box(tree,color,x,h/2,z,w,h,w*.84);
    box(tree,'gold',x,h+.01,z,w+.015,.035,.10);
    box(tree,'cream',x,h*.52,z,.11,h+.045,w*.85);
    for(const d of [-1,1])box(tree,'wine',x+d*.07,h+.08,z,.14,.08,.105).rotation.z=d*.27;
}
function spruce(parent){
    const tree=group(parent,54.6,0,78.9);
    box(tree,'stone',0,.14,0,1.52,.38,1.52,true);
    box(tree,'beam',0,3.55,0,.68,7.10,.68,true);
    for(let tier=0;tier<5;tier++){
        const radius=2.14-tier*.37,y=2.47+tier*1.03;
        for(const [w,d] of [[2*radius,radius*.95],[radius*1.52,radius*1.52],[radius*.95,2*radius]])
            box(tree,'fir',0,y,0,w,.65,d);
        box(tree,'fir',0,y+.42,0,radius*1.45,.65,radius*1.45);
        for(let k=0;k<8;k++){
            const a=(k+.5)*Math.PI/4,r=radius*.94;
            const tip=group(tree,Math.sin(a)*r,y-.17,Math.cos(a)*r,a);
            box(tip,'firTip',0,0,.04,radius*.43,.46,.39);
            if((tier+k)%3!==1)box(tip,'frost',0,.256,.07,radius*.40,.07,.37);
            box(tip,'gold',0,-.245,.19,.07,.12,.07);
            box(tip,bulbs[(tier+k)%4],0,-.37,.19,.20,.21,.20);
        }
    }
    box(tree,'gold',0,7.14,0,.13,.69,.13);
    const star=['...#...','..###..','#######','.#####.','..###..','.##.##.','.#...#.'];
    for(const yaw of [0,Math.PI/2]){
        const face=group(tree,0,7.56,0,yaw);
        star.forEach((row,j)=>{for(let i=0;i<row.length;i++)if(row[i]==='#')box(face,'amberLamp',(i-3)*.153,(3-j)*.153,0,.155,.155,.145);});
    }
    parcel(tree,-.73,.63,.54,.42,'wine');parcel(tree,.61,.72,.50,.53,'teal');parcel(tree,.8,-.48,.42,.36,'wine');
}
export function winterFair(root){
    spruce(root);
    for(const [end,count,sag] of [[[44,5.2,71],15,.87],[[66.5,5,72],16,.81],[[43.1,4.7,84],15,.8],[[65.4,6.2,88.4],15,.9]])
        garland(root,[54.6,5.85,78.9],end,count,sag);
    for(const [x,z] of [[46,85],[58.7,86.6],[51.75,72.8],[62.9,78.2]]){
        box(root,'stone',x,.13,z,.44,.28,.44,true);
        box(root,'beam',x,.42,z,.17,.50,.17,true);lamp(root,x,.89,z);
    }
    for(const x of [47.94,53.06])group(root,x,2.37,83.87).userData.glow=7;
    // The workshop roof is voxel terrain; follow each course of its existing slope.
    for(let z=58;z<=66;z++)box(root,'frost',53.5,10-Math.abs(62-z)+.07,z+.5,13.04,.14,1.035);
}
export function snowfall(scene){
    if(matchMedia('(prefers-reduced-motion: reduce)').matches)return ()=>{};
    const rng=random(24731),positions=[];
    for(let i=0;i<380;i++)positions.push(37+rng()*38,rng()*13,57+rng()*40);
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    const time={value:0};
    const material=new T.RawShaderMaterial({glslVersion:T.GLSL3,uniforms:{time},depthWrite:false,
        vertexShader:`precision highp float;in vec3 position;uniform float time;
        uniform mat4 projectionMatrix,modelViewMatrix;out float lum;
        void main(){vec3 p=position;p.y=16.+mod(p.y-time*.72,13.);
         p.x+=.40*sin(time*.45+position.z);p.z+=.22*cos(time*.54+position.x);
         vec4 eye=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*eye;
         gl_PointSize=clamp(17./max(eye.w*.01-eye.z,.5),1.,3.);lum=.22+.20*fract(position.z);}`,
        fragmentShader:`precision mediump float;in float lum;layout(location=0)out vec4 col;layout(location=1)out vec4 mask;
        void main(){col=vec4(vec3(.72,.82,1.)*lum,1.);mask=vec4(0.);}`});
    const flakes=new T.Points(geometry,material);flakes.layers.set(1);flakes.frustumCulled=false;scene.add(flakes);
    return dt=>{time.value=(time.value+dt)%13000;};
}

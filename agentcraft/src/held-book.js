import * as T from 'three';
import {images} from './materials.js';
import {bitmap,packMaterial} from './makeup.js';

// Minecraft's generated item model gives an item sprite a one-texel rim.
export function createHeldBook(){
    const img=images.book, surface=document.createElement('canvas');
    surface.width=img.width;surface.height=img.height;
    const g=surface.getContext('2d');g.drawImage(img,0,0);
    const pixels=g.getImageData(0,0,img.width,img.height).data;
    const n=img.width,at=(x,y)=>x>=0&&y>=0&&x<n&&y<n&&pixels[(y*n+x)*4+3]>0;
    const pos=[],uv=[],indices=[];
    function quad(points,coords){
        const i=pos.length/3;pos.push(...points.flat());uv.push(...coords.flat());
        indices.push(i,i+1,i+2,i,i+2,i+3);
    }
    const z=.03125;
    for(const side of [1,-1]){
        const face=[[-.5,-.5,z*side],[.5,-.5,z*side],[.5,.5,z*side],[-.5,.5,z*side]];
        const tex=[[0,0],[1,0],[1,1],[0,1]];
        quad(side>0?face:face.reverse(),side>0?tex:tex.reverse());
    }
    for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(at(x,y)){
        const l=x/n-.5,r=(x+1)/n-.5,t=.5-y/n,b=.5-(y+1)/n;
        for(const [dx,dy,a,c] of [[-1,0,[l,b],[l,t]],[1,0,[r,t],[r,b]],[0,-1,[l,t],[r,t]],[0,1,[r,b],[l,b]]]){
            if(at(x+dx,y+dy))continue;
            quad([[...a,-z],[...c,-z],[...c,z],[...a,z]],Array(4).fill([(x+.5)/n,1-(y+.5)/n]));
        }
    }
    const geom=new T.BufferGeometry();
    geom.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    geom.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    geom.setIndex(indices);geom.computeVertexNormals();
    const material=packMaterial('gbuffers_hand',bitmap('book'),{side:T.DoubleSide});
    material.uniforms.acBlockLight.value=.82;
    const held=new T.Group();
    held.rotation.set(-.11,-.26,-.12);
    const cover=new T.Mesh(geom,material);
    cover.scale.setScalar(.85);
    cover.position.set(-.17,.18,-.035);
    held.add(cover);

    const arm=new T.Group();
    arm.position.set(.16,-.05,.055);
    arm.rotation.set(-.57,.10,.28);
    held.add(arm);
    const hand=new T.Mesh(new T.BoxGeometry(.30,.34,.31),armMaterial(false));
    hand.position.y=.02;
    arm.add(hand);
    const sleeve=new T.Mesh(new T.BoxGeometry(.337,.85,.348),armMaterial(true));
    sleeve.position.y=-.513;
    arm.add(sleeve);
    return held;
}

// Original pixel-knit sleeve and skin tiles for the first-person model.
function armMaterial(sleeve){
    const w=8,h=16,rgba=new Uint8Array(w*h*4);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        let rgb=sleeve?[56,77,91]:[217,161,125];
        if(sleeve){
            const zig=Math.abs(x%4-2);
            if(y===12||y===5+zig)rgb=[216,218,191];
            if(y===10||y===3+zig)rgb=[152,58,50];
        }
        const shade=(x*7+y*13+x*y*3)%11-5,k=(y*w+x)*4;
        for(let c=0;c<3;c++)rgba[k+c]=rgb[c]+shade;
        rgba[k+3]=255;
    }
    const tex=new T.DataTexture(rgba,w,h);
    tex.magFilter=tex.minFilter=T.NearestFilter;tex.needsUpdate=true;
    const mat=packMaterial('gbuffers_hand',tex);
    mat.uniforms.acBlockLight.value=.77;
    return mat;
}

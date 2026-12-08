import {random} from './materials.js';
const alphabet={
 A:['01110','11011','11011','11111','11011','11011','11011'],G:['01111','11000','11000','11011','11001','11011','01111'],E:['11111','11000','11000','11110','11000','11000','11111'],N:['11001','11101','11101','11111','11011','11011','11001'],T:['11111','11111','01100','01100','01100','01100','01100'],C:['01111','11000','11000','11000','11000','11000','01111'],R:['11110','11011','11011','11110','11100','11010','11011'],F:['11111','11000','11000','11110','11000','11000','11000']
};
export function drawLogo(canvas){
 const word='AGENTCRAFT',unit=6,w=(word.length*6-1)*unit,h=7*unit;
 canvas.width=w+8;canvas.height=h+17;const g=canvas.getContext('2d');
 const mask=new Uint8Array(w*h),r=random(4172);
 for(let i=0;i<word.length;i++)alphabet[word[i]].forEach((row,y)=>[...row].forEach((b,x)=>{
   if(b==='1')for(let a=0;a<unit;a++)for(let j=0;j<unit;j++)mask[(y*unit+j)*w+(i*6+x)*unit+a]=1;
 }));
 const at=(x,y)=>x>=0&&x<w&&y>=0&&y<h&&mask[y*w+x];
 for(let depth of [11,0])for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(at(x,y)){
   g.fillStyle='#252725';g.fillRect(x+2+(depth>>2),y+1+depth,3,3);
 }
 for(let depth=11;depth>=0;depth--)for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   if(!at(x,y))continue;
   let px=x+3+(depth>>2),py=y+2+depth;
   let v=depth?69-depth*2+(x%5):207-y*.6+(r()-.5)*36;
   if(!depth){if(!at(x-1,y)||!at(x,y-1))v+=32;else if(!at(x+1,y)||!at(x,y+1))v-=50;}
   g.fillStyle='rgb('+[v,v,v-3].map(Math.round).join(',')+')';g.fillRect(px,py,1,1);
 }
 // Short branching fractures remain inside the stone faces.
 for(let i=0;i<56;i++){
   let x=r()*w|0,y=r()*h|0,len=2+(r()*7|0);
   for(let j=0;j<len;j++){if(!at(x,y)||!at(x+1,y))break;
     g.fillStyle='#666660';g.fillRect(x+3,y+2,1,1);g.fillStyle='#dddcd4';g.fillRect(x+4,y+2,1,1);y++;if(r()<.6)x+=r()<.65?-1:1;
   }
 }
}


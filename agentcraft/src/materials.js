import * as T from 'three';
export const B={ air:0,grass:1,dirt:2,stone:3,log:4,leaves:5,planks:6,cobble:7,sand:8,brick:9,water:10,snow:11,roof:12,path:13,bench:14,shelf:15,bedrock:16,spruceLog:17,spruceLeaves:18 };
export const slots=[B.grass,B.stone,B.log,B.planks,B.cobble,B.leaves,B.sand,B.brick,B.dirt];
export const names=['Воздух','Дёрн','Земля','Камень','Дубовое бревно','Дубовая листва','Дубовые доски','Булыжник','Песок','Кирпичи','Вода','Снег','Еловые доски','Тропинка','Верстак','Книжная полка','Коренная порода','Еловое бревно','Хвоя'];
export function random(seed){return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};}
export const images={};
export function imageURL(key){return EMBEDDED_IMAGES[key];}
function canvas(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c;}
const tiles=['grass_block_top','grass_block_side','dirt','stone','oak_log','oak_log_top','oak_leaves','oak_planks','cobblestone','sand','bricks','water_still','snow','spruce_planks','dirt_path_top','dirt_path_side','crafting_table_top','crafting_table_front','crafting_table_side','bookshelf','bedrock','spruce_log','spruce_log_top','spruce_leaves'];
const crop={};
const models=[null,['grass_block_side','grass_block_top','dirt'],'dirt','stone',['oak_log','oak_log_top','oak_log_top'],'oak_leaves','oak_planks','cobblestone','sand','bricks','water_still','snow','spruce_planks',['dirt_path_side','dirt_path_top','dirt'],['crafting_table_side','crafting_table_top','oak_planks'],['bookshelf','oak_planks','oak_planks'],'bedrock',['spruce_log','spruce_log_top','spruce_log_top'],'spruce_leaves'];
function face(id,ny,side){
 if(id===B.bench&&ny===0&&(side===1||side===5))return 'crafting_table_front'; // west and north
 const m=models[id];return Array.isArray(m)?m[ny===1?1:ny===-1?2:0]:m;
}
const stride=32,atlas=canvas(256,128),flowers=canvas(64,16);
function texture(image){const tex=new T.CanvasTexture(image);// MakeUp samples Minecraft's atlas as untagged RGBA8 and applies its own output curve.
 tex.colorSpace=T.NoColorSpace;tex.magFilter=T.NearestFilter;tex.minFilter=T.NearestMipmapLinearFilter;return tex;}
export const atlasTexture=texture(atlas),plantTexture=texture(flowers);
export function uvRect(id,ny,side){
 const i=tiles.indexOf(face(id,ny,side)),x=(i%8)*stride+8,y=(i>>3)*stride+8;
 const cropTop=id===B.path&&ny===0?1:0;
 return [x/256,1-(y+16)/128,(x+16)/256,1-(y+cropTop)/128];
}
function sampleBiome(map){
 const c=canvas(256,256),g=c.getContext('2d');g.drawImage(images[map],0,0);
 // Plains biome temperature 0.8, downfall 0.4. Java multiplies downfall by temperature.
 return g.getImageData(Math.floor((1-.8)*255),Math.floor((1-.4*.8)*255),1,1).data;
}
function tile(key,tint){
 const c=canvas(16,16),g=c.getContext('2d');g.drawImage(images[key],0,0,16,16,0,0,16,16);
 if(tint){const data=g.getImageData(0,0,16,16);for(let i=0;i<data.data.length;i+=4)for(let j=0;j<3;j++)data.data[i+j]*=tint[j]/255;g.putImageData(data,0,0);}
 return c;
}
export async function loadImages(){
 await Promise.all(Object.entries(EMBEDDED_IMAGES).map(async([key,url])=>{const img=new Image();img.src=url;await img.decode();images[key]=img;}));
 const grass=sampleBiome('grass'),foliage=sampleBiome('foliage'),g=atlas.getContext('2d');
 for(const [i,name] of tiles.entries()){
   const c=tile(name,name==='spruce_leaves'?[97,153,97]:name==='oak_leaves'?foliage:name==='grass_block_top'?grass:null);
   if(name==='grass_block_side')c.getContext('2d').drawImage(tile('grass_block_side_overlay',grass),0,0);
   crop[name]=c;const x=(i%8)*stride,y=(i>>3)*stride;
   // Wrap the original tile into its gutter so mipmaps never sample an unrelated block.
   g.save();g.beginPath();g.rect(x,y,stride,stride);g.clip();
   for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)g.drawImage(c,x+8+dx*16,y+8+dy*16);
   g.restore();
 }
 for(const [i,name] of ['short_grass','poppy','dandelion','oxeye_daisy'].entries())flowers.getContext('2d').drawImage(tile(name,i===0?grass:null),i*16,0);
 atlasTexture.needsUpdate=plantTexture.needsUpdate=true;
}
export function icon(id){
 const c=canvas(32,34),g=c.getContext('2d');g.imageSmoothingEnabled=false;
 const draw=(ny,m,shade)=>{let img=crop[face(id,ny)];g.setTransform(...m);g.drawImage(img,0,0);if(shade){g.globalCompositeOperation='source-atop';g.fillStyle='rgba(0,0,0,'+shade+')';g.fillRect(0,0,16,16);g.globalCompositeOperation='source-over';}};
 draw(1,[.88,.43,-.88,.43,16,1],0);draw(0,[.88,.43,0,1,2,8],.12);draw(0,[.88,-.43,0,1,16,15],.31);return c;
}


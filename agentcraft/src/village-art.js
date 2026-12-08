import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bitmap, packMaterial } from './makeup.js';
import { random } from './materials.js';

// Small repeating tiles keep the wood grain and stitches the same size on every wall.
const swatches = {
    fir:[40,84,71],firTip:[56,109,88],frost:'snow',berryLamp:[255,81,62],amberLamp:[255,216,120],mintLamp:[130,234,201],
    oak: 'oak_planks', beam: 'spruce_log', dark: 'spruce_planks', brick: 'bricks',
    stone: 'cobblestone', leaves: 'oak_leaves',
    plaster: [239,213,167], chalk: [250,231,190], sage: [157,183,148],
    clay: [173,78,50,'tile'], slate: [57,111,113,'tile'], honey: [190,131,63,'tile'],
    wine: [163,57,51,'cloth'], cream: [254,219,157,'cloth'], teal: [59,130,124,'cloth'],
    gold: [223,160,63], iron: [65,62,57], glass: [255,201,101], flame: [255,235,153],
    moss: [89,138,69], fern: [111,151,72], pink: [226,126,126], white: [255,236,202],
    violet: [151,126,199], water: [76,146,153], rope: [139,103,63],
    ivory:[255,244,226], snow:[247,245,242], ink:[39,33,40], caramel:[216,168,111],
    blond:[248,213,163], coral:[238,161,155], blush:[252,197,189], plush:[246,187,179],
    rose:[211,140,146], iris:[193,100,55], silver:[158,170,176], charcoal:[69,72,82],
    skin: [195,143,100], tan: [151,99,66], brow: [69,48,35], boots: [76,59,48],
    apron: [222,201,160,'cloth'], dusk: [86,95,128,'cloth'], olive: [114,133,81,'cloth']
};
const materials = new Map();
function material(key) {
    if (materials.has(key)) return materials.get(key);
    const color = swatches[key];
    let texture;
    if (typeof color === 'string') texture = bitmap(color, {repeat:true});
    else {
        const pixels = new Uint8Array(16 * 16 * 4);
        const rng = random(911);
        for (let y=0; y<16; y++) for (let x=0; x<16; x++) {
            let shade = .98 + rng() * .055;
            if (color[3] === 'tile') {
                const joint = (x + (y < 8 ? 4 : 0)) % 8;
                if (y % 8 === 0 || joint === 0) shade *= .77;
                else if (y % 8 === 1) shade *= 1.12;
            } else if (color[3] === 'cloth' && (x + 2*y) % 7 === 0) shade *= .91;
            const i = (16*y+x)*4;
            for (let k=0;k<3;k++) pixels[i+k] = Math.min(255,Math.round(color[k]*shade));
            pixels[i+3] = 255;
        }
        texture = new T.DataTexture(pixels,16,16);
        texture.wrapS = texture.wrapT = T.RepeatWrapping;
        texture.magFilter = T.NearestFilter;
        texture.minFilter = T.NearestMipmapLinearFilter;
        texture.generateMipmaps = texture.needsUpdate = true;
    }
    const mat = packMaterial('gbuffers_entities',texture);
    if (key === 'flame' || key === 'glass') mat.uniforms.acBlockLight = {value:key === 'flame' ? .97 : .88};
    if(key.endsWith('Lamp'))mat.uniforms.acBlockLight.value=.99;
    materials.set(key,mat);
    return mat;
}

export function group(parent,x=0,y=0,z=0,yaw=0) {
    const part = new T.Group();
    part.position.set(x,y,z);
    part.rotation.y = yaw;
    parent.add(part);
    return part;
}
export function box(parent,key,x,y,z,w,h,d,solid=false) {
    const geometry = new T.BoxGeometry(w,h,d);
    const uv = geometry.attributes.uv;
    for (let i=0;i<uv.count;i++) {
        const face = Math.floor(i/4);
        uv.setXY(i, uv.getX(i)*(face<2 ? d : w), uv.getY(i)*(face===2 || face===3 ? d : h));
    }
    const mesh = new T.Mesh(geometry,material(key));
    mesh.position.set(x,y,z);
    mesh.userData.solid = solid;
    if(key==='flame'||key==='glass')mesh.userData.glow=key==='flame'?7:4;
    if(key.endsWith('Lamp'))mesh.userData.glow=key==='amberLamp'?4:4.7;
    if(mesh.userData.glow)mesh.userData.emitter=key;
    parent.add(mesh);
    return mesh;
}
export function bar(parent,key,a,b,width) {
    const delta = new T.Vector3(...b).sub(new T.Vector3(...a));
    const mesh = box(parent,key,(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,width,delta.length(),width);
    mesh.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),delta.normalize());
    return mesh;
}

// All stationary details of a material use one draw call. Animated pivots are baked separately.
export function bake(root,colliders) {
    root.updateWorldMatrix(true,true);
    const inverse = root.matrixWorld.clone().invert();
    const batches = new Map();
    root.traverse(part=>{
        if (!part.isMesh) return;
        if (colliders && part.userData.solid) colliders.push(new T.Box3().setFromObject(part));
        part.geometry.applyMatrix4(new T.Matrix4().multiplyMatrices(inverse,part.matrixWorld));
        if (!batches.has(part.material)) batches.set(part.material,[]);
        batches.get(part.material).push(part.geometry);
    });
    root.clear();
    for (const [mat,parts] of batches) {
        const geometry = mergeGeometries(parts,false);
        for (const part of parts) part.dispose();
        root.add(new T.Mesh(geometry,mat));
    }
}
export function lamp(parent,x,y,z) {
    box(parent,'iron',x,y+.29,z,.15,.15,.13);
    box(parent,'iron',x,y+.17,z,.35,.08,.34);
    box(parent,'flame',x,y-.025,z,.245,.31,.245);
    for(const dx of [-.135,.135]) for(const dz of [-.135,.135])
        box(parent,'iron',x+dx,y-.02,z+dz,.035,.32,.035);
    box(parent,'iron',x,y-.20,z,.32,.07,.32);
}

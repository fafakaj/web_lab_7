import * as T from 'three';
import {images} from './materials.js';

// One set of Iris-style inputs for the Overworld. Each material can bind its own atlas.
const inputs={};
function uniform(key,value){if(!inputs[key])inputs[key]={value};else inputs[key].value=value;return inputs[key];}
for(const [k,v] of Object.entries({dayMoment:.516,dayMixer:0,nightMixer:.34,dayNightMix:1,volumetricDayMixer:2.65,worldTime:12384,moonPhase:0,eyeBrightnessSmooth:new Int32Array([0,240]),rainStrength:0,nightVision:0,blindness:0,darknessFactor:0,darknessLightFactor:0,heldItemId:0,heldItemId2:0,entityId:0,entityColor:new T.Vector4(0,0,0,0),isEyeInWater:0,frameCounter:0,frameMod:0,ditherShift:0,frameTime:1/60,frameTimeCounter:0,viewWidth:1,viewHeight:1,pixelSizeX:1,pixelSizeY:1,aspectRatioInverse:1,softLod:1,fovYInverse:1,near:.04,far:230}))uniform(k,v);
for(const k of ['gbufferProjection','gbufferProjectionInverse','gbufferModelView','gbufferModelViewInverse','gbufferPreviousProjection','gbufferPreviousModelView','shadowProjection','shadowProjectionInverse','shadowModelView','shadowModelViewInverse'])uniform(k,new T.Matrix4());
for(const k of ['cameraPosition','previousCameraPosition','sunPosition','moonPosition','shadowLightPosition'])uniform(k,new T.Vector3());
for(const k of ['taaOffset','fixedTaaCorrection'])uniform(k,new T.Vector2());
for(const k of ['noisetex','gaux1','gaux2','gaux3','gaux4','colortex0','colortex1','colortex2','colortex3','colortex5','depthtex0','depthtex1','shadowtex1'])uniform(k,null);

// Sample one static light map for lanterns and windows, including on moving residents.
uniform('acVillageLight',null);
export function lightVillage(root){
 const side=64,pixels=new Uint8Array(side*side*4),point=new T.Vector3();
 root.updateWorldMatrix(true,true);
 root.traverse(part=>{
  if(!part.userData.glow)return;
  part.getWorldPosition(point);
  const x=point.x-32,z=point.z-48,r=part.userData.glow;
  for(let j=Math.max(0,Math.floor(z-r));j<=Math.min(side-1,Math.ceil(z+r));j++)
   for(let i=Math.max(0,Math.floor(x-r));i<=Math.min(side-1,Math.ceil(x+r));i++){
    const power=Math.round(230*(1-Math.hypot(i+.5-x,j+.5-z)/r)),offset=(j*side+i)*4;
    if(power>pixels[offset]){pixels[offset]=power;pixels[offset+1]=Math.round(point.y*4);}
   }
 });
 const map=new T.DataTexture(pixels,side,side);
 map.minFilter=map.magFilter=T.LinearFilter;map.needsUpdate=true;
 uniform('acVillageLight',map);
}
export function packMaterial(program,tex,opts={}){
 const m=new T.RawShaderMaterial({...MAKEUP_PROGRAMS[program],glslVersion:T.GLSL3,uniforms:{...inputs,tex:{value:tex},acBlockLight:{value:0}},...opts});
 m.name='MakeUp / '+program;
 m.defaultAttributeValues={color:[1,1,1],uv:[0,0],mc_Entity:[0,0,0,0],mc_midTexCoord:[0,.5,0,0],at_tangent:[1,0,0,1],normal:[0,1,0]};
 return m;
}
export function bitmap(name,{smooth=false,repeat=false}={}){
 const tex=new T.Texture(images[name]);tex.magFilter=smooth?T.LinearFilter:T.NearestFilter;tex.minFilter=smooth?T.LinearMipmapLinearFilter:T.NearestMipmapLinearFilter;
 if(repeat)tex.wrapS=tex.wrapT=T.RepeatWrapping;
 tex.needsUpdate=true;return tex;
}
function buffer(count,depth=false,mips=false,type=T.HalfFloatType){
 const rt=new T.WebGLRenderTarget(1,1,{count,depthBuffer:depth,type});
 for(const tex of rt.textures){tex.generateMipmaps=mips;tex.minFilter=mips?T.LinearMipmapLinearFilter:T.LinearFilter;}
 if(depth)rt.depthTexture=new T.DepthTexture(1,1,T.UnsignedIntType);
 return rt;
}

const screenVertex='in vec3 position;in vec2 uv;out vec2 st;void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}';
function transfer(depth){
 return new T.RawShaderMaterial({glslVersion:T.GLSL3,depthWrite:depth,depthTest:depth,depthFunc:T.AlwaysDepth,
  uniforms:{source:{value:null},mask:{value:null},zbuffer:{value:null}},vertexShader:screenVertex,
  fragmentShader:'precision highp float;in vec2 st;uniform sampler2D source,mask,zbuffer;layout(location=0) out vec4 dst;layout(location=1) out vec4 aux;void main(){dst=texture(source,st);aux=texture(mask,st);'+(depth?'gl_FragDepth=texture(zbuffer,st).r;':'')+'}'});
}
export function packRenderer(renderer,scene,camera){
 const hdr=renderer.extensions.has('EXT_color_buffer_float')?T.HalfFloatType:T.UnsignedByteType;
 const rt=(n,d=false,m=false)=>buffer(n,d,m,hdr);
 const sky=rt(2),opaque=rt(2,true),deferred=rt(2),trans=rt(2,true,true),bloom=rt(3,false,true),blur=rt(1),history=[rt(3),rt(3)];
 const exposure=rt(1);
 const shadow=buffer(1,true,false,T.UnsignedByteType);shadow.setSize(300,300);
 shadow.depthTexture.compareFunction=T.LessEqualCompare;shadow.depthTexture.minFilter=shadow.depthTexture.magFilter=T.LinearFilter;
 const shadowMat=packMaterial('shadow',null);shadowMat.side=T.DoubleSide;
 shadowMat.onBeforeRender=(_r,_s,_c,_g,obj)=>{shadowMat.uniforms.tex.value=obj.material.uniforms?.tex?.value;shadowMat.uniformsNeedUpdate=true;};
 const sunDir=new T.Vector3(-.36,.21,-.91).normalize(),shadowEye=new T.OrthographicCamera(-75,75,75,-75,.1,325);
 const sun=new T.Mesh(new T.PlaneGeometry(33,33),packMaterial('gbuffers_skytextured',bitmap('sun'),{depthWrite:false,transparent:true,blending:T.AdditiveBlending}));
 sun.layers.set(2);sun.renderOrder=-2;scene.add(sun);
 const quad=new T.Mesh(new T.PlaneGeometry(2,2)),screen=new T.Scene(),eye=new T.OrthographicCamera(-1,1,1,-1,0,2);
 quad.frustumCulled=false;screen.add(quad);
 const passes=Object.fromEntries(['prepare','deferred','composite','composite1','composite2','final'].map(k=>[k,packMaterial(k,null,{depthTest:false,depthWrite:false})]));
 const copy=transfer(false),copyDepth=transfer(true);
 const one=new T.DataTexture(new Uint8Array([255,255,255,255]),1,1);one.needsUpdate=true;
 const zero=new T.DataTexture(new Uint8Array([0,0,0,255]),1,1);zero.needsUpdate=true;
 const exposureCopy=new T.RawShaderMaterial({glslVersion:T.GLSL3,vertexShader:screenVertex,fragmentShader:'precision highp float;uniform sampler2D source;out vec4 result;void main(){result=texture(source,vec2(.5));}',uniforms:{source:{value:null}},depthTest:false,depthWrite:false});
 uniform('noisetex',bitmap('water_256_RG_8bit',{smooth:true,repeat:true}));
 uniform('gaux2',bitmap('clouds_natural_512_R_8bit',{smooth:true,repeat:true}));
 const screenSize=new T.Vector2();let width=0,height=0,frame=0,hasHistory=false;
 const shadowRelative=new T.Matrix4(),center=new T.Vector3(),worldSun=new T.Vector3();
 const jitterX=[1,-1,-1,1,1,-1,-1,1,1,-1,-1,1,1,-1,-1,1],jitterY=[1,-1,1,-1,-1,1,-1,1,1,-1,1,-1,-1,1,-1,1];
 function draw(material,target){quad.material=material;renderer.setRenderTarget(target);renderer.render(screen,eye);}
 function bind(map){for(const [name,value] of Object.entries(map))uniform(name,value);}
 function bindCamera(c){
  c.updateMatrixWorld();inputs.gbufferProjection.value.copy(c.projectionMatrix);inputs.gbufferProjectionInverse.value.copy(c.projectionMatrixInverse);
  inputs.gbufferModelView.value.extractRotation(c.matrixWorldInverse);inputs.gbufferModelViewInverse.value.extractRotation(c.matrixWorld);
 }
 return function render(heldScene,heldCamera,time,dt,underwater){
  renderer.getDrawingBufferSize(screenSize);
  if(width!==screenSize.x||height!==screenSize.y){
   width=screenSize.x;height=screenSize.y;for(const b of [sky,opaque,deferred,trans,bloom,blur,...history])b.setSize(width,height);
   bind({viewWidth:width,viewHeight:height,pixelSizeX:1/width,pixelSizeY:1/height,aspectRatioInverse:height/width,softLod:Math.max(0,Math.log2(height/128))});hasHistory=false;
  }
  bindCamera(camera);const pos=camera.position;
  if(!hasHistory){inputs.previousCameraPosition.value.copy(pos);inputs.gbufferPreviousProjection.value.copy(camera.projectionMatrix);inputs.gbufferPreviousModelView.value.copy(inputs.gbufferModelView.value);}
  const mod=frame%16;inputs.taaOffset.value.set(jitterX[mod]*.5/width,jitterY[mod]*.5/height);inputs.fixedTaaCorrection.value.set(.51/width,.51/height);
  bind({cameraPosition:pos,frameCounter:frame,frameMod:mod,frameTime:Math.max(dt,.001),frameTimeCounter:time,ditherShift:(frame*.61803398875)%1,near:camera.near,far:camera.far,fovYInverse:.5/Math.atan(1/camera.projectionMatrix.elements[5]),isEyeInWater:+underwater,gaux3:hasHistory?exposure.texture:one});
  inputs.sunPosition.value.copy(sunDir).transformDirection(camera.matrixWorldInverse).multiplyScalar(100);inputs.moonPosition.value.copy(inputs.sunPosition.value).negate();inputs.shadowLightPosition.value.copy(inputs.sunPosition.value);
  center.set(Math.round(pos.x),Math.round(pos.y),Math.round(pos.z));shadowEye.position.copy(center).addScaledVector(sunDir,149);shadowEye.lookAt(center);shadowEye.updateMatrixWorld();
  inputs.shadowProjection.value.copy(shadowEye.projectionMatrix);inputs.shadowProjectionInverse.value.copy(shadowEye.projectionMatrixInverse);
  shadowRelative.makeTranslation(pos.x,pos.y,pos.z);inputs.shadowModelView.value.multiplyMatrices(shadowEye.matrixWorldInverse,shadowRelative);inputs.shadowModelViewInverse.value.copy(inputs.shadowModelView.value).invert();
  scene.overrideMaterial=shadowMat;renderer.setRenderTarget(shadow);renderer.clear();renderer.render(scene,shadowEye);scene.overrideMaterial=null;
  bind({shadowtex1:shadow.depthTexture});
  draw(passes.prepare,sky);bind({gaux4:sky.textures[1]});
  renderer.setRenderTarget(opaque);renderer.clear();copy.uniforms.source.value=sky.texture;copy.uniforms.mask.value=zero;draw(copy,opaque);
  sun.position.copy(pos).addScaledVector(sunDir,167);sun.lookAt(worldSun.copy(pos));
  camera.layers.set(0);camera.layers.enable(2);renderer.render(scene,camera);
  bind({colortex1:opaque.texture,colortex2:opaque.textures[1],depthtex0:opaque.depthTexture,depthtex1:opaque.depthTexture});
  draw(passes.deferred,deferred);
  copyDepth.uniforms.source.value=deferred.texture;copyDepth.uniforms.mask.value=opaque.textures[1];copyDepth.uniforms.zbuffer.value=opaque.depthTexture;
  draw(copyDepth,trans);bind({gaux1:deferred.textures[1]});
  camera.layers.set(1);renderer.render(scene,camera);camera.layers.set(0);
  if(heldScene){renderer.render(heldScene,heldCamera);}
  bind({depthtex0:trans.depthTexture,colortex1:trans.texture,colortex2:trans.textures[1]});
  draw(passes.composite,bloom);bind({colortex0:bloom.texture,colortex1:bloom.textures[1],gaux3:bloom.textures[2]});
  draw(passes.composite1,blur);
  const old=history[(frame+1)%2],next=history[frame%2];
  bind({colortex1:blur.texture,colortex3:hasHistory?old.textures[1]:blur.texture,colortex5:hasHistory?old.textures[2]:zero});
  draw(passes.composite2,next);bind({colortex1:next.texture});
  draw(passes.final,null);
  exposureCopy.uniforms.source.value=bloom.textures[2];draw(exposureCopy,exposure);renderer.setRenderTarget(null);
  inputs.previousCameraPosition.value.copy(pos);inputs.gbufferPreviousProjection.value.copy(camera.projectionMatrix);inputs.gbufferPreviousModelView.value.copy(inputs.gbufferModelView.value);frame++;hasHistory=true;
 };
}

"""Expand MakeUp's original includes and its Low preset for the WebGL 2 host."""
import functools
import json
from pathlib import Path
import re
import subprocess

root = Path(__file__).parent / "src/assets/makeup"
profile = re.search(r"^profile.low=(.*)$", (root/"shaders.properties").read_text(), re.M)[1].split()
options = {}
for option in profile:
    key, _, val = option.lstrip("!").partition("=")
    options[key] = None if option.startswith("!") else val

@functools.cache
def expand(path):
    source = (root/path).read_text()
    if path == "lib/config.glsl":
        def setting(m):
            name = m[1]
            if name not in options:
                return m[0]
            val = options[name]
            return "" if val is None else "#define " + name + " " + val
        source = re.sub(r"^(?://\s*)?#define\s+(\w+)[^\n]*", setting, source, flags=re.M)
    source = re.sub(r"^#(?:version|extension).*", "", source, flags=re.M)
    return re.sub(r'^\s*#include\s+"/([^"]+)"[^\n]*', lambda m:expand(m[1]), source, flags=re.M)

def convert(path):
    stage = path.suffix == ".vsh"
    text = subprocess.run(["cpp","-P","-undef","-nostdinc","-DMC_VERSION=12101","-DIS_IRIS=1","-"],
        input=expand(path.as_posix()), text=True, capture_output=True, check=True).stdout
    text = re.sub(r"(\d(?:\.\d*)?)f\b",r"\1",text)
    text = re.sub(r"\btexture2DLod\b","textureLod",text)
    text = re.sub(r"\btexture2D\b","texture",text)
    text = re.sub(r"shadow2D\(([^,]+),\s*([^;]+?)\)\.r",r"texture(\1, \2)",text)
    # GLSL 1.20 desktop permits implicit int-to-float promotions; GLSL ES requires casts.
    casts = {
        "frameMod *": "float(frameMod) *",
        "4.0 - moonPhase": "4.0 - float(moonPhase)",
        "i + dither": "float(i) + dither",
        ", texcoord, 0)": ", texcoord, 0.0)",
        "light / 4;": "light / 4.0;",
        "1.0 / 5;": "1.0 / 5.0;",
        " / shadowMapResolution": " / float(shadowMapResolution)",
        "blockEntityId == 10091.0": "blockEntityId == 10091",
        "+ 48)": "+ 48.0)",
        "ambientOcclusion /= 5;": "ambientOcclusion /= 5.0;",
        "noiseBaseScale = 5;": "noiseBaseScale = 5.0;",
        " / samples;": " / float(samples);",
        "int(10 * 0.5)": "int(10.0 * 0.5)",
    }
    for old, new in casts.items():
        text = text.replace(old, new)
    text = text.replace("varying ", "out " if stage else "in ").replace("attribute ","in ")
    text = text.replace("gl_FogFragCoord","acFog").replace("gl_MultiTexCoord1","acLightUV()").replace("gl_MultiTexCoord0","acUV()")
    text = text.replace("gl_TextureMatrix[0]","mat4(1.)").replace("gl_TextureMatrix[1]","mat4(1.)")
    text = text.replace("gl_ModelViewProjectionMatrix","(projectionMatrix*modelViewMatrix)").replace("gl_ModelViewMatrix","modelViewMatrix")
    text = text.replace("gl_ProjectionMatrix","projectionMatrix").replace("gl_NormalMatrix","normalMatrix")
    text = text.replace("gl_Vertex","acVertex()").replace("gl_Color","acColor()").replace("gl_Normal","acNormal()")
    text=text.replace("in int blockEntityId;","const int blockEntityId=0;")
    text=text.replace("acUV().t < mc_midTexCoord.t","acUV().t > mc_midTexCoord.t")
    header="precision highp float;\nprecision highp int;\nprecision highp sampler2DShadow;\n"
    if stage:
        header += """in vec3 position, normal, color;
in vec2 uv;
uniform mat4 projectionMatrix, modelViewMatrix;
uniform mat3 normalMatrix;
out float acFog;
vec4 acVertex(){return vec4(position,1.);}
vec3 acNormal(){return normal;}
vec4 acColor(){return vec4(color,1.);}
vec4 acUV(){return vec4(uv,0.,1.);}
uniform float acBlockLight;
"""
        if path.stem in ("gbuffers_terrain", "gbuffers_entities", "gbuffers_water"):
            header += """
uniform mat4 modelMatrix;
uniform sampler2D acVillageLight;
vec4 acLightUV(){
    vec3 world = (modelMatrix * vec4(position,1.)).xyz;
    vec2 pool = textureLod(acVillageLight,(world.xz-vec2(32.,48.))/64.,0.).rg;
    float lamp = max(0.,pool.r-abs(world.y-pool.g*63.75)*.046);
    return vec4(max(.03125,max(acBlockLight,lamp)),.96875,0.,1.);
}"""
        else:
            header += "vec4 acLightUV(){return vec4(max(.03125,acBlockLight),.96875,0.,1.);}\n"
    else:
        header += "in float acFog;\n"
        for i in sorted(set(re.findall(r"gl_FragData\[(\d+)\]",text))):
            header += f"layout(location={i}) out vec4 acOutput{i};\n"
            text=text.replace(f"gl_FragData[{i}]",f"acOutput{i}")
        if path.stem in ("gbuffers_terrain","gbuffers_skytextured"):
            header+="layout(location=1) out vec4 acMask;\n"
            text=re.sub(r"}\s*$","acMask=vec4(0.);\n}",text)
        # Legacy alpha testing is a fixed-function input supplied by the game.
        if path.stem.startswith("gbuffers_") or path.stem=="shadow":
            text=re.sub(r"}\s*$","if(acOutput0.a<.1)discard;\n}",text)
    return header+text

programs={}
for path in sorted((root/"world0").glob("*")):
    programs.setdefault(path.stem,{})["vertexShader" if path.suffix==".vsh" else "fragmentShader"]=convert(path.relative_to(root))
print(json.dumps(programs,separators=(",",":")))

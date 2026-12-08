#include "/lib/config.glsl"

/* Color utils */

#ifdef THE_END
    #include "/lib/color_utils_end.glsl"
#elif defined NETHER
    #include "/lib/color_utils_nether.glsl"
#else
    #include "/lib/color_utils.glsl"
#endif

/* Uniforms */

uniform mat4 gbufferProjectionInverse;
uniform mat4 gbufferModelViewInverse;
uniform float pixelSizeX;
uniform float pixelSizeY;
uniform float rainStrength;

/* Ins / Outs */

varying vec3 upVector;
varying vec3 zenithSkyColor;
varying vec3 horizonSkyColor;

/* Utility functions */

#include "/lib/dither.glsl"

// MAIN FUNCTION ------------------

void main() {
    #if defined THE_END || defined NETHER
        vec3 blockColor = ZENITH_DAY_COLOR;
    #else

        #if AA_TYPE > 0
            float dither = shiftedRDither(gl_FragCoord.xy);
        #else
            float dither = dither13(gl_FragCoord.xy);
        #endif

        dither = (dither - .5) * 0.0625;

        vec4 fragpos =
            gbufferProjectionInverse *
            (vec4(gl_FragCoord.xy * vec2(pixelSizeX, pixelSizeY), gl_FragCoord.z, 1.0) * 2.0 - 1.0);
        vec3 nfragpos = normalize(fragpos.xyz);
        float n_u = clamp(dot(nfragpos, upVector) + dither, 0.0, 1.0);
        vec3 blockColor =
            mix(horizonSkyColor, zenithSkyColor, smoothstep(0.0, 1.0, pow(n_u, 0.333)));

        blockColor = xyzToRgb(blockColor);
        vec3 ray = normalize((gbufferModelViewInverse * vec4(nfragpos, 0.0)).xyz);
        blockColor += mix(vec3(.016,.029,.064),vec3(.004,.008,.022),clamp(ray.y,0.,1.));
        if(ray.y > .06){
        vec2 atlas = vec2(atan(ray.z,ray.x)*0.15915494+0.5, asin(clamp(ray.y,-1.0,1.0))*0.31830989+0.5)*vec2(180.0,90.0);
        float seed = fract(sin(dot(floor(atlas),vec2(27.17,91.74)))*4375.13);
        vec2 center = .23+.54*fract(vec2(seed*19.17,seed*43.91));
        vec2 delta = abs(fract(atlas)-center);
        float stars = step(.922,seed)*(1.0-smoothstep(.047,.128,max(delta.x,delta.y)))*smoothstep(.06,.32,ray.y);
        blockColor += stars*vec3(.62,.75,.98);
        }
    #endif

    #include "/src/writebuffers.glsl"
}

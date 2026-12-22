#include <common>
#include <logdepthbuf_pars_fragment>

uniform float uInverseExposure;
varying vec3 vColor;

void main() {
    #include <logdepthbuf_fragment>
    vec2 offset = gl_PointCoord * 2.0 - 1.0;
    float glow = exp(-3.0 * dot(offset, offset)) - 0.05;
    if (glow <= 0.0) discard;
    gl_FragColor = vec4(vColor * glow * uInverseExposure, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}

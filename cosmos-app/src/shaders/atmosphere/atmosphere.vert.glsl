#include <common>
#include <logdepthbuf_pars_vertex>

uniform float uRadius;
varying vec3 vLocal;
varying vec3 vSolarLocal;

void main() {
    vLocal = position / uRadius;
    vSolarLocal = mat3(modelMatrix) * position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    #include <logdepthbuf_vertex>
}

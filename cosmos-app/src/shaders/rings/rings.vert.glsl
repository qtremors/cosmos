#include <common>
#include <logdepthbuf_pars_vertex>

uniform float uRadius;
varying vec3 vLocal;

void main() {
    vLocal = position / uRadius;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    #include <logdepthbuf_vertex>
}

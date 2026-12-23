#include <common>
#include <logdepthbuf_pars_vertex>

varying vec3 vBubble;

void main() {
    // The geometry is a sphere in units of the Schwarzschild radius.
    vBubble = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    #include <logdepthbuf_vertex>
}

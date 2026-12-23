#include <common>
#include <logdepthbuf_pars_vertex>

varying vec2 vUv;
varying vec3 vLocal;
varying vec3 vSolarLocal;

void main() {
    vUv = uv;
    vLocal = normalize(position);
    vSolarLocal = mat3(modelMatrix) * position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    #include <logdepthbuf_vertex>
}

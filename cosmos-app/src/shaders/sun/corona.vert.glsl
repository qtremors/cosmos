#include <common>
#include <logdepthbuf_pars_vertex>

varying vec2 vPlane;
varying vec3 vOffset;

void main() {
    // A camera-facing plane through the Sun's centre, in solar radii.
    vPlane = position.xy;
    vOffset = mat3(modelMatrix) * position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    #include <logdepthbuf_vertex>
}

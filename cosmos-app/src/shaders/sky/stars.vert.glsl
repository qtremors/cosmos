#include <common>
#include <logdepthbuf_pars_vertex>

attribute vec3 color;
attribute float magnitude;
uniform float uPixelRatio;
varying vec3 vColor;

void main() {
    // Compress the enormous real brightness range so that faint stars still register.
    float brightness = 2.2 * pow(10.0, -0.232 * (magnitude - 1.0));
    float size = 2.2 + 2.6 * smoothstep(3.5, -1.5, magnitude);
    vColor = color * brightness;
    // Directions only: catalogued stars are too distant for any parallax here.
    gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position * 200000.0, 1.0);
    gl_PointSize = size * uPixelRatio;
    #include <logdepthbuf_vertex>
}

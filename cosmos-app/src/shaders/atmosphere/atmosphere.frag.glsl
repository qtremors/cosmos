#include <common>
#include <logdepthbuf_pars_fragment>

// Lengths are in planet radii, in the planet's own flattened frame.
uniform vec3 uCamera;
uniform vec3 uSun;
uniform float uSunlight;
uniform float uTop;
uniform float uScaleHeight;
uniform vec3 uGas;
uniform vec3 uHaze;
uniform vec3 uHazeAbsorption;
uniform float uHazeForward;
varying vec3 vLocal;

// SCATTERING_PLACEHOLDER
float solarVisibility() { return 1.0; }

const int STEPS = 14;

void main() {
    #include <logdepthbuf_fragment>

    vec3 ray = normalize(vLocal - uCamera);
    // Measure from the point of closest approach, which stays accurate from far away.
    float middle = -dot(uCamera, ray);
    vec3 nearest = uCamera + ray * middle;
    float nearestSq = dot(nearest, nearest), topSq = uTop * uTop;
    if (nearestSq >= topSq) discard;
    float halfChord = sqrt(topSq - nearestSq);
    float start = max(-halfChord, -middle), end = halfChord;
    if (nearestSq < 1.0) {
        float ground = -sqrt(1.0 - nearestSq);
        if (ground > -middle) end = ground;
    }
    if (end <= start) discard;

    float x = 1.0 / uScaleHeight;
    float stepLength = (end - start) / float(STEPS);
    vec3 extinction = uGas + uHaze + uHazeAbsorption;
    float cosine = dot(ray, uSun);
    float g = uHazeForward;
    float gasPhase = 0.0596831 * (1.0 + cosine * cosine);
    float hazePhase = 0.0795775 * (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * cosine, 1.5);
    // Light scattered more than once arrives from every direction.
    vec3 scatter = uGas * (gasPhase + 0.03) + uHaze * (hazePhase + 0.03);

    vec3 light = vec3(0.0);
    float column = 0.0;
    for (int index = 0; index < STEPS; index++) {
        vec3 p = nearest + ray * (start + (float(index) + 0.5) * stepLength);
        float r = length(p), h = max(r - 1.0, 0.0) * x;
        float air = exp(-h) * stepLength * x;
        column += air * 0.5;
        light += air * exp(-extinction * (column + airColumn(x, h, dot(p, uSun) / r)));
        column += air * 0.5;
    }
    vec3 color = light * scatter * uSunlight * solarVisibility();
    float opacity = 1.0 - dot(exp(-extinction * column), vec3(0.2126, 0.7152, 0.0722));

    gl_FragColor = vec4(color, opacity);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}

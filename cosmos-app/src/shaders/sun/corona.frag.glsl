#include <common>
#include <logdepthbuf_pars_fragment>

uniform float uTime;
uniform float uLimb;
uniform float uFar;
uniform float uExtent;
uniform float uInverseExposure;
varying vec2 vPlane;
varying vec3 vOffset;

// NOISE_FUNCTIONS_PLACEHOLDER

void main() {
    #include <logdepthbuf_fragment>

    // Height above the visible edge, which perspective pushes outwards up close.
    float height = length(vPlane) / uLimb - 1.0;
    if (height < -0.03 || length(vPlane) > uExtent) discard;
    float h = max(height, 0.0);
    // Structure follows directions in space, so it turns correctly as the camera orbits.
    vec3 d = normalize(vOffset);
    float slow = uTime * 0.02;

    vec3 color = vec3(0.0);
    // Too small to resolve once the Sun is far away.
    if (uExtent < 24.0) {
        float streamers = 0.55 + 0.45 * snoise(d * 2.3 + slow) + 0.25 * snoise(d * 6.0 - vec3(h * 0.4 - slow));
        float rays = 0.92 + 0.13 * snoise(d * 13.0 + vec3(0.0, slow, h * 0.7));
        float corona = (0.42 * exp(-h * 9.0) + 0.11 * exp(-h * 2.4) + 0.02 * exp(-h * 0.8)) * max(streamers, 0.1) * rays;
        color = mix(vec3(1.0, 0.42, 0.14), vec3(1.0, 0.74, 0.54), smoothstep(0.0, 0.8, h)) * corona;

        if (h < 0.12) {
            // Prominences: arching ribbons of cool gas low over active regions.
            float region = smoothstep(0.30, 0.62, snoise(d * 3.1 + vec3(3.0, slow * 0.5, 0.0)));
            vec3 loop = d * 15.0 + vec3(0.0, h * 26.0 - uTime * 0.05, h * 14.0);
            float ribbon = pow(max(1.0 - abs(snoise(loop) + 0.45 * snoise(loop * 2.3)) * 1.7, 0.0), 2.0);
            float reach = 0.05 + 0.07 * (0.5 + 0.5 * snoise(d * 9.0 + 5.0));
            color += vec3(1.9, 0.42, 0.10) * ribbon * region * (1.0 - smoothstep(reach * 0.35, reach, h));
        }
        // A thin bright chromosphere softens the join with the surface.
        color += vec3(1.5, 0.42, 0.12) * 0.8 * exp(-h * 70.0);
        color *= 1.0 - smoothstep(14.0, 24.0, uExtent);
    }

    // From afar the Sun is a point of glare instead of a detailed disc.
    float edge = clamp(1.0 - length(vPlane) / uExtent, 0.0, 1.0);
    float angle = atan(vPlane.y, vPlane.x) + 0.3;
    // Six faint diffraction spikes, as from a camera's aperture.
    float spikes = pow(abs(cos(angle * 3.0)), 90.0) * pow(edge, 5.0);
    vec3 glare = vec3(1.0, 0.90, 0.74) * (2.6 * pow(edge, 26.0) + 0.34 * pow(edge, 6.0) + 0.05 * edge * edge + 0.35 * spikes);
    color = mix(color, color * 0.4 + glare, uFar) * smoothstep(0.0, 0.25, edge);

    gl_FragColor = vec4(color * uInverseExposure, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}

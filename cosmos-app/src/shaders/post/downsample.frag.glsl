// 13-tap downsample. The first pass also isolates light brighter than the display can show.
uniform sampler2D uSource;
uniform vec2 uTexel;
uniform float uExposure;
uniform bool uFirst;
varying vec2 vUv;

vec3 fetch(vec2 offset) {
    vec3 c = max(texture2D(uSource, vUv + offset * uTexel).rgb, 0.0);
    if (!uFirst) return c;
    // Exposure comes first so that "bright" means bright in the final picture.
    c = min(c * uExposure, 40.0);
    float peak = max(c.r, max(c.g, c.b));
    float soft = clamp(peak - 0.6, 0.0, 0.8);
    c *= max(peak - 1.0, soft * soft / 1.6) / max(peak, 1e-4);
    // Damp isolated bright pixels, which would otherwise flicker as they move.
    return c / (1.0 + 0.25 * peak);
}

void main() {
    vec3 inner = fetch(vec2(-1, -1)) + fetch(vec2(1, -1)) + fetch(vec2(-1, 1)) + fetch(vec2(1, 1));
    vec3 centre = fetch(vec2(0));
    vec3 edges = fetch(vec2(-2, 0)) + fetch(vec2(2, 0)) + fetch(vec2(0, -2)) + fetch(vec2(0, 2));
    vec3 corners = fetch(vec2(-2, -2)) + fetch(vec2(2, -2)) + fetch(vec2(-2, 2)) + fetch(vec2(2, 2));
    gl_FragColor = vec4(inner * 0.125 + centre * 0.125 + edges * 0.0625 + corners * 0.03125, 1.0);
}

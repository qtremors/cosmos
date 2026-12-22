#include <common>
#include <logdepthbuf_pars_fragment>

// Lengths are in planet radii; the rings lie in the y = 0 plane.
uniform vec3 uCamera;
uniform vec3 uSun;
uniform float uSunlight;
uniform float uFlattening;
uniform vec2 uExtent;
uniform float uForward;
uniform sampler2D uProfile;
uniform vec4 uTint;
varying vec3 vLocal;

void main() {
    #include <logdepthbuf_fragment>

    float at = (length(vLocal) - uExtent.x) / (uExtent.y - uExtent.x);
    if (at < 0.0 || at > 1.0) discard;
    vec4 profile = texture2D(uProfile, vec2(at, 0.5));
    float depth = -log(1.0 - min(profile.a, 0.985));

    vec3 view = normalize(uCamera - vLocal);
    float sunHeight = max(abs(uSun.y), 0.01), viewHeight = max(abs(view.y), 0.01);
    float cosine = -dot(view, uSun);
    // Icy boulders scatter light back towards the Sun; fine dust scatters it onwards.
    float back = 1.0 + 0.5 * pow(max(-cosine, 0.0), 4.0);
    float onward = 0.35 * pow(max(cosine, 0.0), 6.0) * 8.0;
    float phase = mix(back, onward, uForward);

    // Light scattered once by a thin layer of particles, seen from its sunlit or its shaded side.
    float lit;
    if (uSun.y * view.y > 0.0) {
        lit = (1.0 - exp(-depth * (1.0 / sunHeight + 1.0 / viewHeight))) * sunHeight / (sunHeight + viewHeight);
    } else {
        float difference = viewHeight - sunHeight;
        if (abs(difference) < 0.002) difference = 0.002;
        lit = sunHeight / difference * (exp(-depth / viewHeight) - exp(-depth / sunHeight));
        // Thick rings pass on a little light scattered many times.
        lit = max(lit, 0.0) + 0.05 * (1.0 - exp(-depth)) * sunHeight;
    }

    // The planet's shadow, a flattened sphere swept away from the Sun.
    vec3 stretch = vec3(1.0, 1.0 / uFlattening, 1.0);
    vec3 p = vLocal * stretch, s = normalize(uSun * stretch);
    float along = dot(p, s);
    float miss = length(p - s * along);
    float sunlit = along > 0.0 ? 1.0 : smoothstep(0.992, 1.006, miss);

    vec3 albedo = mix(profile.rgb, uTint.rgb * dot(profile.rgb, vec3(0.2126, 0.7152, 0.0722)), uTint.a);
    vec3 color = albedo * lit * phase * uSunlight * sunlit;
    float opacity = 1.0 - exp(-depth / viewHeight);
    gl_FragColor = vec4(color, opacity);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}

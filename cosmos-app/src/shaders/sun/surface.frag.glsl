#include <common>
#include <logdepthbuf_pars_fragment>

uniform float uTime;
uniform float uRadiance;
uniform float uInverseExposure;
uniform float uDetail;
varying vec3 vPosition;
varying vec3 vNormal;
varying vec3 vViewPosition;

// NOISE_FUNCTIONS_PLACEHOLDER

vec3 hash3(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.xxy + p.yxx) * p.zyx);
}

/** Bright convection cells separated by dark lanes: distance to the nearest cell edge. */
float granules(vec3 p) {
    vec3 cell = floor(p), f = fract(p);
    float nearest = 8.0, second = 8.0;
    for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
        vec3 offset = vec3(x, y, z);
        vec3 seed = hash3(cell + offset);
        vec3 point = offset + 0.5 + 0.42 * sin(6.2831853 * seed + uTime * (0.25 + 0.35 * seed.yzx)) - f;
        float d = dot(point, point);
        if (d < nearest) { second = nearest; nearest = d; } else second = min(second, d);
    }
    return sqrt(second) - sqrt(nearest);
}

void main() {
    #include <logdepthbuf_fragment>

    vec3 p = vPosition;
    float slow = uTime * 0.012;
    // Slow large-scale churning keeps the cells from sitting on a visible grid.
    vec3 q = p;
    if (uDetail > 0.5) q += 0.035 * vec3(snoise(p * 5.0 + slow), snoise(p * 5.0 + 19.0 - slow), snoise(p * 5.0 + 43.0 + slow));

    // Real granules are finer still; these fade to their average before they shrink below a pixel.
    float scale = 110.0;
    float blurred = smoothstep(0.25, 0.8, length(fwidth(p)) * scale);
    float cells = blurred >= 1.0 || uDetail < 0.5 ? 0.55 : mix(smoothstep(-0.05, 0.6, granules(q * scale)), 0.55, blurred);
    float broad = 0.45 * snoise(q * 3.2 + slow) + 0.3 * snoise(q * 8.0 - slow);
    // Folded noise gives the bright, fibrous network between larger cells.
    float web = 1.0 - abs(snoise(q * 11.0 + slow * 2.0)) * 1.1 - abs(snoise(q * 27.0 - slow * 3.0)) * 0.7;
    broad += 0.42 * web;
    if (uDetail > 0.5) broad += 0.18 * snoise(q * 52.0 + slow * 4.0);

    // Magnetic activity favours two belts either side of the equator.
    float latitude = abs(asin(clamp(p.y, -1.0, 1.0)));
    float belts = smoothstep(0.06, 0.2, latitude) * (1.0 - smoothstep(0.45, 0.72, latitude));
    float activity = snoise(q * 2.6 + vec3(7.0, 0.0, slow * 0.5)) * 0.65 + 0.35 * snoise(q * 7.0 + 11.0);
    float spot = activity * belts + 0.05 * snoise(q * 40.0);
    float penumbra = smoothstep(0.44, 0.52, spot), umbra = smoothstep(0.54, 0.62, spot);
    float faculae = smoothstep(0.18, 0.42, activity * belts) * (1.0 - penumbra);

    float mu = clamp(dot(normalize(vNormal), normalize(-vViewPosition)), 0.0, 1.0);
    // Blue light dims fastest towards the limb, which reddens the edge.
    vec3 limb = 1.0 - vec3(0.58, 0.82, 0.95) * (1.0 - pow(mu, 0.75));

    float heat = 0.62 + 0.34 * cells + 0.36 * broad + 0.5 * faculae * (0.5 + 0.9 * cells) * (1.35 - mu);
    heat *= mix(1.0, 0.5, penumbra) * mix(1.0, 0.28, umbra);
    // Seen through a dark filter up close; white and blinding from afar.
    vec3 filtered = vec3(1.75, 0.40, 0.035) * pow(max(heat, 0.0), 2.0) + vec3(0.6, 0.62, 0.22) * pow(max(heat - 0.85, 0.0), 2.0) * 3.0;
    vec3 color = mix(filtered, vec3(1.0, 0.93, 0.82), clamp(log(uRadiance) / 3.4, 0.0, 1.0)) * limb * uRadiance;

    gl_FragColor = vec4(color * uInverseExposure, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}

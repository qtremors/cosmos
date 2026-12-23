#include <common>
#include <logdepthbuf_pars_fragment>

uniform vec3 uCamera;
uniform vec3 uSun;
uniform float uSunlight;
uniform float uFill;
uniform float uDetail;
uniform float uScaleHeight;
uniform vec3 uGas;
uniform sampler2D uDayTexture;
uniform sampler2D uNightTexture;
// Red: terrain height. Green: water.
uniform sampler2D uSurfaceTexture;
uniform sampler2D uCloudTexture;
varying vec2 vUv;
varying vec3 vLocal;

// NOISE_FUNCTIONS_PLACEHOLDER
// SCATTERING_PLACEHOLDER
float solarVisibility() { return 1.0; }

void main() {
    #include <logdepthbuf_fragment>

    vec3 up = normalize(vLocal);
    float cosLatitude = max(length(up.xz), 0.02);
    vec3 east = vec3(up.z, 0.0, -up.x) / cosLatitude;
    vec3 north = cross(up, east);
    vec3 view = normalize(uCamera - up);
    float sunHeight = dot(up, uSun);

    vec3 day = texture2D(uDayTexture, vUv).rgb;
    float cloudMap = texture2D(uCloudTexture, vUv).r;
    float ragged = 0.0;
    // Fine noise sharpens the edges of clouds.
    if (uDetail > 0.5 && cloudMap > 0.05) ragged = 0.6 * snoise(up * 90.0) + 0.4 * snoise(up * 230.0);
    float cloud = smoothstep(0.12, 0.95, cloudMap + ragged * 0.16 * smoothstep(0.05, 0.4, cloudMap));

    vec3 color = vec3(0.0);
    // No light at all reaches the ground beyond twilight.
    if (sunHeight > -0.13) {
        vec2 surface = texture2D(uSurfaceTexture, vUv).rg;
        float water = smoothstep(0.35, 0.75, surface.g);

        // Terrain relief, exaggerated so mountain ranges read from orbit.
        vec2 texel = vec2(1.0 / 2048.0, 1.0 / 1024.0);
        float reliefX = texture2D(uSurfaceTexture, vUv + vec2(texel.x, 0.0)).r - texture2D(uSurfaceTexture, vUv - vec2(texel.x, 0.0)).r;
        float reliefY = texture2D(uSurfaceTexture, vUv + vec2(0.0, texel.y)).r - texture2D(uSurfaceTexture, vUv - vec2(0.0, texel.y)).r;
        vec3 normal = normalize(up - (1.0 - water) * 2.4 * (east * reliefX / cosLatitude + north * reliefY));

        // The shadow that clouds cast along the Sun's direction.
        vec2 toSun = vec2(dot(uSun, east) / (6.2831853 * cosLatitude), dot(uSun, north) / 3.14159265);
        float towardsSun = texture2D(uCloudTexture, vUv + toSun * 0.010).r;
        float shadow = smoothstep(0.15, 1.0, texture2D(uCloudTexture, vUv + toSun * 0.006 / max(sunHeight, 0.25)).r);

        // Sunlight crossing more air near the terminator turns red.
        float x = 1.0 / uScaleHeight;
        vec3 sunlight = uSunlight * RECIPROCAL_PI * exp(-(uGas + 0.03) * airColumn(x, 0.0, sunHeight)) * solarVisibility();
        float direct = max(dot(normal, uSun), 0.0) * smoothstep(-0.02, 0.06, sunHeight);
        vec3 skylight = uSunlight * RECIPROCAL_PI * vec3(0.030, 0.050, 0.085) * smoothstep(-0.12, 0.35, sunHeight);

        // The map's oceans are nearly black; deep water scatters some blue back.
        vec3 ground = mix(day, day * 0.8 + vec3(0.001, 0.006, 0.016), water);
        color = ground * (sunlight * direct * (1.0 - 0.72 * shadow) + skylight);

        // The Sun's reflection, spread by waves, only on open water.
        vec3 halfway = normalize(view + uSun);
        float facing = max(dot(up, halfway), 0.0), roughness = 0.33 + 0.03 * ragged, alphaSq = pow(roughness, 4.0);
        float spread = alphaSq / (PI * pow(facing * facing * (alphaSq - 1.0) + 1.0, 2.0));
        float fresnel = 0.02 + 0.98 * pow(1.0 - max(dot(view, halfway), 0.0), 5.0);
        color += sunlight * spread * fresnel * 0.6 * water * max(sunHeight, 0.0) * (1.0 - shadow);

        float cloudLight = clamp(0.80 + 0.9 * (cloudMap - towardsSun), 0.45, 1.1);
        color = mix(color, 0.88 * (sunlight * max(sunHeight, 0.0) * cloudLight + skylight * 1.6), cloud * 0.94);
    }

    vec3 lights = texture2D(uNightTexture, vUv).rgb;
    // The map tints dark land blue; only the lights themselves are warm.
    float city = smoothstep(0.004, 0.09, lights.r - 0.5 * lights.g);
    color += vec3(1.0, 0.62, 0.28) * city * 2.4 * (1.0 - smoothstep(-0.16, 0.0, sunHeight)) * (1.0 - 0.85 * cloud);
    color += mix(day, vec3(0.7), cloud) * uFill * 0.2;

    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}

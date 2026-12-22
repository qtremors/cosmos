// Null geodesics around a non-rotating (Schwarzschild) black hole.
// Lengths are in Schwarzschild radii: horizon 1, photon sphere 1.5, innermost stable orbit 3.
#include <common>
#include <logdepthbuf_pars_fragment>

uniform samplerCube uSky;
uniform highp sampler3D uNoise;
uniform mat3 uToWorld;
uniform vec3 uCamera;
uniform float uTime;
uniform float uBubble;
uniform int uSteps;

varying vec3 vBubble;

const float DISK_INNER = 3.0;
const float DISK_OUTER = 14.0;
const float DISK_TEMPERATURE = 3900.0;
const float DISK_BRIGHTNESS = 3.4;
const float DISK_OPACITY = 9.0;
// Orbital motion is sped up; a real hole of this mass takes about half an hour per inner orbit.
const float ORBIT_RATE = 3.3;
const float SHEAR_PERIOD = 24.0;

/** Linear-light blackbody colour, normalised so brightness is handled separately. */
vec3 blackbody(float kelvin) {
    float t = clamp(kelvin, 1000.0, 30000.0) / 100.0;
    vec3 c;
    c.r = t <= 66.0 ? 1.0 : 1.2929 * pow(t - 60.0, -0.1332);
    c.g = t <= 66.0 ? 0.39008 * log(t) - 0.63184 : 1.1299 * pow(t - 60.0, -0.0755);
    c.b = t >= 66.0 ? 1.0 : (t <= 19.0 ? 0.0 : 0.54321 * log(t - 10.0) - 1.19625);
    return pow(clamp(c, 0.0, 1.0), vec3(2.2));
}

float halfThickness(float r) { return 0.05 + 0.03 * r; }

float gasPattern(float r, float turns, float y, float seed) {
    // Integer angular frequencies keep the tiling noise seamless around the disk.
    float broad = texture(uNoise, vec3(r * 0.16 + seed, turns * 2.0, y * 0.2 + seed)).r;
    float fine = texture(uNoise, vec3(r * 0.55 - seed, turns * 5.0, y * 0.5)).r;
    return broad * 0.55 + fine * 0.45;
}

/** Orbiting gas is sheared by differential rotation; two overlapping cycles stop it winding up forever. */
float gasDensity(vec3 p, float r) {
    float h = halfThickness(r);
    float vertical = exp(-2.0 * p.y * p.y / (h * h));
    float radial = smoothstep(DISK_INNER, DISK_INNER + 0.5, r) * (1.0 - smoothstep(DISK_OUTER * 0.55, DISK_OUTER, r));
    if (radial * vertical < 0.002) return 0.0;
    float angle = atan(p.z, p.x);
    float omega = ORBIT_RATE * sqrt(0.5 / (r * r * r));
    float cycle = uTime / SHEAR_PERIOD;
    float pattern = 0.0;
    for (int i = 0; i < 2; i++) {
        float c = cycle + float(i) * 0.5;
        float phase = fract(c);
        float seed = fract((floor(c) + float(i) * 0.5) * 0.381966);
        // Starting pre-sheared makes the gas read as streaming filaments at every moment.
        float turns = (angle + omega * (phase + 0.6) * SHEAR_PERIOD) / 6.283185307;
        pattern += gasPattern(r, turns, p.y, seed) * (1.0 - abs(2.0 * phase - 1.0));
    }
    float filaments = smoothstep(0.3, 0.72, pattern);
    return radial * vertical * (0.035 + 1.6 * filaments * filaments);
}

/** Light emitted toward the camera, with gravitational redshift and Doppler beaming. */
vec3 gasEmission(vec3 p, vec3 v, float r) {
    // Standard thin-disk temperature profile, normalised to its peak.
    float profile = pow(DISK_INNER / r, 0.75) * pow(max(1.0 - sqrt(DISK_INNER / r), 0.0), 0.25) / 0.488;
    float omega = sqrt(0.5 / (r * r * r));
    // The ray is traced backwards, so the photon travels along -v.
    float angularMomentum = -cross(p, v).y;
    float shift = sqrt(max(1.0 - 1.5 / r, 0.0)) / max(1.0 - omega * angularMomentum, 0.05);
    float temperature = profile * shift;
    float bolometric = temperature * temperature;
    return blackbody(DISK_TEMPERATURE * temperature) * bolometric * bolometric * DISK_BRIGHTNESS;
}

void main() {
    #include <logdepthbuf_fragment>

    vec3 v = normalize(vBubble - uCamera);
    vec3 p = uCamera;
    float cameraRadius = length(uCamera);
    vec3 light = vec3(0.0);
    float transmitted = 1.0;
    bool captured = cameraRadius <= 1.0;

    if (cameraRadius > uBubble) {
        float along = dot(p, v);
        p += v * (-along - sqrt(max(along * along - cameraRadius * cameraRadius + uBubble * uBubble, 0.0)));
    } else if (!captured) {
        // Convert a hovering observer's local ray to Schwarzschild coordinates.
        vec3 radial = p / cameraRadius;
        float inward = dot(v, radial);
        float stretch = mix(1.0 / sqrt(1.0 - 1.0 / cameraRadius), 1.0, smoothstep(0.3 * uBubble, uBubble, cameraRadius));
        v = radial * inward + (v - radial * inward) * stretch;
    }

    vec3 momentum = cross(p, v);
    float h2 = dot(momentum, momentum);
    // Bending fades to nothing at the bubble's edge so the lensed sky meets the real one.
    float bend = 1.5 * h2 * (1.0 - smoothstep(0.5 * uBubble, uBubble, sqrt(h2)));
    float stride = clamp(11.0 / float(uSteps), 0.07, 0.22);

    for (int i = 0; i < 150; i++) {
        if (captured || i >= uSteps) break;
        float r = length(p);
        float outward = dot(p, v);
        // Nothing moving inward inside the photon sphere ever comes back out.
        if (r < 1.5 && outward < 0.0) { captured = true; break; }
        if (r > uBubble * 1.001 && outward > 0.0) break;

        float dt = r * stride * (r > DISK_OUTER + 2.0 ? 2.0 : 1.0);
        float h = halfThickness(r);
        float outside = abs(p.y) - 1.5 * h;
        bool inDisk = r > DISK_INNER * 0.8 && r < DISK_OUTER + 1.0 && outside <= 0.0;
        if (inDisk) {
            dt = min(dt, 0.35 * h / max(abs(v.y), 0.3));
        } else if (outside > 0.0 && p.y * v.y < 0.0) {
            // Land on the disk's surface instead of striding through it, however long the step.
            float reach = outside / abs(v.y);
            if (reach < dt && length(p.xz + v.xz * reach) < DISK_OUTER + 1.0) dt = max(reach, 0.1 * h) + 0.02 * h;
        }

        // Velocity Verlet integration of x'' = -3/2 h^2 x / r^5.
        float r2 = r * r;
        vec3 halfV = v - p * (0.5 * dt * bend / (r2 * r2 * r));
        vec3 next = p + halfV * dt;
        float n2 = dot(next, next);
        vec3 nextV = halfV - next * (0.5 * dt * bend / (n2 * n2 * sqrt(n2)));

        if (inDisk) {
            vec3 mid = 0.5 * (p + next);
            float radius = length(mid);
            float density = gasDensity(mid, radius);
            if (density > 0.0) {
                float absorbed = 1.0 - exp(-density * DISK_OPACITY * dt);
                light += transmitted * absorbed * gasEmission(mid, halfV, radius);
                transmitted *= 1.0 - absorbed;
                if (transmitted < 0.01) { transmitted = 0.0; break; }
            }
        }
        p = next;
        v = nextV;
    }

    #ifdef TONE_MAPPING
        // Exposure compensates for faint sunlight; it must not brighten a self-luminous disk.
        light /= max(toneMappingExposure, 1.0);
    #endif
    if (!captured && transmitted > 0.0) light += transmitted * textureCube(uSky, uToWorld * v).rgb;

    gl_FragColor = vec4(light, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}

// Runs once into a cube map. Large-scale brightness is measured; fine structure is procedural.
uniform sampler2D uBrightness;
uniform mat3 uToGalactic;
varying vec3 vDirection;

// NOISE_FUNCTIONS_PLACEHOLDER

float fbm(vec3 p, int octaves) {
    float sum = 0.0, weight = 0.5;
    for (int i = 0; i < 7; i++) {
        if (i >= octaves) break;
        sum += weight * snoise(p);
        p = p * 2.03 + 17.3;
        weight *= 0.52;
    }
    return sum;
}

void main() {
    vec3 g = uToGalactic * normalize(vDirection);
    float longitude = atan(g.y, g.x), latitude = asin(clamp(g.z, -1.0, 1.0));
    vec3 warped = g + 0.02 * vec3(fbm(g * 7.0, 3), fbm(g * 7.0 + 31.0, 3), fbm(g * 7.0 + 57.0, 3));
    vec2 at = vec2(0.5 - atan(warped.y, warped.x) / 6.283185307, 0.5 + asin(clamp(normalize(warped).z, -1.0, 1.0)) / 3.14159265);
    // An explicit level avoids a mipmap seam where longitude wraps.
    float light = textureLod(uBrightness, at, 0.0).r;

    float plane = exp(-pow(latitude / 0.14, 2.0));
    float bulge = exp(-pow(longitude / 0.45, 2.0) - pow(latitude / 0.2, 2.0));
    float clouds = fbm(g * 9.0, 7);
    // Dust gathers in thin branching lanes along the plane.
    float lanes = 1.0 - abs(fbm(g * vec3(6.0, 6.0, 13.0) + 4.0, 7)) * 2.6;
    float dust = smoothstep(0.35, 1.0, lanes) * exp(-pow(latitude / 0.09, 2.0));

    light *= max(0.0, 1.0 + 0.9 * clouds);
    vec3 color = mix(vec3(0.66, 0.79, 1.0), vec3(1.0, 0.80, 0.58), clamp(bulge * 1.2 + 0.25 * plane, 0.0, 1.0));
    color *= 0.34 * pow(light, 1.25);
    color *= mix(vec3(1.0), vec3(0.30, 0.20, 0.14), 0.85 * dust);
    // Scattered star-forming regions.
    float nebulae = smoothstep(0.42, 0.75, fbm(g * 16.0 + 90.0, 4)) * plane * smoothstep(0.05, 0.3, light);
    color += vec3(0.10, 0.018, 0.035) * nebulae;
    // Reach black before the edge of the strip that is drawn.
    color *= 1.0 - smoothstep(0.38, 0.50, abs(latitude));
    gl_FragColor = vec4(color, 1.0);
}

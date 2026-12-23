uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform float uExposure;
uniform float uStrength;
varying vec2 vUv;

void main() {
    // Bloom is already exposed; undo that here because tone mapping applies exposure to everything.
    vec3 color = texture2D(uScene, vUv).rgb + texture2D(uBloom, vUv).rgb * uStrength / uExposure;
    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    // Half a step of noise hides banding in dark gradients.
    float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    gl_FragColor.rgb += (noise - 0.5) / 255.0;
}

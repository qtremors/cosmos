// 9-tap tent filter, added onto the next larger level.
uniform sampler2D uSource;
uniform vec2 uTexel;
uniform float uWeight;
varying vec2 vUv;

void main() {
    vec3 sum = texture2D(uSource, vUv).rgb * 4.0;
    for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) {
        if (x == 0 && y == 0) continue;
        sum += texture2D(uSource, vUv + vec2(x, y) * uTexel).rgb * (x == 0 || y == 0 ? 2.0 : 1.0);
    }
    gl_FragColor = vec4(sum / 16.0 * uWeight, 1.0);
}

uniform samplerCube uMilkyWay;
uniform float uInverseExposure;
varying vec3 vDirection;

void main() {
    gl_FragColor = vec4(textureCube(uMilkyWay, vDirection).rgb * uInverseExposure, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}

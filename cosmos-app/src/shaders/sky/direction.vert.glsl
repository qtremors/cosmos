varying vec3 vDirection;

void main() {
    vDirection = position;
    // The sky surrounds the camera and sits behind everything.
    gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
    // Depth is unused; keep the box clear of the adaptive near plane.
    gl_Position.z = 0.0;
}

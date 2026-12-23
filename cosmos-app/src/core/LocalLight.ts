import * as THREE from 'three';
import { uniform } from 'three/tsl';
import type { UniformNode } from 'three/webgpu';
import { Cosmos } from './SDK';

const inverse = new THREE.Matrix4();
const centre = new THREE.Vector3();

export interface LocalLightUniforms { uCamera: UniformNode<'vec3'>; uSun: UniformNode<'vec3'>; uSunlight: UniformNode<'float'> }

export const localLightUniforms = (): LocalLightUniforms => ({
    uCamera: uniform(new THREE.Vector3()), uSun: uniform(new THREE.Vector3(0, 0, 1)), uSunlight: uniform(Cosmos.LIGHTING.SUN_INTENSITY),
});

/**
 * Place the camera and Sun in a mesh's own frame, in planet radii. GPU floats cannot hold
 * small features at interplanetary coordinates, so this subtraction happens on the CPU.
 */
export function updateLocalLight(uniforms: LocalLightUniforms, mesh: THREE.Object3D, camera: THREE.Camera, radius: number): void {
    inverse.copy(mesh.matrixWorld).invert();
    centre.setFromMatrixPosition(mesh.matrixWorld);
    uniforms.uCamera.value.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(inverse).divideScalar(radius);
    uniforms.uSun.value.set(0, 0, 0).applyMatrix4(inverse).normalize();
    uniforms.uSunlight.value = Cosmos.LIGHTING.SUN_INTENSITY * Cosmos.UNITS.AU ** 2 / Math.max(centre.lengthSq(), 1e-6);
}

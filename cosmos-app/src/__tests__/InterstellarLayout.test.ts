import * as THREE from 'three';
import { expect, it } from 'vitest';
import { placeInterstellarPair, INTERSTELLAR_PAIR_DISTANCE } from '../core/InterstellarLayout';
import { SystemManager } from '../core/SystemManager';
import { VISIBILITY } from '../core/Simulation';
import { disposeObject3D } from '../core/SceneLifecycle';
import type { CustomMaterial } from '../materials/CustomMaterial';
import type { BlackHoleUniforms } from '../shaders/blackHole';
import { BlackHole } from '../objects/BlackHole';

it('moves the pair beyond the Solar region without changing their spacing, sizes, or black-hole rendering state', () => {
    const blackHole = new BlackHole();
    const alienX = new THREE.Object3D();
    // The ag-dev placement put Alien X halfway from the origin to the black hole.
    alienX.position.copy(blackHole.position).multiplyScalar(0.5);
    const separation = blackHole.position.clone().sub(alienX.position);
    const camera = new THREE.PerspectiveCamera(45, 1, 0.001, 300000);
    camera.position.copy(alienX.position).addScaledVector(separation.clone().normalize(), -30);
    const bubble = blackHole.children.find(child => child instanceof THREE.Mesh) as THREE.Mesh<THREE.IcosahedronGeometry, CustomMaterial<Pick<BlackHoleUniforms, 'uBubble' | 'uCamera'>>>;
    const draw = () => {
        blackHole.update(0, camera, 4);
        blackHole.updateMatrixWorld(true); camera.updateMatrixWorld(true);
        bubble.onBeforeRender(null!, null!, camera, null!, null!, null!);
    };
    draw();
    const shaderCamera = bubble.material.uniforms.uCamera.value.clone();
    expect(shaderCamera.length() * blackHole.radius).toBeCloseTo(camera.position.distanceTo(blackHole.position), 6);
    const oldPosition = alienX.position.clone();

    const viewDirection = placeInterstellarPair(alienX, blackHole);
    expect(alienX.position.length()).toBeCloseTo(INTERSTELLAR_PAIR_DISTANCE, 8);
    for (const object of [alienX, blackHole]) {
        expect(object.position.length()).toBeGreaterThan(SystemManager.SOLAR_SYSTEM_RADIUS);
        expect(object.position.length()).toBeGreaterThan(VISIBILITY.SOLAR_RANGE);
        expect(object.scale.toArray()).toEqual([1, 1, 1]);
    }
    expect(blackHole.position.clone().sub(alienX.position).distanceTo(separation)).toBeLessThan(1e-9);
    camera.position.add(alienX.position.clone().sub(oldPosition));
    draw();
    expect(bubble.material.uniforms.uCamera.value.distanceTo(shaderCamera)).toBeLessThan(1e-9);
    // Alien X stays clear of the region of bent light.
    expect(separation.length()).toBeGreaterThan(bubble.material.uniforms.uBubble.value * blackHole.radius);

    camera.position.copy(alienX.position).addScaledVector(viewDirection, 30);
    camera.lookAt(alienX.position);
    camera.updateMatrixWorld(true);
    const backdrop = blackHole.position.clone().project(camera);
    expect(Math.abs(backdrop.x)).toBeLessThan(1e-9);
    expect(Math.abs(backdrop.y)).toBeLessThan(1e-9);
    expect(backdrop.z).toBeGreaterThan(0);
    expect(backdrop.z).toBeLessThan(1);
    expect(camera.position.distanceTo(blackHole.position)).toBeGreaterThan(camera.position.distanceTo(alienX.position));
    disposeObject3D(blackHole);
});

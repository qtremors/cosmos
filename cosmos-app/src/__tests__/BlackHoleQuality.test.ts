import { displayUniforms, setDisplayExposure } from '../core/DisplayReferred';
import * as THREE from 'three';
import type { Renderer } from 'three/webgpu';
import { expect, it, vi } from 'vitest';
import { BlackHole } from '../objects/BlackHole';
import { QUALITY_PRESETS } from '../core/Quality';
import { disposeObject3D } from '../core/SceneLifecycle';
import type { CustomMaterial } from '../materials/CustomMaterial';
import type { BlackHoleUniforms } from '../shaders/blackHole';

type Bubble = THREE.Mesh<THREE.IcosahedronGeometry, CustomMaterial<Pick<BlackHoleUniforms, 'uSteps' | 'uBubble' | 'uCamera' | 'uSky'>>>;
const bubbleOf = (hole: BlackHole) => hole.children.find(child => child instanceof THREE.Mesh) as Bubble;

// CPU reference of the shader's light-path integration, without the disk or a GPU.
function trace(origin: THREE.Vector3, direction: THREE.Vector3, steps: number, bubble: number) {
    const p = origin.clone(), v = direction.clone().normalize();
    const h2 = p.clone().cross(v).lengthSq();
    const bend = 1.5 * h2 * (1 - THREE.MathUtils.smoothstep(Math.sqrt(h2), 0.5 * bubble, bubble));
    const stride = THREE.MathUtils.clamp(11 / steps, 0.07, 0.22);
    for (let i = 0; i < steps; i++) {
        const r = p.length(), outward = p.dot(v);
        if (r < 1.5 && outward < 0) return { fate: 'captured', deflection: NaN };
        if (r > bubble * 1.001 && outward > 0) return { fate: 'escaped', deflection: v.angleTo(direction) };
        const dt = r * stride * (r > 16 ? 2 : 1);
        v.addScaledVector(p, -0.5 * dt * bend / r ** 5);
        p.addScaledVector(v, dt);
        v.addScaledVector(p, -0.5 * dt * bend / p.length() ** 5);
    }
    return { fate: 'unfinished', deflection: NaN };
}

it.each(['low', 'medium', 'high'] as const)('bends light as general relativity predicts at %s quality', quality => {
    const hole = new BlackHole();
    hole.setRaySteps(QUALITY_PRESETS[quality].raySteps);
    const { uSteps, uBubble } = bubbleOf(hole).material.uniforms;
    expect(uSteps.value).toBe(QUALITY_PRESETS[quality].raySteps);
    const shoot = (impact: number) => trace(
        new THREE.Vector3(impact, 0, Math.sqrt(uBubble.value ** 2 - impact ** 2)), new THREE.Vector3(0, 0, -1), uSteps.value, uBubble.value);
    // The shadow's edge is the critical impact parameter, sqrt(27)/2 horizon radii.
    const critical = Math.sqrt(27) / 2;
    expect(shoot(critical * 0.96).fate).toBe('captured');
    expect(shoot(critical * 1.04).fate).toBe('escaped');
    // Second-order weak deflection, allowing for bending omitted outside the bubble.
    const impact = 10, expected = 2 / impact + 15 * Math.PI / 16 / impact ** 2;
    expect(Math.abs(shoot(impact).deflection / expected - 1)).toBeLessThan(0.1);
    // At the rim nothing bends, so the lensed sky meets the direct one.
    expect(shoot(uBubble.value * 0.99).deflection).toBeLessThan(1e-3);
    disposeObject3D(hole);
});

it('has the physical horizon of Sagittarius A* and frames the whole disk on arrival', () => {
    const hole = new BlackHole();
    expect(hole.radius * 747_989.3535 / 1e6).toBeCloseTo(12.69, 2);
    expect(bubbleOf(hole).scale.x).toBe(hole.radius);
    const arrival = hole.viewRadius * 3;
    const halfHeight = arrival * Math.tan(THREE.MathUtils.degToRad(25));
    expect(halfHeight * 16 / 9).toBeGreaterThan(hole.radius * 14);
    expect(hole.getViewDirection().length()).toBeCloseTo(1, 10);
    disposeObject3D(hole);
});

it('photographs its sky at neutral exposure, whatever the exposure is at that moment', () => {
    const hole = new BlackHole(), seen: number[] = [];
    const update = vi.spyOn(THREE.CubeCamera.prototype, 'update').mockImplementation(() => { seen.push(displayUniforms.uInverseExposure.value); });
    setDisplayExposure(4);
    hole.captureSky({} as Renderer, new THREE.Scene(), new THREE.PerspectiveCamera());
    expect(seen).toEqual([1]);
    expect(displayUniforms.uInverseExposure.value).toBe(0.25);
    setDisplayExposure(1); update.mockRestore(); hole.dispose();
});

it('bends light around where the camera is when it is drawn', () => {
    const hole = new BlackHole(), camera = new THREE.PerspectiveCamera(), bubble = bubbleOf(hole);
    camera.position.copy(hole.position).add(new THREE.Vector3(0, 0, 100 * hole.radius));
    hole.update(0, camera, 0);
    camera.position.copy(hole.position).add(new THREE.Vector3(0, 0, 50 * hole.radius));
    camera.updateMatrixWorld(); hole.updateMatrixWorld(true);
    bubble.onBeforeRender(null!, null!, camera, null!, null!, null!);
    expect(bubble.material.uniforms.uCamera.value.length()).toBeCloseTo(50, 3);
    hole.dispose();
});

it('tells its shader from the start that the sky is a drawn map, which WebGL 2 mirrors', () => {
    const hole = new BlackHole(), { uSky } = bubbleOf(hole).material.uniforms;
    expect(uSky.value.isRenderTargetTexture).toBe(true);
    const update = vi.spyOn(THREE.CubeCamera.prototype, 'update').mockImplementation(() => {});
    hole.captureSky({} as Renderer, new THREE.Scene(), new THREE.PerspectiveCamera());
    expect(uSky.value.isRenderTargetTexture).toBe(true);
    update.mockRestore(); hole.dispose();
});

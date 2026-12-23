import * as THREE from 'three';
import { expect, it } from 'vitest';
import { covers } from '../core/LabelOcclusion';
import { OpeningView, frameSunrise } from '../core/OpeningView';

const earth = new THREE.Vector3(-120, 0.01, 160), radius = 0.0085;
const angles = (camera: THREE.PerspectiveCamera) => {
    camera.updateMatrixWorld();
    const toEarth = earth.clone().sub(camera.position), toSun = camera.position.clone().negate();
    return { sunFromEarth: THREE.MathUtils.radToDeg(toEarth.angleTo(toSun)), limb: THREE.MathUtils.radToDeg(Math.asin(radius / toEarth.length())), screen: new THREE.Vector3().project(camera) };
};

it('opens with the Sun behind Earth and ends with both in view', () => {
    const camera = new THREE.PerspectiveCamera(45, 16 / 9, 1e-5, 1000);
    frameSunrise(camera, earth, radius, 0);
    let view = angles(camera);
    expect(view.sunFromEarth).toBeLessThan(view.limb);
    frameSunrise(camera, earth, radius, 1);
    view = angles(camera);
    expect(view.sunFromEarth).toBeGreaterThan(view.limb + 5);
    expect(Math.abs(view.screen.x)).toBeLessThan(0.8);
    expect(Math.abs(view.screen.y)).toBeLessThan(0.8);
});

it('stays beside Earth, keeps a chosen direction, and lets go on departure', () => {
    const camera = new THREE.PerspectiveCamera(), body = new THREE.Object3D(), moved = new THREE.Vector3();
    body.position.copy(earth);
    const opening = new OpeningView(camera, body, radius, false);
    opening.hold();
    camera.rotateY(1);
    const direction = camera.quaternion.clone(), offset = camera.position.clone().sub(body.position);
    body.position.x += 3;
    opening.update(0.1, moved);
    expect(moved.x).toBeCloseTo(3);
    expect(camera.position.clone().sub(body.position).distanceTo(offset)).toBeLessThan(1e-9);
    expect(camera.quaternion.angleTo(direction)).toBeCloseTo(0, 5);
    opening.leave();
    const left = camera.position.clone();
    body.position.x += 3;
    expect(opening.update(0.1, moved).length()).toBe(0);
    expect(camera.position).toEqual(left);
});

it('skips the animation when motion should be reduced', () => {
    const still = new THREE.PerspectiveCamera(), final = new THREE.PerspectiveCamera(), body = new THREE.Object3D();
    body.position.copy(earth);
    new OpeningView(still, body, radius, true);
    frameSunrise(final, earth, radius, 1);
    expect(still.position.distanceTo(final.position)).toBeLessThan(1e-9);
});

it('hides labels only when a world is between them and the camera', () => {
    const far = new THREE.Vector3(0, 0, -10);
    expect(covers(far, new THREE.Vector3(0.5, 0, -5), 1)).toBe(true);
    expect(covers(far, new THREE.Vector3(1.5, 0, -5), 1)).toBe(false);
    expect(covers(far, new THREE.Vector3(0, 0, -15), 1)).toBe(false);
    expect(covers(far, new THREE.Vector3(0, 0, 5), 1)).toBe(false);
});

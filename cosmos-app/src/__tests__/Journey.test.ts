import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { OrbitPath } from '../objects/common/OrbitPath';
import { Journey, distanceCovered, type Obstacle } from '../core/Journey';

const body = (x: number, y: number, z: number, radius: number): Obstacle => {
    const mesh = new THREE.Object3D(); mesh.position.set(x, y, z);
    return { mesh, radius, solid: true };
};
const fly = (journey: Journey, look: () => void, frames = 400) => { for (let i = 0; i < frames && !journey.done; i++) { journey.update(journey.duration / frames + 1e-9); look(); } };
const earth = () => body(-120, 0.01, 160, 0.0085), mars = () => body(260, -4, 90, 0.0045);
const cameraAt = (place: Obstacle, x: number, y: number, z: number) => {
    const camera = new THREE.PerspectiveCamera();
    camera.position.copy(place.mesh.position).add(new THREE.Vector3(x, y, z).multiplyScalar(place.radius));
    return camera;
};

it('covers any distance gently at both ends and always moves forward', () => {
    let last = 0;
    for (let share = 0; share <= 1; share += 0.01) { const covered = distanceCovered(400, 0.01, 0.005, share); expect(covered).toBeGreaterThanOrEqual(last); last = covered; }
    expect(distanceCovered(400, 0.01, 0.005, 0.02)).toBeLessThan(0.01);
    expect(400 - distanceCovered(400, 0.01, 0.005, 0.98)).toBeLessThan(0.01);
    expect(distanceCovered(400, 0.01, 0.005, 1)).toBe(400);
});

describe('a journey between worlds', () => {
    // Arrive on the far side of the target, which the straight line would pass through.
    const offset = (out: THREE.Vector3) => out.set(3, 0.5, 0).multiplyScalar(0.0045);

    it('starts where the camera is, passes through nothing, and ends facing the world', () => {
        const from = earth(), to = mars(), camera = cameraAt(from, -2.75, 0, 0);
        const start = camera.position.clone(), facing = camera.quaternion.clone();
        const journey = new Journey(camera, { mesh: to.mesh, offset }, [from, to]);
        journey.update(0);
        expect(camera.position.distanceTo(start)).toBeLessThan(1e-9);
        expect(camera.quaternion.angleTo(facing)).toBeLessThan(1e-6);
        let nearestEarth = Infinity, nearestMars = Infinity;
        fly(journey, () => {
            nearestEarth = Math.min(nearestEarth, camera.position.distanceTo(from.mesh.position) / from.radius);
            nearestMars = Math.min(nearestMars, camera.position.distanceTo(to.mesh.position) / to.radius);
        });
        expect(nearestEarth).toBeGreaterThan(1.1);
        expect(nearestMars).toBeGreaterThan(3);
        expect(camera.position.distanceTo(offset(new THREE.Vector3()).add(to.mesh.position))).toBeLessThan(1e-9);
        const ahead = camera.getWorldDirection(new THREE.Vector3());
        expect(ahead.angleTo(to.mesh.position.clone().sub(camera.position))).toBeLessThan(1e-4);
    });

    it('never jumps, even past a world exactly in the way', () => {
        const from = earth(), to = mars(), camera = cameraAt(from, 0, 0, 3);
        const middle = camera.position.clone().lerp(to.mesh.position, 0.5), sun = body(middle.x, middle.y, middle.z, 0.93);
        const journey = new Journey(camera, { mesh: to.mesh, offset }, [from, to, sun]);
        const last = camera.position.clone(); let nearest = Infinity, sharpest = 0;
        const heading = new THREE.Vector3(), before = new THREE.Vector3();
        fly(journey, () => {
            heading.copy(camera.position).sub(last);
            // Ignore the swing beside the destination, where turning is the point.
            if (before.lengthSq() > 0 && camera.position.distanceTo(sun.mesh.position) < 5) sharpest = Math.max(sharpest, heading.angleTo(before));
            before.copy(heading); last.copy(camera.position);
            nearest = Math.min(nearest, camera.position.distanceTo(sun.mesh.position) / sun.radius);
        }, 20000);
        expect(nearest).toBeGreaterThan(1.1);
        expect(sharpest).toBeLessThan(0.2);
    });

    it('leaves with a moving start and arrives at a moving destination', () => {
        const from = earth(), to = mars(), camera = cameraAt(from, 0, 0, 3);
        const journey = new Journey(camera, { mesh: to.mesh, offset }, [from, to]);
        from.mesh.position.x += 5; journey.update(0);
        expect(camera.position.distanceTo(from.mesh.position) / from.radius).toBeCloseTo(3);
        fly(journey, () => { to.mesh.position.z += 0.1; });
        journey.update(0);
        expect(camera.position.distanceTo(to.mesh.position)).toBeCloseTo(offset(new THREE.Vector3()).length(), 9);
    });

    it('swings round a world without passing over its pole', () => {
        const from = earth(), to = mars(), camera = cameraAt(from, 0, 0, 3);
        const outward = to.mesh.position.clone().sub(camera.position).normalize();
        const journey = new Journey(camera, { mesh: to.mesh, offset: out => out.copy(outward).multiplyScalar(3 * to.radius) }, [from, to]);
        let highest = 0;
        fly(journey, () => { const place = camera.position.clone().sub(to.mesh.position).normalize(); highest = Math.max(highest, Math.abs(place.y)); });
        expect(highest).toBeLessThan(0.3);
    });

    it('goes round a world it is already beside', () => {
        const to = earth(), camera = cameraAt(to, -2.75, 0, 0);
        const journey = new Journey(camera, { mesh: to.mesh, offset: out => out.set(3, 0, 0).multiplyScalar(to.radius) }, [to]);
        let nearest = Infinity;
        fly(journey, () => { nearest = Math.min(nearest, camera.position.distanceTo(to.mesh.position) / to.radius); });
        expect(nearest).toBeGreaterThan(2.7);
        expect(journey.duration).toBeLessThan(2.5);
    });
});

it('pulls out to the overview and takes a bearable time over any distance', () => {
    const from = earth(), camera = cameraAt(from, 0, 0, 3);
    const home = new Journey(camera, { mesh: null, offset: out => out.set(0, 500, 800) }, [from]);
    fly(home, () => expect(camera.position.toArray().every(Number.isFinite)).toBe(true));
    expect(camera.position.toArray()).toEqual([0, 500, 800]);
    const far = body(5e8, 0, 0, 1);
    expect(new Journey(cameraAt(from, 0, 0, 3), { mesh: far.mesh, offset: out => out.set(0, 0, 3) }, [from, far]).duration).toBeLessThanOrEqual(5.5);
});

it('softens an orbit seen from within its own plane', () => {
    const path = new OrbitPath('Earth'), opacity = () => (path.material as THREE.LineBasicMaterial).opacity;
    path.update(Date.parse('2026-12-22') / 1000, new THREE.Vector3(0, 500, 800));
    const above = opacity();
    path.update(Date.parse('2026-12-22') / 1000, new THREE.Vector3(-120, 0.01, 160));
    expect(above).toBeCloseTo(0.18);
    expect(opacity()).toBeLessThan(0.07);
});

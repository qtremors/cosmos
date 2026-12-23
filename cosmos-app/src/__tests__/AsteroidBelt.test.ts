import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import { UNITS_PER_AU, kmToUnits } from '../core/PhysicalScale';
import { disposeObject3D } from '../core/SceneLifecycle';
import { placeOnOrbit, type SmallOrbit } from '../objects/common/OrbitSwarm';
import { AsteroidBelt } from '../objects/solar/AsteroidBelt';

const eye = (...at: [number, number, number]) => { const camera = new THREE.PerspectiveCamera(); camera.position.set(...at); return camera; };
const far = eye(0, 3000, 0), place = new THREE.Vector3();
const longitude = (position: THREE.Vector3) => Math.atan2(-position.z, position.x);
const turned = (from: number, to: number) => THREE.MathUtils.euclideanModulo(to - from + Math.PI, Math.PI * 2) - Math.PI;

const circle: SmallOrbit = { axis: UNITS_PER_AU, eccentricity: 0, tilt: 0, node: 0, perihelion: 0, anomaly: 0, rate: 2 * Math.PI / 400, brightness: 1 };

it('orbits the same way as the planets, and rises above the ecliptic after the ascending node', () => {
    // A quarter of the way round: seen from the north, counterclockwise is towards -z.
    expect(placeOnOrbit(circle, 100, 0, place).distanceTo(new THREE.Vector3(0, 0, -UNITS_PER_AU))).toBeLessThan(1e-9);
    expect(placeOnOrbit({ ...circle, tilt: 0.5 }, 100, 0, place).y).toBeCloseTo(UNITS_PER_AU * Math.sin(0.5));
    // Carried around with a planet, but still on its own orbit.
    expect(longitude(placeOnOrbit(circle, 0, 1.2, place))).toBeCloseTo(1.2);
    // Closest to the Sun at perihelion.
    expect(placeOnOrbit({ ...circle, eccentricity: 0.2 }, 0, 0, place).length()).toBeCloseTo(UNITS_PER_AU * 0.8);
});

it('spreads bodies between its edges on orbits that obey Kepler', () => {
    const inner = 2.1 * UNITS_PER_AU, outer = 3.3 * UNITS_PER_AU, belt = new AsteroidBelt({ inner, outer, count: 400, sizeKm: 10 });
    for (const orbit of belt.swarm.orbits) {
        expect(orbit.axis).toBeGreaterThanOrEqual(inner); expect(orbit.axis).toBeLessThanOrEqual(outer);
        expect(2 * Math.PI / orbit.rate / (365.25 * 86400)).toBeCloseTo((orbit.axis / UNITS_PER_AU) ** 1.5);
        expect(orbit.brightness).toBeGreaterThan(0); expect(orbit.brightness).toBeLessThanOrEqual(1);
    }
    const quadrants = [0, 0, 0, 0];
    for (const orbit of belt.swarm.orbits) quadrants[Math.floor((longitude(placeOnOrbit(orbit, 1.8e9, 0, place)) + Math.PI) / (Math.PI / 2)) % 4]++;
    expect(Math.min(...quadrants)).toBeGreaterThan(70);
    disposeObject3D(belt);
});

it('sends nothing to the graphics card while bodies move, except for a new start after a long jump', () => {
    const belt = new AsteroidBelt({ inner: 420, outer: 660, count: 12, sizeKm: 10 }), { geometry, material } = belt.swarm;
    const motion = geometry.getAttribute('motion') as THREE.InstancedBufferAttribute, start = 1_791_417_600;
    belt.update(start, far);
    const version = motion.version;
    belt.update(start + 86400 * 30, far);
    expect(motion.version).toBe(version);
    expect(material.uniforms.uElapsed.value).toBe(86400 * 30);
    belt.update(start - 86400 * 365 * 50, far);
    expect(motion.version).toBe(version + 1);
    expect(material.uniforms.uElapsed.value).toBe(0);
    // The stored angle is the one that the orbit really has.
    const orbit = belt.swarm.orbits[3], time = start - 86400 * 365 * 50;
    expect(Math.abs(turned(motion.getX(3), orbit.anomaly + orbit.rate * time))).toBeLessThan(1e-6);
    disposeObject3D(belt);
});

it('keeps Trojans 60 degrees ahead of and behind their planet', () => {
    const trojans = new AsteroidBelt({ inner: 5.1 * UNITS_PER_AU, outer: 5.3 * UNITS_PER_AU, count: 200, sizeKm: 20, escort: true });
    for (const jupiter of [0, 2.5]) {
        const gaps = trojans.swarm.orbits.map(orbit => turned(jupiter, longitude(placeOnOrbit(orbit, 1.8e9, jupiter, place))));
        expect(gaps.filter(gap => gap > 0)).toHaveLength(100);
        for (const gap of gaps) expect(Math.abs(Math.abs(gap) - Math.PI / 3)).toBeLessThan(0.7);
    }
    disposeObject3D(trojans);
});

it('draws a rock as a solid shape only while the camera is beside it', () => {
    const belt = new AsteroidBelt({ inner: 420, outer: 660, count: 50, sizeKm: 10 }), time = 1_791_417_600;
    belt.update(time, far, 1);
    expect(belt.rocks.visible).toBe(false);
    placeOnOrbit(belt.swarm.orbits[7], time, 0, place);
    const beside = eye(place.x, place.y, place.z + kmToUnits(400));
    belt.update(time, beside, 1);
    expect(belt.rocks.visible).toBe(true);
    const matrix = new THREE.Matrix4(); belt.rocks.getMatrixAt(0, matrix);
    // Stored relative to the camera, in metres rather than light minutes.
    expect(new THREE.Vector3().setFromMatrixPosition(matrix).distanceTo(new THREE.Vector3(0, 0, -kmToUnits(400)))).toBeLessThan(kmToUnits(0.01));
    expect(belt.rocks.position.toArray()).toEqual(beside.position.toArray());
    belt.update(time, far, 0);
    expect(belt.rocks.visible).toBe(false);
    disposeObject3D(belt);
});

it('dims dots that crowd together when seen along their own plane', () => {
    const belt = new AsteroidBelt({ inner: 420, outer: 660, count: 5, sizeKm: 10 });
    belt.update(0, eye(300, 0, 0));
    const along = belt.swarm.material.opacity;
    belt.update(0, far);
    expect(along).toBeLessThan(belt.swarm.material.opacity / 2);
    disposeObject3D(belt);
});

it('applies quality counts within what exists, and disposes everything once', () => {
    const belt = new AsteroidBelt({ inner: 420, outer: 660, count: 12, sizeKm: 10 });
    belt.setCount(3); expect(belt.swarm.shown).toBe(3);
    belt.setCount(0); expect(belt.swarm.shown).toBe(0);
    belt.setCount(100); expect(belt.swarm.shown).toBe(12);
    const disposals = [belt.swarm.geometry, belt.swarm.material, belt.rocks.geometry, belt.rocks.material].map(item => vi.spyOn(item, 'dispose'));
    disposeObject3D(belt);
    for (const disposal of disposals) expect(disposal).toHaveBeenCalledOnce();
});

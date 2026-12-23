import * as THREE from 'three';
import { expect, it } from 'vitest';
import { AlienX } from '../objects/AlienX';
import { ALIEN_X_PARTS } from '../objects/AlienXBody';
import { bodyDistance } from '../objects/common/SmoothBody';
import { disposeObject3D } from '../core/SceneLifecycle';

const alienX = new AlienX();
expect(alienX.body.visible).toBe(false);
await alienX.prepare();
const { geometry } = alienX.body;
const position = geometry.getAttribute('position'), normal = geometry.getAttribute('normal'), index = geometry.index!.array;

it('wraps Alien X in one closed skin that lies on the sculpted shape', () => {
    const edges = new Set<string>();
    for (let i = 0; i < index.length; i += 3) {
        for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
            const edge = `${index[i + a]} ${index[i + b]}`;
            expect(edges.has(edge)).toBe(false);
            edges.add(edge);
        }
    }
    for (const edge of edges) if (!edges.has(edge.split(' ').reverse().join(' '))) throw new Error(`Open edge ${edge}`);
    let error = 0;
    for (let i = 0; i < position.count; i++) error = Math.max(error, Math.abs(bodyDistance(ALIEN_X_PARTS, position.getX(i), position.getY(i), position.getZ(i))));
    // About a quarter of the distance between samples.
    expect(error).toBeLessThan(0.006);
});

it('faces outwards', () => {
    const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], facing = new THREE.Vector3();
    let volume = 0;
    for (let i = 0; i < index.length; i += 3) {
        [a, b, c].forEach((corner, k) => corner.fromBufferAttribute(position, index[i + k]));
        volume += a.dot(b.clone().cross(c)) / 6;
    }
    expect(volume).toBeGreaterThan(0.5);
    for (let i = 0; i < position.count; i += 97) {
        facing.fromBufferAttribute(normal, i);
        a.fromBufferAttribute(position, i).addScaledVector(facing, 0.004);
        expect(bodyDistance(ALIEN_X_PARTS, a.x, a.y, a.z)).toBeGreaterThan(0);
    }
});

it('has three horns, and a thumb and four fingers on each hand', () => {
    /** Separate stretches of body along a line. */
    const crossings = (inside: (t: number) => boolean) => {
        let count = 0;
        for (let t = -1; t < 1; t += 0.002) if (inside(t) && !inside(t - 0.002)) count++;
        return count;
    };
    const solid = (x: number, y: number, z: number) => bodyDistance(ALIEN_X_PARTS, x, y, z) < 0;
    expect(crossings(x => [0.04, 0.09, 0.14].some(z => solid(x, 2.08, z)))).toBe(3);
    for (const side of [1, -1]) {
        const across = (y: number) => crossings(z => [0.84, 0.86, 0.88, 0.9, 0.92].some(x => solid(side * x, y, z)));
        // The fingertips reach below the thumb.
        expect(across(-0.76)).toBe(4);
        expect(crossings(z => z > 0.2 && [0.84, 0.86].some(x => solid(side * x, -0.64, z)))).toBe(1);
    }
});

it('wears its badge on the chest instead of inside or away from it', () => {
    const badge = alienX.getObjectByName('Omnitrix')!;
    expect(bodyDistance(ALIEN_X_PARTS, ...badge.position.toArray())).toBeGreaterThan(0);
    expect(bodyDistance(ALIEN_X_PARTS, ...badge.position.toArray())).toBeLessThan(0.06);
    disposeObject3D(alienX);
});

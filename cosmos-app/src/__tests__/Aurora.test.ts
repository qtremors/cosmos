import * as THREE from 'three';
import { expect, it } from 'vitest';
import { Aurora, AURORAS, auroraShows } from '../objects/common/Aurora';

const pole = new THREE.Vector3(0, 1, 0), reach = THREE.MathUtils.degToRad(29), top = 1.05;
const at = (degreesFromPole: number, distance = 1) => {
    const angle = THREE.MathUtils.degToRad(degreesFromPole);
    return new THREE.Vector3(Math.sin(angle), Math.cos(angle), 0).multiplyScalar(distance);
};

it('draws an oval only where some of it is above the horizon and in the night', () => {
    // Over the pole in its winter, and with the oval just inside the limb.
    expect(auroraShows(pole, reach, top, at(0, 3), at(113))).toBe(true);
    expect(auroraShows(pole, reach, top, at(105, 3), at(90))).toBe(true);
    // From the far side, and from close above the equator.
    expect(auroraShows(pole, reach, top, at(180, 3), at(113))).toBe(false);
    expect(auroraShows(pole, reach, top, at(90, 1.05), at(113))).toBe(false);
    // A pole in full summer light has no night to show it in.
    expect(auroraShows(pole, reach, top, at(0, 3), at(55))).toBe(false);
    expect(auroraShows(pole, reach, top, at(0, 3), at(67))).toBe(true);
});

it('uses finer curtains only close up', () => {
    const planet = new THREE.Group(), aurora = new Aurora(1, AURORAS.EARTH), camera = new THREE.PerspectiveCamera(45);
    planet.position.set(200, 0, 0); planet.add(aurora);
    const vertices = (distance: number) => {
        camera.position.set(200, distance, 0); camera.updateMatrixWorld();
        aurora.update(0, camera);
        const shown = aurora.children.filter((child): child is THREE.Mesh => child instanceof THREE.Mesh && child.visible);
        return Math.max(...shown.map(({ geometry }) => geometry.getAttribute('position').count));
    };
    expect(vertices(2)).toBeGreaterThan(vertices(60) * 2);
});

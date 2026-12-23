import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { bodyState, orbitPoints } from '../core/Ephemeris';
import { UNITS_PER_AU } from '../core/PhysicalScale';
import { SHAPES } from '../materials/Shape';
import { COMETS, Comet, cometActivity } from '../objects/solar/Comet';

const seconds = (date: string) => Date.parse(date) / 1000;
const DAY = 86400;
const distanceAu = (name: string, time: number) => bodyState(name, time).position.length() / UNITS_PER_AU;

/** The dust tail, the ion tail and the head, without the nucleus. */
const glow = (comet: Comet) => comet.children.filter((child): child is THREE.Mesh => child instanceof THREE.Mesh && child.renderOrder > 0);

/** Date and distance of the closest approach to the Sun within 200 days of a guess. */
function perihelion(name: string, guess: number): { time: number; distance: number } {
    let best = { time: guess, distance: Infinity };
    for (let time = guess - 200 * DAY; time < guess + 200 * DAY; time += DAY / 4) {
        const distance = distanceAu(name, time);
        if (distance < best.distance) best = { time, distance };
    }
    return best;
}

describe('comet orbits', () => {
    // Observed or predicted dates and distances, from published records rather than from the elements used here.
    it.each([
        ['Halley', '1910-04-20', 0.587], ['Halley', '1986-02-09', 0.586], ['Halley', '2061-07-28', 0.593],
        ['Hale-Bopp', '1997-04-01', 0.914], ['NEOWISE', '2020-07-03', 0.295],
        ['Churyumov-Gerasimenko', '2015-08-13', 1.243], ['Churyumov-Gerasimenko', '2021-11-02', 1.211], ['Encke', '2023-10-22', 0.339],
    ])('%s passes the Sun around %s', (name, date, distance) => {
        const closest = perihelion(name, seconds(date));
        expect(Math.abs(closest.time - seconds(date)) / DAY).toBeLessThan(1.5);
        expect(closest.distance).toBeCloseTo(distance, 2);
    });

    it('takes a set of elements from the nearest return, so Halley goes out and comes back', () => {
        expect(distanceAu('Halley', seconds('2023-12-09'))).toBeCloseTo(35.1, 0);
        expect(distanceAu('Halley', seconds('1986-02-09'))).toBeLessThan(0.6);
    });

    it('draws long, narrow orbits without corners at the Sun', () => {
        const points = orbitPoints(bodyState('Halley', seconds('1986-02-09')));
        const near = points.filter(point => point.length() < 1.2 * UNITS_PER_AU);
        expect(near.length).toBeGreaterThan(20);
        expect(points[0].distanceTo(points[points.length - 1])).toBeLessThan(0.5 * UNITS_PER_AU);
    });
});

describe('comet heads and tails', () => {
    const camera = new THREE.PerspectiveCamera(45, 1, 1e-6, 1e6);

    it('wakes near the Sun and sleeps far away', () => {
        for (const { vigour } of Object.values(COMETS)) {
            expect(cometActivity(1, vigour)).toBeCloseTo(vigour, 5);
            expect(cometActivity(0.5, vigour)).toBeGreaterThan(cometActivity(2, vigour) * 20);
            expect(cometActivity(6, vigour)).toBeLessThan(0.012);
            expect(Number.isFinite(cometActivity(0, vigour))).toBe(true);
        }
        const comet = new Comet('Halley', 0x55504c);
        comet.update(seconds('2023-12-09'), camera);
        expect(glow(comet).every(child => !child.visible)).toBe(true);
        // Nothing but the nucleus to look at.
        expect(comet.extent).toBe(comet.radius);
        comet.update(seconds('1986-03-01'), camera);
        expect(glow(comet).every(child => child.visible)).toBe(true);
        expect(comet.extent).toBeGreaterThan(comet.radius * 1e5);
    });

    it('points its tails away from the Sun, with the dust left behind along the orbit', () => {
        const comet = new Comet('Hale-Bopp', 0x57524e), time = seconds('1997-04-01');
        comet.update(time, camera);
        const [dust, ions] = glow(comet);
        const outward = comet.position.clone().normalize(), behind = bodyState('Hale-Bopp', time).velocity.normalize().negate();
        const axis = (mesh: THREE.Mesh, x: number, y: number) => new THREE.Vector3(x, y, 0).applyQuaternion(mesh.quaternion);
        expect(axis(dust, 1, 0).angleTo(outward)).toBeLessThan(1e-6);
        // Dust curves towards +y of its own frame.
        expect(axis(dust, 0, 1).dot(behind)).toBeGreaterThan(0.99);
        // The ion tail leans the same way, by the ratio of 44 km/s to the solar wind.
        const lean = THREE.MathUtils.radToDeg(axis(ions, 1, 0).angleTo(outward));
        expect(lean).toBeGreaterThan(5); expect(lean).toBeLessThan(8);
        expect(axis(ions, 1, 0).dot(behind)).toBeGreaterThan(0);
    });
});

describe('irregular bodies', () => {
    it.each(Object.entries(SHAPES))('%s stays a closed body whose highest point has the published radius', (_name, shape) => {
        let lowest = Infinity, highest = 0;
        const direction = new THREE.Vector3();
        for (let index = 0; index < 5000; index++) {
            const y = 1 - (index + 0.5) / 2500, flat = Math.sqrt(1 - y * y);
            const height = shape.height(direction.set(flat * Math.cos(index * 2.4), y, flat * Math.sin(index * 2.4)));
            lowest = Math.min(lowest, height); highest = Math.max(highest, height);
        }
        expect(lowest).toBeGreaterThan(0.2);
        expect(highest).toBeCloseTo(1, 2);
    });
});

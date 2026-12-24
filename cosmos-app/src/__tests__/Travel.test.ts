import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { afterEach, describe, expect, it } from 'vitest';
import { Journey, LONGEST_WAIT, pacing, type Obstacle } from '../core/Journey';
import { LabelOcclusion } from '../core/LabelOcclusion';
import { Pace } from '../core/Pace';
import { Picker } from '../core/Picking';
import { disposeObject3D } from '../core/SceneLifecycle';
import { setDrawingSize } from '../core/ScreenSize';
import { Streaks } from '../objects/common/Streaks';

afterEach(() => setDrawingSize(1080, 1));

const body = (x: number, y: number, z: number, radius: number): Obstacle => {
    const mesh = new THREE.Object3D(); mesh.position.set(x, y, z); mesh.updateMatrixWorld();
    return { mesh, radius, solid: true };
};

describe('pace', () => {
    const run = (pace: Pace, delta: number, frames = 12) => { let step = 0; for (let frame = 0; frame < frames; frame++) step = pace.step(delta); return step; };

    it('lets time pass as it does while frames are even, on fast and slow displays', () => {
        for (const delta of [1 / 144, 1 / 60, 1 / 20, 0.2]) expect(run(new Pace(), delta)).toBeCloseTo(delta, 10);
    });

    it('does not make up for a stall', () => {
        const pace = new Pace();
        run(pace, 1 / 60);
        for (const stall of [0.4, 0.12, 0.2]) expect(pace.step(stall)).toBeCloseTo(1 / 30, 10);
        expect(pace.step(1 / 60)).toBeCloseTo(1 / 60, 10);
        const slow = new Pace();
        run(slow, 0.1);
        expect(slow.step(0.5)).toBeCloseTo(0.15, 10);
    });

    it('makes up the time where stalls are the rule, without leaps', () => {
        // Eight quick frames for every slow one, as a graphics card that falls behind produces them.
        const pace = new Pace(), steps: number[] = [];
        run(pace, 0.017);
        let real = 0;
        for (let frame = 0; frame < 180; frame++) { const delta = frame % 9 ? 0.017 : 0.5; real += delta; steps.push(pace.step(delta)); }
        const moved = steps.reduce((sum, step) => sum + step);
        expect(real - moved).toBeLessThan(1.7);
        expect(Math.max(...steps)).toBeLessThan(0.15);
        // A new trip owes nothing.
        pace.reset();
        expect(pace.step(0.5)).toBeLessThan(0.034);
    });

    it('adapts when every frame is slower from now on, and never takes a leap', () => {
        const pace = new Pace();
        run(pace, 1 / 60);
        expect(run(pace, 0.1)).toBeCloseTo(0.1, 10);
        expect(run(pace, 2)).toBe(0.25);
    });
});

describe('setting off', () => {
    const earth = () => body(-120, 0, 160, 0.0085), saturn = () => body(1500, 20, 900, 0.078);
    const begin = () => {
        const from = earth(), to = saturn(), camera = new THREE.PerspectiveCamera();
        camera.position.copy(from.mesh.position).add(new THREE.Vector3(0, 0, 0.0234));
        const journey = new Journey(camera, { mesh: to.mesh, offset: out => out.set(0.28, 0, 0) }, [from, to]);
        return { from, to, camera, journey, start: camera.position.clone() };
    };
    const ahead = (camera: THREE.Camera, to: Obstacle) => camera.getWorldDirection(new THREE.Vector3()).angleTo(to.mesh.position.clone().sub(camera.position));

    it('speeds up and slows down smoothly around a steady middle', () => {
        const step = 1e-4, speed = (share: number) => (pacing(share + step) - pacing(share)) / step;
        expect([pacing(-1), pacing(0), pacing(1), pacing(2)]).toEqual([0, 0, 1, 1]);
        let last = 0;
        for (let share = 0; share < 1; share += 0.01) { expect(pacing(share)).toBeGreaterThanOrEqual(last); last = pacing(share); }
        expect(speed(0)).toBeLessThan(0.01); expect(speed(1 - step)).toBeLessThan(0.01);
        expect(speed(0.35)).toBeCloseTo(speed(0.55), 3);
        // Barely faster than the average, where easing alone would nearly double it.
        expect(speed(0.45)).toBeLessThan(1.6);
        for (const joint of [0.3, 0.58]) expect(speed(joint - 0.001)).toBeCloseTo(speed(joint + 0.001), 1);
    });

    it('turns to the destination first and waits there until it is ready', () => {
        const { camera, journey, start, to } = begin();
        for (let frame = 0; frame < 60; frame++) journey.update(1 / 60, false);
        expect(journey.departing).toBe(true);
        expect(camera.position.distanceTo(start)).toBeLessThan(1e-9);
        expect(ahead(camera, to)).toBeLessThan(0.05);
        for (let frame = 0; frame < 60; frame++) journey.update(1 / 60, true);
        expect(journey.departing).toBe(false);
        expect(camera.position.distanceTo(start)).toBeGreaterThan(1e-6);
    });

    it('does not wait for ever', () => {
        const { journey } = begin();
        for (let time = 0; time < LONGEST_WAIT + 1.5; time += 1 / 60) journey.update(1 / 60, false);
        expect(journey.departing).toBe(false);
    });

    it('takes no longer than announced when nothing holds it up, and can be cut short', () => {
        const { journey, camera, to } = begin();
        let time = 0;
        while (!journey.done) { journey.update(1 / 60); time += 1 / 60; }
        expect(time).toBeCloseTo(journey.duration, 1);
        const other = begin();
        other.journey.update(0.1); other.journey.finish(); other.journey.update(0);
        expect(other.camera.position.distanceTo(camera.position)).toBeLessThan(1e-9);
        expect(ahead(other.camera, to)).toBeLessThan(1e-4);
    });

    it('knows the empty middle of a trip from its ends', () => {
        const { journey } = begin(), seen: number[] = [];
        while (!journey.done) { journey.update(1 / 60); seen.push(journey.emptiness); }
        expect(seen[0]).toBe(0); expect(seen[seen.length - 1]).toBe(0);
        expect(Math.max(...seen)).toBe(1);
        // It comes and goes gradually.
        for (let frame = 1; frame < seen.length; frame++) expect(Math.abs(seen[frame] - seen[frame - 1])).toBeLessThan(0.12);
    });
});

it('draws lines of light only while they are called for', () => {
    const streaks = new Streaks();
    streaks.update(0, 0.016);
    expect(streaks.visible).toBe(false);
    for (let frame = 0; frame < 60; frame++) streaks.update(1, 0.016);
    expect(streaks.visible).toBe(true); expect(streaks.shown).toBeGreaterThan(0.95);
    for (let frame = 0; frame < 90; frame++) streaks.update(0, 0.016);
    expect([streaks.visible, streaks.shown]).toEqual([false, 0]);
    disposeObject3D(streaks);
});

describe('pointing at worlds', () => {
    const camera = new THREE.PerspectiveCamera(90, 1);
    camera.updateMatrixWorld();
    const pick = (targets: Obstacle[], x: number, y: number) => { setDrawingSize(1600, 2); return new Picker().pick(targets, camera, x, y, 800); };

    it('prefers what is really under the pointer, nearest first, and forgives a near miss of something small', () => {
        const giant = body(0, 0, -100, 40), moon = body(20, 0, -40, 2), speck = body(0, 90, -100, 0.001), behind = body(0, 0, 50, 10);
        const all = [giant, moon, speck, behind];
        expect(pick(all, 0, 0)).toBe(giant);
        expect(pick(all, 200, 0)).toBe(moon);
        expect(pick(all, 5, 368)).toBe(speck);
        expect(pick(all, 40, 390)).toBeNull();
        expect(pick([behind], 0, 0)).toBeNull();
    });
});

describe('names', () => {
    const named = (scene: THREE.Scene, name: string, x: number, radius: number) => {
        const world = Object.assign(new THREE.Object3D(), { radius }), element = document.createElement('div');
        element.textContent = name; world.position.set(x, 0, -100); world.add(new CSS2DObject(element)); scene.add(world);
        return { world, element, label: world.children[0] };
    };

    it('keeps the largest of names that would overlap, or the selected one', () => {
        const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(90, 1);
        const jupiter = named(scene, 'Jupiter', 0, 10), io = named(scene, 'Io', 1, 1), mars = named(scene, 'Mars', 60, 3);
        scene.updateMatrixWorld(); camera.updateMatrixWorld();
        const labels = new LabelOcclusion(scene, []), shown = () => [jupiter, io, mars].map(({ label }) => label.visible);
        labels.update(camera, 800, 800);
        expect(shown()).toEqual([true, false, true]);
        labels.update(camera, 800, 800, io.world);
        expect(shown()).toEqual([false, true, true]);
        // Faded names neither show nor take up room.
        jupiter.element.style.opacity = '0';
        labels.update(camera, 800, 800);
        expect(shown()).toEqual([false, true, true]);
        expect(labels.at(240, 4)).toBe(mars.world);
        expect(labels.at(240, 60)).toBeNull();
        labels.highlight(mars.world);
        expect(mars.element.classList.contains('is-hovered')).toBe(true);
        labels.highlight(null);
        expect(mars.element.classList.contains('is-hovered')).toBe(false);
    });

    it('does not flicker between two names of nearly the same importance', () => {
        const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(90, 1);
        const venus = named(scene, 'Venus', 0, 1), earth = named(scene, 'Earth', 30, 1.1);
        scene.updateMatrixWorld(); camera.updateMatrixWorld();
        const labels = new LabelOcclusion(scene, []);
        labels.update(camera, 800, 800);
        expect([venus.label.visible, earth.label.visible]).toEqual([true, true]);
        venus.element.style.opacity = '0'; labels.update(camera, 800, 800); venus.element.style.opacity = '1'; earth.element.style.opacity = '0';
        labels.update(camera, 800, 800); earth.element.style.opacity = '1';
        earth.world.position.x = 1; earth.world.updateMatrixWorld();
        labels.update(camera, 800, 800);
        expect([venus.label.visible, earth.label.visible]).toEqual([true, false]);
        labels.update(camera, 800, 800);
        expect([venus.label.visible, earth.label.visible]).toEqual([true, false]);
    });
});

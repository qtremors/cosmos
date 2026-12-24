import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import { WarmUp } from '../core/WarmUp';

const camera = new THREE.PerspectiveCamera(), scene = new THREE.Scene();
const planet = (name: string) => {
    const world = new THREE.Group(), surface = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
    world.name = name; surface.material.visible = false; world.add(surface);
    return { world, surface };
};

it('compiles one hidden world at a time while at rest, and leaves it hidden', async () => {
    const mars = planet('Mars'), phobos = planet('Phobos');
    mars.world.add(phobos.world);
    const seen: string[] = [];
    let finish = () => {};
    const renderer = { depth: false, compileAsync: null as never };
    const compileAsync = vi.fn((object: THREE.Object3D) => {
        seen.push(object.name);
        // The world will be drawn with a depth buffer, which the canvas lacks.
        expect(renderer.depth).toBe(true);
        const shown = (object.children[0] as typeof mars.surface);
        expect(shown.material.visible).toBe(true); expect(shown.frustumCulled).toBe(false);
        // A moon has its own turn.
        if (object === mars.world) expect(phobos.world.visible).toBe(false);
        return new Promise<void>(resolve => { finish = resolve; });
    });
    const warmUp = new WarmUp([mars.world, phobos.world].map(object => ({ object, scene })));
    renderer.compileAsync = compileAsync as never;
    warmUp.update(renderer, camera, 5, false);
    expect(seen).toEqual([]);
    warmUp.update(renderer, camera, 0.5, true);
    expect(seen).toEqual(['Mars']);
    expect(renderer.depth).toBe(false);
    expect(mars.surface.material.visible).toBe(false); expect(mars.surface.frustumCulled).toBe(true); expect(phobos.world.visible).toBe(true);
    warmUp.update(renderer, camera, 5, true);
    expect(seen).toEqual(['Mars']);
    finish(); await new Promise(resolve => setTimeout(resolve));
    // Shown for a single frame, so that the driver finishes too.
    expect(warmUp.isReady(mars.world)).toBe(false);
    warmUp.update(renderer, camera, 0.016, true);
    expect(mars.surface.material.visible).toBe(true); expect(phobos.world.visible).toBe(false);
    warmUp.afterDrawing();
    expect(mars.surface.material.visible).toBe(false); expect(phobos.world.visible).toBe(true);
    expect([warmUp.isReady(mars.world), warmUp.isReady(phobos.world)]).toEqual([true, false]);
    // The computer took five seconds over a frame, so it gets a rest.
    warmUp.update(renderer, camera, 0.5, true);
    expect(seen).toEqual(['Mars']);
    warmUp.update(renderer, camera, 3, true);
    expect(seen).toEqual(['Mars', 'Phobos']);
    finish(); await new Promise(resolve => setTimeout(resolve));
    warmUp.update(renderer, camera, 0.016, false); warmUp.afterDrawing();
    expect(warmUp.done).toBe(true);
});

it('takes a destination first, without rest, and survives a failure', async () => {
    const worlds = ['Venus', 'Mars', 'Jupiter'].map(name => planet(name).world);
    const compileAsync = vi.fn(async () => { throw new Error('lost'); });
    const warmUp = new WarmUp(worlds.map(object => ({ object, scene }))), renderer = { compileAsync, depth: false } as never;
    warmUp.hurry(worlds[2]);
    warmUp.update(renderer, camera, 0.016, false);
    expect(compileAsync).toHaveBeenLastCalledWith(worlds[2], camera, scene);
    await new Promise(resolve => setTimeout(resolve));
    warmUp.update(renderer, camera, 0.016, false);
    expect(compileAsync).toHaveBeenCalledTimes(1);
    expect(warmUp.isReady(worlds[2])).toBe(true);
    // At rest, what is wanted in view comes before what is next in line.
    warmUp.update(renderer, camera, 3, true, [worlds[1]]);
    expect(compileAsync).toHaveBeenLastCalledWith(worlds[1], camera, scene);
    await new Promise(resolve => setTimeout(resolve));
    warmUp.update(renderer, camera, 3, true, [worlds[1]]);
    expect(compileAsync).toHaveBeenLastCalledWith(worlds[0], camera, scene);
});

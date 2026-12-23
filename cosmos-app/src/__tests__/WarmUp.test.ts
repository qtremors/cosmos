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
    const compileAsync = vi.fn((object: THREE.Object3D) => {
        seen.push(object.name);
        const shown = (object.children[0] as typeof mars.surface);
        expect(shown.material.visible).toBe(true); expect(shown.frustumCulled).toBe(false);
        // A moon has its own turn.
        if (object === mars.world) expect(phobos.world.visible).toBe(false);
        return new Promise<void>(resolve => { finish = resolve; });
    });
    const warmUp = new WarmUp([mars.world, phobos.world], scene), renderer = { compileAsync } as never;
    warmUp.update(renderer, camera, 5, false);
    expect(seen).toEqual([]);
    warmUp.update(renderer, camera, 0.5, true);
    expect(seen).toEqual(['Mars']);
    expect(mars.surface.material.visible).toBe(false); expect(mars.surface.frustumCulled).toBe(true); expect(phobos.world.visible).toBe(true);
    warmUp.update(renderer, camera, 5, true);
    expect(seen).toEqual(['Mars']);
    finish(); await new Promise(resolve => setTimeout(resolve));
    warmUp.update(renderer, camera, 0.5, true);
    expect(seen).toEqual(['Mars', 'Phobos']);
    finish(); await new Promise(resolve => setTimeout(resolve));
    expect(warmUp.done).toBe(true);
});

it('takes a destination first, without rest, and survives a failure', async () => {
    const worlds = ['Venus', 'Mars', 'Jupiter'].map(name => planet(name).world);
    const compileAsync = vi.fn(async () => { throw new Error('lost'); });
    const warmUp = new WarmUp(worlds, scene), renderer = { compileAsync } as never;
    warmUp.hurry(worlds[2]);
    warmUp.update(renderer, camera, 0.016, false);
    expect(compileAsync).toHaveBeenLastCalledWith(worlds[2], camera, scene);
    await new Promise(resolve => setTimeout(resolve));
    warmUp.update(renderer, camera, 0.016, false);
    expect(compileAsync).toHaveBeenCalledTimes(1);
    warmUp.update(renderer, camera, 1, true);
    expect(compileAsync).toHaveBeenLastCalledWith(worlds[0], camera, scene);
});

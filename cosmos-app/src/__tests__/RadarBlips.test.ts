import * as THREE from 'three';
import { expect, it } from 'vitest';
import { EntityCategory, type EntityInfo } from '../core/Entity';
import { RadarBlips } from '../core/RadarBlips';
import { SystemId } from '../core/SystemId';

const entity = (id: string, x: number, more: Partial<EntityInfo> = {}) => {
    const mesh = new THREE.Object3D(); mesh.position.x = x;
    return { id, label: id, color: '#ffffff', mesh, system: SystemId.SOLAR_SYSTEM, category: EntityCategory.PLANET, ...more } as EntityInfo;
};

it('writes to the page only when a dot moves or its state changes', async () => {
    const viewport = document.createElement('div'), mars = entity('mars', 10);
    const blips = new RadarBlips(viewport, [mars], 100), camera = new THREE.PerspectiveCamera();
    const changes: MutationRecord[] = [], observer = new MutationObserver(records => { changes.push(...records); });
    observer.observe(viewport, { subtree: true, attributes: true });
    const draw = async (selected?: string) => {
        changes.length = 0;
        blips.update(camera, SystemId.SOLAR_SYSTEM, true, selected);
        await Promise.resolve();
        return changes.length;
    };
    expect(await draw()).toBeGreaterThan(0);
    const dot = viewport.querySelector<HTMLElement>('.radar-blip')!, left = dot.style.left;
    expect(dot.style.display).toBe('block');
    expect(await draw()).toBe(0);
    mars.mesh!.position.x = 40;
    expect(await draw()).toBeGreaterThan(0);
    expect(parseFloat(dot.style.left)).toBeGreaterThan(parseFloat(left));
    await draw('mars'); expect(dot.classList.contains('selected')).toBe(true);
    await draw(); expect(dot.classList.contains('selected')).toBe(false);
    observer.disconnect(); blips.dispose();
    expect(viewport.childElementCount).toBe(0);
});

it('hides fictional places when they are switched off', () => {
    const viewport = document.createElement('div');
    const blips = new RadarBlips(viewport, [entity('mars', 10), entity('egg', 10, { category: EntityCategory.EASTER_EGG })], 100);
    const shown = () => [...viewport.children].filter(dot => (dot as HTMLElement).style.display === 'block').map(dot => dot.id);
    const camera = new THREE.PerspectiveCamera();
    blips.update(camera, SystemId.SOLAR_SYSTEM, true, undefined); expect(shown()).toEqual(['mars', 'egg']);
    blips.update(camera, SystemId.SOLAR_SYSTEM, false, undefined); expect(shown()).toEqual(['mars']);
});

import * as THREE from 'three';
import { EntityCategory, type EntityInfo } from './Entity';
import { projectRadarPoint } from './Radar';
import { SystemId } from './SystemId';

interface Blip { element: HTMLElement; entity: EntityInfo; shown: boolean; selected: boolean; left: string; top: string }

/** Dots on the radar. The page is only touched where something moved, because every change costs a new layout. */
export class RadarBlips {
    private readonly blips: Blip[] = [];
    private readonly place = new THREE.Vector3();
    private readonly inverse = new THREE.Quaternion();

    constructor(viewport: HTMLElement | null | undefined, entities: readonly EntityInfo[], private readonly range: number) {
        if (!viewport) return;
        viewport.querySelectorAll('.radar-blip').forEach(element => element.remove());
        for (const entity of entities) {
            if (!entity.mesh) continue;
            const element = document.createElement('span');
            element.id = entity.id;
            element.className = 'radar-blip';
            element.style.backgroundColor = entity.color;
            element.style.display = 'none';
            element.title = entity.label;
            viewport.appendChild(element);
            this.blips.push({ element, entity, shown: false, selected: false, left: '', top: '' });
        }
    }

    update(camera: THREE.Camera, system: SystemId, fiction: boolean, selectedId: string | undefined): void {
        const { place } = this;
        this.inverse.copy(camera.quaternion).invert();
        for (const blip of this.blips) {
            const { element, entity } = blip;
            const allowed = fiction || (entity.system === SystemId.SOLAR_SYSTEM && entity.category !== EntityCategory.EASTER_EGG);
            const relevant = allowed && (entity.system === SystemId.INTERSTELLAR
                || (entity.system === system ? !entity.isSystemProxy : entity.isSystemProxy === true));
            const point = relevant ? projectRadarPoint(...this.direction(entity, camera, place), this.range) : null;
            if (blip.shown !== Boolean(point)) { blip.shown = Boolean(point); element.style.display = point ? 'block' : 'none'; }
            if (!point) continue;
            const left = `${point.x.toFixed(1)}%`, top = `${point.y.toFixed(1)}%`, selected = entity.id === selectedId;
            if (left !== blip.left) element.style.left = blip.left = left;
            if (top !== blip.top) element.style.top = blip.top = top;
            if (selected !== blip.selected) { blip.selected = selected; element.classList.toggle('selected', selected); }
        }
    }

    private direction(entity: EntityInfo, camera: THREE.Camera, place: THREE.Vector3): [x: number, z: number] {
        entity.mesh.getWorldPosition(place).sub(camera.position).applyQuaternion(this.inverse);
        return [place.x, place.z];
    }

    dispose(): void {
        this.blips.forEach(({ element }) => element.remove());
        this.blips.length = 0;
    }
}

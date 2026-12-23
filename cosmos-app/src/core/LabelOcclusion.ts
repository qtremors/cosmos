import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';

export interface LabelBlocker { mesh: THREE.Object3D; radius: number }

/** Whether a sphere covers a point, as seen from the camera at the origin. */
export function covers(point: THREE.Vector3, centre: THREE.Vector3, radius: number): boolean {
    const distance = point.length();
    const along = centre.dot(point) / distance;
    if (along <= 0 || along >= distance) return false;
    return centre.lengthSq() - along * along < radius * radius;
}

/** Page elements ignore the depth buffer, so labels behind a world are hidden here instead. */
export class LabelOcclusion {
    private labels: { element: HTMLElement; owner: THREE.Object3D }[] = [];
    private centres: THREE.Vector3[];
    private point = new THREE.Vector3();

    constructor(scene: THREE.Object3D, private blockers: LabelBlocker[]) {
        scene.traverse(object => { if (object instanceof CSS2DObject && object.parent) this.labels.push({ element: object.element, owner: object.parent }); });
        this.centres = blockers.map(() => new THREE.Vector3());
    }

    /** Call after the bodies have set their own label opacity for this frame. */
    update(camera: THREE.Camera): void {
        this.blockers.forEach((blocker, index) => blocker.mesh.getWorldPosition(this.centres[index]).sub(camera.position));
        for (const { element, owner } of this.labels) {
            if (element.style.opacity === '0') continue;
            owner.getWorldPosition(this.point).sub(camera.position);
            if (this.blockers.some((blocker, index) => blocker.mesh !== owner && covers(this.point, this.centres[index], blocker.radius))) element.style.opacity = '0';
        }
    }
}

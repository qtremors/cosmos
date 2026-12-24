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

interface Label { label: CSS2DObject; owner: THREE.Object3D; width: number; height: number; importance: number; shown: boolean; x: number; y: number }

/** Room, in CSS pixels, kept free around a name. */
const MARGIN = 3;
/** A name that is already shown gives way only to one that matters this much more, or names would take turns flickering. */
const LOYALTY = 1.6;

/** Roughly how large a name is. Measuring it would make the browser lay out the page in every frame. */
function sizeOf({ textContent, style }: HTMLElement): { width: number; height: number } {
    const font = parseFloat(style.fontSize) || 13;
    return { width: (textContent?.length ?? 0) * (font * 0.56 + 1) + 8, height: font * 1.5 };
}

/**
 * Decides which names to show. Page elements ignore the depth buffer, so names behind a world are hidden here
 * instead, and where names would overlap only the one of the largest body stays.
 */
export class LabelOcclusion {
    private readonly labels: Label[] = [];
    private readonly centres: THREE.Vector3[];
    private readonly point = new THREE.Vector3();
    private readonly placed: Label[] = [];
    private highlighted: THREE.Object3D | null = null;

    constructor(scene: THREE.Object3D, private readonly blockers: LabelBlocker[]) {
        scene.traverse(object => {
            if (!(object instanceof CSS2DObject) || !object.parent) return;
            const owner = object.parent, radius = 'radius' in owner ? Number(owner.radius) : 0;
            this.labels.push({ label: object, owner, ...sizeOf(object.element), importance: radius, shown: false, x: 0, y: 0 });
        });
        this.centres = blockers.map(() => new THREE.Vector3());
    }

    /**
     * Call after the bodies have set their own label opacity for this frame. Sizes are those of the view in CSS pixels.
     * The name of the selected body always stays.
     */
    update(camera: THREE.Camera, width: number, height: number, selected: THREE.Object3D | null = null): void {
        const { placed, point } = this;
        this.blockers.forEach((blocker, index) => blocker.mesh.getWorldPosition(this.centres[index]).sub(camera.position));
        placed.length = 0;
        for (const entry of this.labels) {
            const { label, owner } = entry;
            // Labels that cannot be seen are left out of the page altogether.
            label.visible = label.element.style.opacity !== '0';
            if (!label.visible) { entry.shown = false; continue; }
            owner.getWorldPosition(point).sub(camera.position);
            if (this.blockers.some((blocker, index) => blocker.mesh !== owner && covers(point, this.centres[index], blocker.radius))) { label.visible = entry.shown = false; continue; }
            label.getWorldPosition(point).project(camera);
            entry.x = point.x * width / 2; entry.y = point.y * height / 2;
            // Names outside the view take no room from those inside it.
            if (Math.abs(point.x) < 1.2 && Math.abs(point.y) < 1.2 && point.z >= -1 && point.z <= 1) placed.push(entry);
        }
        const rank = (entry: Label) => entry.owner === selected ? Infinity : entry.importance * (entry.shown ? LOYALTY : 1);
        placed.sort((a, b) => rank(b) - rank(a));
        for (let index = 0; index < placed.length; index++) {
            const entry = placed[index];
            let free = true;
            for (let other = 0; other < index && free; other++) {
                const taken = placed[other];
                free = !taken.shown || Math.abs(taken.x - entry.x) > (taken.width + entry.width) / 2 + MARGIN || Math.abs(taken.y - entry.y) > (taken.height + entry.height) / 2 + MARGIN;
            }
            entry.label.visible = entry.shown = free;
        }
    }
    /** The body whose name is shown at a place, in CSS pixels right of and above the middle of the view. */
    at(x: number, y: number): THREE.Object3D | null {
        const found = this.placed.find(entry => entry.shown && Math.abs(entry.x - x) < entry.width / 2 + MARGIN && Math.abs(entry.y - y) < entry.height / 2 + MARGIN);
        return found?.owner ?? null;
    }

    /** Mark one body's name, for example while the pointer is on it, and unmark the one before. */
    highlight(owner: THREE.Object3D | null): void {
        if (owner === this.highlighted) return;
        for (const entry of this.labels) if (entry.owner === owner || entry.owner === this.highlighted) entry.label.element.classList.toggle('is-hovered', entry.owner === owner);
        this.highlighted = owner;
    }
}

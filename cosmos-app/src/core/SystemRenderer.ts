import * as THREE from 'three';
import type { Renderer } from 'three/webgpu';

/** Each system has its own render list and light collection. Depth is shared between passes. */
export class SystemRenderer {
    readonly solar = new THREE.Scene();
    readonly quantum = new THREE.Scene();
    readonly interstellar = new THREE.Scene();
    readonly cosmic = new THREE.Scene();
    readonly fill = new THREE.AmbientLight(0xffffff, 0);

    constructor(root: THREE.Scene, solarObjects: THREE.Object3D[], quantumObjects: THREE.Object3D[], spaceObjects: THREE.Object3D[], cosmicObjects: THREE.Object3D[] = []) {
        this.interstellar.background = root.background;
        root.background = null;
        this.solar.add(...solarObjects, this.fill);
        this.quantum.add(...quantumObjects);
        this.interstellar.add(...spaceObjects);
        this.cosmic.add(...cosmicObjects);
        root.add(this.interstellar, this.cosmic, this.solar, this.quantum);
    }

    render(renderer: Renderer, camera: THREE.Camera, showSolar: boolean, showQuantum: boolean): void {
        // The first pass clears the picture; the rest are drawn into it.
        renderer.autoClear = true;
        renderer.render(this.interstellar, camera);
        renderer.autoClear = false;
        if (this.cosmic.children.some(child => child.visible)) renderer.render(this.cosmic, camera);
        if (showSolar) renderer.render(this.solar, camera);
        // The quantum beacon is rendered even when its model groups are hidden.
        if (showQuantum || this.quantum.children.some(child => child.visible)) renderer.render(this.quantum, camera);
    }
}

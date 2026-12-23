import * as THREE from 'three';
import { LineBasicNodeMaterial } from 'three/webgpu';
import { displayReferred } from '../../core/DisplayReferred';

/** A faint closed curve that shows where a body travels. */
export class OrbitLine extends THREE.Line<THREE.BufferGeometry, LineBasicNodeMaterial> {
    constructor(opacity: number) {
        super(new THREE.BufferGeometry(), displayReferred(new LineBasicNodeMaterial({ color: 0xffffff, transparent: true, opacity, depthWrite: false })));
        this.userData.orbitGuide = true;
    }

    /** Join the points up, and the last back to the first. */
    trace(points: THREE.Vector3[]): void {
        this.geometry.dispose();
        this.geometry = new THREE.BufferGeometry().setFromPoints([...points, points[0]]);
    }
}

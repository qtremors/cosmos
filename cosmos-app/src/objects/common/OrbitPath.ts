import * as THREE from 'three';
import { displayReferred } from '../../core/DisplayReferred';
import { bodyState, orbitPoints } from '../../core/Ephemeris';

const OPACITY = 0.18;

/** Instantaneous osculating orbit in the same frame as the body's ephemeris. */
export class OrbitPath extends THREE.LineLoop {
    private month = NaN;
    private normal = new THREE.Vector3(0, 1, 0);
    private size = 1;
    constructor(private body: string) {
        super(new THREE.BufferGeometry(), displayReferred(new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: OPACITY, depthWrite: false })));
        this.userData.orbitGuide = true;
    }
    update(time: number, camera: THREE.Vector3): void {
        this.refresh(time);
        // Seen from within its own plane an orbit is only a line across the view, so it steps back.
        const height = Math.abs(this.normal.dot(camera)) / Math.max(this.size, camera.length());
        (this.material as THREE.LineBasicMaterial).opacity = OPACITY * THREE.MathUtils.lerp(0.3, 1, THREE.MathUtils.smoothstep(height, 0, 0.2));
    }
    private refresh(time: number): void {
        const month = Math.floor(time / (86400 * 30));
        if (month === this.month) return;
        this.month = month;
        const points = orbitPoints(bodyState(this.body, time));
        this.size = Math.max(...points.map(point => point.length()));
        this.normal.crossVectors(points[0], points[Math.floor(points.length / 4)]).normalize();
        const geometry = new THREE.BufferGeometry().setFromPoints(points);
        this.geometry.dispose(); this.geometry = geometry;
    }
}

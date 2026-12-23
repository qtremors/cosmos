import * as THREE from 'three';
import { bodyState, orbitPoints } from '../../core/Ephemeris';
import { OrbitLine } from './OrbitLine';

const OPACITY = 0.18;

/** Instantaneous osculating orbit in the same frame as the body's ephemeris. */
export class OrbitPath extends OrbitLine {
    private month = NaN;
    private normal = new THREE.Vector3(0, 1, 0);
    private size = 1;
    constructor(private body: string, private readonly strength = OPACITY) {
        super(strength);
    }
    update(time: number, camera: THREE.Vector3): void {
        this.refresh(time);
        // Seen from within its own plane an orbit is only a line across the view, so it steps back.
        const height = Math.abs(this.normal.dot(camera)) / Math.max(this.size, camera.length());
        this.material.opacity = this.strength * THREE.MathUtils.lerp(0.3, 1, THREE.MathUtils.smoothstep(height, 0, 0.2));
    }
    private refresh(time: number): void {
        const month = Math.floor(time / (86400 * 30));
        if (month === this.month) return;
        this.month = month;
        const points = orbitPoints(bodyState(this.body, time));
        this.size = Math.max(...points.map(point => point.length()));
        this.normal.crossVectors(points[0], points[Math.floor(points.length / 4)]).normalize();
        this.trace(points);
    }
}

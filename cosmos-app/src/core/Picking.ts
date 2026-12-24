import * as THREE from 'three';
import { drawnHeight, pixelRadius } from './ScreenSize';

export interface Target { mesh: THREE.Object3D; radius: number }

/** CSS pixels around a small world that still count as pointing at it. */
const REACH = 12;

/**
 * The world at a place on screen, in CSS pixels right of and above the middle of a view of the given height. In front
 * of others comes the one whose disc is really there, nearest first; failing that, the one closest to the place.
 */
export class Picker {
    private readonly point = new THREE.Vector3();

    pick<T extends Target>(targets: Iterable<T>, camera: THREE.PerspectiveCamera, x: number, y: number, height: number): T | null {
        const { point } = this, width = height * camera.aspect, scale = height / drawnHeight();
        let covered: T | null = null, depth = Infinity, near: T | null = null, miss = REACH;
        for (const target of targets) {
            target.mesh.getWorldPosition(point);
            const distance = point.distanceTo(camera.position);
            // Inside a world there is nothing to point at, and behind the camera projection would mirror it into view.
            if (distance <= target.radius) continue;
            point.applyMatrix4(camera.matrixWorldInverse);
            if (point.z >= 0) continue;
            point.applyMatrix4(camera.projectionMatrix);
            const away = Math.hypot(point.x * width / 2 - x, point.y * height / 2 - y), radius = pixelRadius(camera, target.radius, distance) * scale;
            if (away <= radius) { if (distance < depth) { covered = target; depth = distance; } }
            else if (away - radius < miss) { near = target; miss = away - radius; }
        }
        return covered ?? near;
    }
}

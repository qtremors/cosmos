import * as THREE from 'three';
import { uniform } from 'three/tsl';

/** Drawn pixels per CSS pixel, so that dots keep their size at any drawing resolution. */
export const pixelScale = uniform(1);

let height = 1080;

/** Call when the drawing resolution changes. */
export function setDrawingSize(drawnHeight: number, scale: number): void { height = drawnHeight; pixelScale.value = scale; }

/** Height of the drawing, in drawn pixels. */
export const drawnHeight = (): number => height;

/** Radius on screen, in drawn pixels, of a sphere at a distance from the camera's eye. */
export function pixelRadius(camera: THREE.Camera, radius: number, distance: number): number {
    if (distance <= radius) return Infinity;
    const fov = camera instanceof THREE.PerspectiveCamera ? camera.getEffectiveFOV() : 45;
    return radius / Math.sqrt(distance * distance - radius * radius) * height / (2 * Math.tan(THREE.MathUtils.degToRad(fov / 2)));
}

import * as THREE from 'three';
import { UNITS_PER_AU } from './PhysicalScale';

const UP = new THREE.Vector3(0, 1, 0);

/**
 * Direction from a world to an arriving camera: mostly over the sunlit side, but far enough
 * round that the terminator gives it shape. `degrees` is the angle from the Sun's direction. Null close to the Sun, which has no dark side.
 */
export function sunlitArrival(position: THREE.Vector3, degrees = 48): THREE.Vector3 | null {
    if (position.length() < 0.05 * UNITS_PER_AU) return null;
    const direction = position.clone().negate().setY(0).normalize().applyAxisAngle(UP, THREE.MathUtils.degToRad(degrees));
    return direction.multiplyScalar(Math.cos(0.24)).setY(Math.sin(0.24));
}

import type * as THREE from 'three';
import { createSmoothBody, type Part, type Point } from './common/SmoothBody';

const limb = (from: Point, to: Point, start: number, end: number, blend: number): Part => ({ from, to, start, end, blend });
const mass = (at: Point, radii: Point, blend: number): Part => ({ at, radii, blend });

/** A finger of the open hand, bent once. The hand hangs at x = 0.9 with its palm turned in; z runs across it. */
const finger = (z: number, spread: number, length: number): Part[] => {
    const root: Point = [0.915, -0.6, z], joint: Point = [0.92, -0.6 - length * 0.5, z + spread * 0.5];
    return [limb(root, joint, 0.028, 0.026, 0.018), limb(joint, [0.895, -0.6 - length, z + spread], 0.026, 0.022, 0.01)];
};

/** The +x half of a lean, broad-shouldered figure about 4.5 units tall, hanging in space with its toes down. */
export const ALIEN_X_PARTS: readonly Part[] = [
    // Trunk: narrow waist, wide back and chest
    mass([0, 0.36, 0.01], [0.245, 0.48, 0.16], 0),
    mass([0, -0.06, -0.01], [0.27, 0.2, 0.17], 0.16),
    limb([0.13, 0.36, -0.03], [0.27, 0.86, -0.04], 0.12, 0.215, 0.14),
    mass([0, 0.85, -0.01], [0.33, 0.33, 0.2], 0.12),
    mass([0.2, 0.9, 0.125], [0.225, 0.15, 0.115], 0.05),
    // Neck and shoulders
    limb([0.03, 1.29, -0.04], [0.46, 1.09, -0.04], 0.12, 0.11, 0.12),
    limb([0, 1.05, -0.02], [0, 1.4, 0.02], 0.155, 0.13, 0.08),
    mass([0.57, 0.97, -0.02], [0.195, 0.215, 0.185], 0.07),
    // Head: tall skull, narrow jaw
    mass([0, 1.68, 0], [0.205, 0.25, 0.235], 0.05),
    limb([0, 1.57, 0.055], [0, 1.405, 0.12], 0.155, 0.075, 0.09),
    mass([0.08, 1.74, 0.17], [0.095, 0.032, 0.055], 0.05),
    // Three horns
    limb([0, 1.83, 0.12], [0, 2.02, 0.15], 0.058, 0.044, 0.07),
    limb([0, 2.02, 0.15], [0, 2.17, 0.13], 0.044, 0.024, 0.03),
    limb([0.125, 1.8, 0.045], [0.235, 1.99, 0.04], 0.064, 0.052, 0.07),
    limb([0.235, 1.99, 0.04], [0.265, 2.16, 0.045], 0.052, 0.04, 0.04),
    limb([0.265, 2.16, 0.045], [0.235, 2.31, 0.06], 0.04, 0.024, 0.03),
    // Arms
    limb([0.6, 0.93, -0.02], [0.78, 0.27, -0.05], 0.135, 0.095, 0.08),
    mass([0.68, 0.64, 0.015], [0.128, 0.2, 0.128], 0.07),
    limb([0.78, 0.27, -0.05], [0.88, -0.38, 0.05], 0.098, 0.055, 0.05),
    mass([0.81, 0.13, -0.02], [0.115, 0.2, 0.115], 0.07),
    // Hands
    mass([0.9, -0.5, 0.075], [0.045, 0.13, 0.088], 0.05),
    ...finger(0.14, 0.035, 0.215), ...finger(0.095, 0.01, 0.245), ...finger(0.048, -0.012, 0.23), ...finger(0.004, -0.035, 0.18),
    limb([0.885, -0.46, 0.14], [0.86, -0.56, 0.215], 0.034, 0.028, 0.03),
    limb([0.86, -0.56, 0.215], [0.845, -0.665, 0.235], 0.028, 0.022, 0.012),
    // Legs
    limb([0.165, -0.2, -0.01], [0.225, -1.13, 0.03], 0.185, 0.105, 0.1),
    mass([0.205, -0.56, 0.035], [0.178, 0.36, 0.175], 0.08),
    limb([0.225, -1.13, 0.03], [0.25, -1.93, -0.05], 0.103, 0.056, 0.05),
    mass([0.245, -1.4, -0.045], [0.118, 0.27, 0.13], 0.07),
    // Feet
    mass([0.25, -1.96, -0.06], [0.055, 0.07, 0.07], 0.05),
    limb([0.25, -1.98, -0.02], [0.268, -2.2, 0.12], 0.06, 0.048, 0.05),
    limb([0.268, -2.2, 0.12], [0.272, -2.3, 0.165], 0.048, 0.022, 0.03),
];

export const createAlienXBody = (): THREE.BufferGeometry =>
    createSmoothBody(ALIEN_X_PARTS, { half: 1.02, bottom: -2.42, top: 2.42, back: -0.34, front: 0.34 }, 0.022);

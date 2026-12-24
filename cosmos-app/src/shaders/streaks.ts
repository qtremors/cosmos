import { Fn, attribute, cameraProjectionMatrix, cos, float, fract, mix, positionGeometry, sin, smoothstep, varying, vec2, vec3, vec4, viewportSize } from 'three/tsl';
import { pixelScale } from '../core/ScreenSize';
import type { Float } from './functions';

/** Specks start this far ahead and are gone once they are this close, in arbitrary units of length. */
const FAR = 60, NEAR = 1.5;

export interface StreakInputs { travelled: Float; strength: Float; inverseExposure: Float }

/**
 * Specks of dust that fly past the camera and stretch with speed. Each has a random direction, distance from the line of
 * flight, place along it and brightness; only the distance travelled changes, so nothing is copied between frames.
 */
export const streaks = ({ travelled, strength, inverseExposure }: StreakInputs) => {
    const seed = attribute<'vec4'>('seed', 'vec4');
    const along = positionGeometry.y.mul(0.5).add(0.5);
    // Counts down from 1, far ahead, to 0, beside the camera.
    const ahead = float(1).sub(fract(seed.z.add(travelled)));
    const light = varying(strength.mul(mix(0.25, 1, seed.w)).mul(smoothstep(0, 0.12, ahead)).mul(smoothstep(1, 0.75, ahead)));
    return {
        vertex: Fn(() => {
            const angle = seed.x.mul(Math.PI * 2);
            // Nothing flies along the middle, where the destination is.
            const radius = mix(2.2, 15, seed.y);
            const depth = mix(NEAR, FAR, ahead).toVar();
            const across = vec2(cos(angle), sin(angle)).mul(radius);
            const project = (distance: Float) => cameraProjectionMatrix.mul(vec4(across, distance.negate(), 1));
            const head = project(depth).toVar(), tail = project(depth.add(strength.mul(9).add(0.05))).toVar();
            const pixels = viewportSize.div(pixelScale);
            const direction = head.xy.div(head.w).sub(tail.xy.div(tail.w)).mul(pixels).toVar();
            direction.divAssign(direction.length().max(1e-3));
            const end = mix(tail, head, along).toVar();
            const width = mix(0.35, 1.1, seed.w);
            return vec4(end.xy.add(vec2(direction.y, direction.x.negate()).mul(positionGeometry.x).mul(width).div(pixels).mul(2).mul(end.w)), end.zw);
        })(),
        fragment: Fn(() => {
            const x = varying(positionGeometry.x), y = varying(along);
            const glow = x.mul(x).oneMinus().mul(y.mul(y)).mul(light);
            return vec4(vec3(0.62, 0.78, 1).mul(glow).mul(inverseExposure).mul(0.5), 1);
        })(),
    };
};

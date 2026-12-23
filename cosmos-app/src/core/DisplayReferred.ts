import { output, uniform, vec4 } from 'three/tsl';
import type { NodeMaterial } from 'three/webgpu';
import type { Float } from '../shaders/functions';

/** Shared by every guide, marker and glow whose brightness is a viewing aid rather than reflected light. */
export const displayUniforms = { uInverseExposure: uniform(1) };
/** Blending happens in linear light, where translucency needs adjusting to look as it would on the canvas. */
export const displayAlpha = (alpha: Float): Float => alpha.pow(1.9);

/** Call once per frame. */
export function setDisplayExposure(exposure: number): void { displayUniforms.uInverseExposure.value = 1 / exposure; }

/** Keep an unlit material's appearance steady while automatic exposure compensates for faint sunlight. */
export function displayReferred<T extends NodeMaterial>(material: T): T {
    material.outputNode = vec4(output.rgb.mul(displayUniforms.uInverseExposure), displayAlpha(output.a));
    return material;
}

import { Fn, positionGeometry, vec4, viewportSize } from 'three/tsl';
import type { Float, Vec4 } from './functions';

/** A square of a chosen width in pixels, centred on a point that has been projected already. */
export const pixelQuad = Fn(([centre, size]: [Vec4, Float]) => {
    const at = centre.toVar();
    return vec4(at.xy.add(positionGeometry.xy.mul(size).div(viewportSize).mul(at.w)), at.zw);
});

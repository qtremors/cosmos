import { Discard, Fn, If, attribute, cameraProjectionMatrix, dot, exp, float, modelViewMatrix, positionGeometry, varying, vec4, viewportSize } from 'three/tsl';
import { pixelScale } from '../core/ScreenSize';
import type { Float, Vec3, Vec4 } from './functions';

/** A square of a chosen width in CSS pixels, centred on a point that has been projected already. */
export const pixelQuad = Fn(([centre, size]: [Vec4, Float]) => {
    const at = centre.toVar();
    return vec4(at.xy.add(positionGeometry.xy.mul(size).mul(pixelScale).div(viewportSize).mul(at.w)), at.zw);
});

/** A round point of light that fades out inside its square. */
export const starGlow = (color: Vec3) => {
    const corner = varying(positionGeometry.xy);
    return Fn(() => {
        const glow = exp(dot(corner, corner).mul(-3)).sub(0.05).toVar();
        If(glow.lessThanEqual(0), () => { Discard(); });
        return vec4(color.mul(glow), 1);
    })();
};

/** Width, in CSS pixels, of a star of a given magnitude. */
export const starSize = (magnitude: Float): Float => float(3.5).sub(magnitude).div(5).clamp(0, 1).smoothstep(0, 1).mul(2.6).add(2.2);
/** Compresses the enormous real brightness range so that faint stars still register. */
export const starLight = (magnitude: Float): Float => float(10).pow(magnitude.sub(1).mul(-0.232)).mul(2.2);

/** Worlds too small to have a shape, drawn like the stars around them. */
export const glints = (inverseExposure: Float) => {
    const magnitude = attribute<'float'>('magnitude', 'float');
    // Brighter than any star, a glint grows instead of blinding.
    const size = starSize(magnitude).add(magnitude.negate().sub(1.5).clamp(0, 4).mul(0.22));
    const light = varying(attribute<'vec3'>('tint', 'vec3').mul(starLight(magnitude.max(-1.2))).mul(attribute<'float'>('share', 'float')));
    return {
        vertex: pixelQuad(cameraProjectionMatrix.mul(modelViewMatrix.mul(vec4(attribute<'vec3'>('centre', 'vec3'), 1))), size),
        fragment: starGlow(light.mul(inverseExposure)),
    };
};

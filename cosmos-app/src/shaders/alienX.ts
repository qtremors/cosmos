import { Fn, asin, atan, cameraPosition, dot, fwidth, max, mix, modelWorldMatrix, normalGeometry, positionGeometry, positionWorld, pow, select, smoothstep, varying, vec2, vec3, vec4 } from 'three/tsl';
import type { TextureNode } from 'three/webgpu';

/** A body filled with stars that stay fixed in the sky as the camera moves, with white hands and green eyes. */
export const celestialBody = (sky: TextureNode) => Fn(() => {
    const normal = varying(modelWorldMatrix.mul(vec4(normalGeometry, 0)).xyz).normalize();
    const place = varying(positionGeometry);
    const view = positionWorld.sub(cameraPosition).normalize().toVar();
    const facing = max(dot(normal, view.negate()), 0).toVar();
    const side = place.x.abs().toVar();

    // Longitude jumps once around the sky; there, measure it from the other side.
    const longitude = atan(view.x, view.z).div(Math.PI * 2).toVar(), other = longitude.fract().toVar();
    const around = select(fwidth(longitude).lessThanEqual(fwidth(other)), longitude, other);
    const stars = sky.sample(vec2(around.mul(6), asin(view.y).mul(0.95).add(0.5))).rgb;
    const edge = facing.oneMinus().toVar();
    const night = stars.add(vec3(0.45, 0.62, 1).mul(pow(edge, 4).mul(0.75).add(pow(edge, 1.5).mul(0.2))));
    // The dark of the arms clears to white at the hands.
    const hand = smoothstep(0.05, -0.36, place.y).mul(smoothstep(0.7, 0.76, side));
    const color = mix(night, vec3(0.93, 0.96, 1).mul(facing.mul(0.55).add(0.45)), hand).toVar();

    // Eyes without pupils: pointed ovals that rise outwards.
    const from = vec2(side.sub(0.092), place.y.sub(1.665)).toVar();
    const eye = vec2(from.x.mul(0.95).add(from.y.mul(0.3)), from.y.mul(0.95).sub(from.x.mul(0.3))).toVar();
    const lid = eye.x.div(0.068).pow2().oneMinus().mul(0.028);
    const open = smoothstep(-0.003, 0.003, lid.sub(eye.y.abs())).mul(smoothstep(0.08, 0.1, place.z));
    // These colours were authored for direct display.
    return vec4(mix(pow(color, vec3(2.2)), vec3(0.35, 3.2, 0.5), open), 1);
})();

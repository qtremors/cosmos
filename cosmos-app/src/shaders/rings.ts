import { Discard, Fn, If, abs, dFdx, dFdy, dot, exp, float, length, max, min, mix, positionGeometry, pow, select, smoothstep, step, varying, vec2, vec3, vec4 } from 'three/tsl';
import type { TextureNode, UniformNode } from 'three/webgpu';
import type { LocalLightUniforms } from '../core/LocalLight';
import { LUMINANCE, type Float } from './functions';

const SAMPLES = 6;

export interface RingUniforms {
    uRadius: Float; uFlattening: Float; uForward: Float;
    uExtent: UniformNode<'vec2'>; uTint: UniformNode<'vec4'>; uProfile: TextureNode;
}

/** Rings lie in the y = 0 plane. Lengths are in planet radii. */
export const planetRings = ({ uCamera, uSun, uSunlight, uRadius, uFlattening, uForward, uExtent, uTint, uProfile }: LocalLightUniforms & RingUniforms) => Fn(() => {
    const local = varying(positionGeometry.div(uRadius)).toVar();
    const at = length(local).sub(uExtent.x).div(uExtent.y.sub(uExtent.x)).toVar();
    // Ringlets are far thinner than a pixel when seen from the side, so average over its width.
    const width = max(length(vec2(dFdx(at), dFdy(at))), 1e-7).toVar();
    If(at.lessThan(width.negate()).or(at.greaterThan(width.add(1))), () => { Discard(); });
    const profile = vec4(0).toVar();
    for (let index = 0; index < SAMPLES; index++) {
        const place = at.add(width.mul((index + 0.5) / SAMPLES - 0.5)).toVar();
        const ringlet = uProfile.sample(vec2(place, 0.5)).grad(vec2(width.div(SAMPLES), 0), vec2(0)).toVar();
        const covered = ringlet.a.mul(step(0, place)).mul(step(place, 1)).toVar();
        profile.addAssign(vec4(ringlet.rgb.mul(covered), covered));
    }
    const color = profile.rgb.div(max(profile.a, 1e-5)).toVar();
    const depth = min(profile.a.div(SAMPLES), 0.985).oneMinus().log().negate().toVar();

    const view = uCamera.sub(local).normalize().toVar();
    const sunHeight = max(abs(uSun.y), 0.01).toVar(), viewHeight = max(abs(view.y), 0.01).toVar();
    const cosine = dot(view, uSun).negate().toVar();
    // Icy boulders scatter light back towards the Sun; fine dust scatters it onwards.
    const back = pow(max(cosine.negate(), 0), 4).mul(0.5).add(1), onward = pow(max(cosine, 0), 6).mul(2.8);

    // Light scattered once by a thin layer of particles, seen from its sunlit or its shaded side.
    const lit = float(0).toVar();
    If(uSun.y.mul(view.y).greaterThan(0), () => {
        const path = sunHeight.reciprocal().add(viewHeight.reciprocal());
        lit.assign(exp(depth.negate().mul(path)).oneMinus().mul(sunHeight).div(sunHeight.add(viewHeight)));
    }).Else(() => {
        const difference = viewHeight.sub(sunHeight).toVar();
        difference.assign(select(abs(difference).lessThan(0.002), 0.002, difference));
        const through = sunHeight.div(difference).mul(exp(depth.negate().div(viewHeight)).sub(exp(depth.negate().div(sunHeight))));
        // Thick rings pass on a little light scattered many times.
        lit.assign(max(through, 0).add(exp(depth.negate()).oneMinus().mul(sunHeight).mul(0.05)));
    });

    // The planet's shadow, a flattened sphere swept away from the Sun.
    const stretch = vec3(1, uFlattening.reciprocal(), 1);
    const p = local.mul(stretch).toVar(), s = uSun.mul(stretch).normalize().toVar(), along = dot(p, s).toVar();
    const sunlit = select(along.greaterThan(0), 1, smoothstep(0.992, 1.006, length(p.sub(s.mul(along)))));

    const albedo = mix(color, uTint.rgb.mul(dot(color, LUMINANCE)), uTint.a);
    const light = albedo.mul(lit).mul(mix(back, onward, uForward)).mul(uSunlight).mul(sunlit);
    // Dust far too thin to hide anything is drawn brighter than it is, but not darker.
    return vec4(light, exp(depth.negate().div(viewHeight)).oneMinus().mul(uForward.oneMinus()));
})();

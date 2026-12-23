import { Fn, If, abs, cameraViewMatrix, dot, float, floor, fract, fwidth, length, materialColor, max, min, mix, modelNormalMatrix, normalViewGeometry, positionGeometry, pow, property, smoothstep, step, vec2, vec3, vec4, Loop } from 'three/tsl';
import type { TextureNode, UniformNode } from 'three/webgpu';
import { fineDetail } from '../core/Detail';
import { hash3, snoise, type Float, type Vec3 } from '../shaders/functions';
import type { SunlitMaterial } from './SunlitMaterial';

export interface RingShadowUniforms { uRingSun: UniformNode<'vec3'>; uRingExtent: UniformNode<'vec2'>; uRingProfile: TextureNode }

/** The shadow that rings cast onto their planet. Lengths are in the mesh's own units. */
export function addRingShadow(material: SunlitMaterial, { uRingSun, uRingExtent, uRingProfile }: RingShadowUniforms): void {
    material.shade = Fn(() => {
        const light = float(1).toVar();
        const along = positionGeometry.y.negate().div(uRingSun.y).toVar();
        const where = length(positionGeometry.xz.add(uRingSun.xz.mul(along))).sub(uRingExtent.x).div(uRingExtent.y.sub(uRingExtent.x)).toVar();
        const opacity = uRingProfile.sample(vec2(where, 0.5)).a;
        If(along.greaterThan(0).and(where.greaterThan(0)).and(where.lessThan(1)), () => {
            light.assign(pow(min(opacity, 0.985).oneMinus(), max(abs(uRingSun.y), 0.05).reciprocal()));
        });
        return light;
    })();
}

/** A stable number per world, so that no two share the same craters. */
export const groundSeed = (name: string): number => [...name].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 997, 7) / 10;

/** A layer of bowl-shaped craters with raised rims: slope in xyz, height in w. */
const craters = Fn(([p, amount]: [Vec3, Float]) => {
    const cell = floor(p).toVar(), f = fract(p).toVar(), side = step(0.5, f).mul(2).sub(1).toVar(), ground = vec4(0).toVar();
    // Craters are small enough that only the eight nearest cells can reach this point.
    Loop(8, ({ i }) => {
        const offset = vec3(float(i.mod(2)), float(i.div(2).mod(2)), float(i.div(4))).mul(side).toVar();
        const seed = hash3(cell.add(offset).add(100)).toVar();
        const size = seed.y.mul(seed.y).mul(seed.y).mul(0.35).add(0.08).toVar();
        const away = f.sub(offset).sub(0.2).sub(seed.yzx.mul(0.6)).toVar();
        const range = length(away).toVar(), d = range.div(size).toVar();
        If(seed.x.lessThanEqual(amount).and(d.lessThan(1.6)), () => {
            // A flat floor, a wall and a soft outer slope that reaches zero.
            const height = float(0).toVar(), slope = float(0).toVar();
            If(d.lessThan(1), () => {
                const t = d.sub(0.45).div(0.55).clamp(0, 1).toVar();
                height.assign(mix(-0.22, 0.09, smoothstep(0.45, 1, d)));
                slope.assign(t.mul(t.oneMinus()).mul(0.31 * 6 / 0.55));
            }).Else(() => {
                const outside = float(1.6).sub(d).div(0.6).clamp(0, 1).toVar();
                height.assign(outside.mul(outside).mul(0.09));
                slope.assign(outside.mul(-0.3));
            });
            ground.addAssign(vec4(away.mul(slope).div(max(range, 1e-4)), height.mul(size)).mul(seed.z.mul(0.65).add(0.35)));
        });
    });
    return ground;
}).setLayout({ name: 'craters', type: 'vec4', inputs: [{ name: 'p', type: 'vec3' }, { name: 'amount', type: 'float' }] });

/**
 * Generic cratered ground for worlds without a global map. It is an illustration of texture
 * and keeps the body's overall colour. Positions are taken in the body's own frame.
 */
export function addCrateredGround(material: SunlitMaterial, radius: number, seed: number, strength = 1): void {
    const local = positionGeometry.div(radius);
    // Worked out with the colour, then used again for the normal.
    const relief = property('vec4', 'groundRelief');
    material.colorNode = Fn(() => {
        const ground = local.add(seed).toVar(), slope = vec4(0).toVar();
        if (strength > 0) {
            // Layers fade out before they shrink below a pixel.
            const footprint = length(fwidth(local)).toVar();
            slope.assign(craters(ground.mul(1.7), 0.55).mul(vec4(1, 1, 1, 0.59)));
            If(footprint.lessThan(0.06), () => {
                slope.addAssign(craters(ground.mul(6.5).add(9), 0.6).mul(vec4(0.8, 0.8, 0.8, 0.15)).mul(smoothstep(0.02, 0.06, footprint).oneMinus()));
            });
            If(fineDetail.and(footprint.lessThan(0.02)), () => {
                slope.addAssign(craters(ground.mul(19).add(23), 0.65).mul(vec4(0.6, 0.6, 0.6, 0.05)).mul(smoothstep(0.006, 0.02, footprint).oneMinus()));
            });
        }
        relief.assign(slope);
        const mottle = snoise(ground.mul(1.4)).mul(0.20).add(snoise(ground.mul(4.5)).mul(0.11)).add(snoise(ground.mul(15)).mul(0.06));
        return materialColor.mul(mottle.add(0.92).add(slope.w.mul(1.2 * strength)).clamp(0.4, 1.35));
    })();
    if (strength > 0) material.normalNode = Fn(() => {
        // Tilt the surface by its slope, measured in the body's own frame.
        const upward = local.normalize();
        const slope = relief.xyz.sub(upward.mul(dot(relief.xyz, upward)));
        const tilt = cameraViewMatrix.mul(vec4(modelNormalMatrix.mul(slope), 0)).xyz;
        return normalViewGeometry.sub(tilt.mul(0.75 * strength)).normalize();
    })();
}

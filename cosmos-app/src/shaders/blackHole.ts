import { Break, Fn, If, Loop, abs, atan, bool, cross, dot, exp, float, floor, fract, int, length, max, min, mix, positionGeometry, pow, select, smoothstep, sqrt, vec3, vec4 } from 'three/tsl';
import type { CubeTextureNode, Texture3DNode, UniformNode } from 'three/webgpu';
import type { Float, Vec3 } from './functions';

const DISK_INNER = 3;
const DISK_OUTER = 14;
const DISK_TEMPERATURE = 3900;
const DISK_BRIGHTNESS = 3.4;
const DISK_OPACITY = 9;
/** Orbital motion is sped up; a real hole of this mass takes about half an hour per inner orbit. */
const ORBIT_RATE = 3.3;
const SHEAR_PERIOD = 24;

export interface BlackHoleUniforms {
    uSky: CubeTextureNode; uNoise: Texture3DNode; uToWorld: UniformNode<'mat3'>; uCamera: UniformNode<'vec3'>;
    uTime: UniformNode<'float'>; uBubble: UniformNode<'float'>; uSteps: UniformNode<'int'>; uInverseExposure: UniformNode<'float'>;
}

/** Linear-light blackbody colour, normalised so brightness is handled separately. */
const blackbody = Fn(([kelvin]: [Float]) => {
    const t = kelvin.clamp(1000, 30000).div(100).toVar(), above = max(t.sub(60), 1).toVar();
    const red = select(t.lessThanEqual(66), 1, pow(above, -0.1332).mul(1.2929));
    const green = select(t.lessThanEqual(66), t.log().mul(0.39008).sub(0.63184), pow(above, -0.0755).mul(1.1299));
    const blue = select(t.greaterThanEqual(66), 1, select(t.lessThanEqual(19), 0, max(t.sub(10), 1).log().mul(0.54321).sub(1.19625)));
    return pow(vec3(red, green, blue).clamp(0, 1), vec3(2.2));
}).setLayout({ name: 'blackbody', type: 'vec3', inputs: [{ name: 'kelvin', type: 'float' }] });

const halfThickness = (r: Float): Float => r.mul(0.03).add(0.05);

/** Orbiting gas is sheared by differential rotation; two overlapping cycles stop it winding up forever. */
const gasDensity = (p: Vec3, r: Float, uTime: Float, uNoise: Texture3DNode): Float => Fn(() => {
    const h = halfThickness(r).toVar(), density = float(0).toVar();
    const vertical = exp(p.y.mul(p.y).mul(-2).div(h.mul(h)));
    const radial = smoothstep(DISK_INNER, DISK_INNER + 0.5, r).mul(smoothstep(DISK_OUTER * 0.55, DISK_OUTER, r).oneMinus());
    const shape = radial.mul(vertical).toVar();
    If(shape.greaterThanEqual(0.002), () => {
        const angle = atan(p.z, p.x).toVar(), omega = sqrt(float(0.5).div(r.mul(r).mul(r))).mul(ORBIT_RATE).toVar();
        const pattern = float(0).toVar();
        for (const half of [0, 0.5]) {
            const cycle = uTime.div(SHEAR_PERIOD).add(half).toVar(), phase = fract(cycle).toVar();
            const seed = fract(floor(cycle).add(half).mul(0.381966)).toVar();
            // Starting pre-sheared makes the gas read as streaming filaments at every moment.
            const turns = angle.add(omega.mul(phase.add(0.6)).mul(SHEAR_PERIOD)).div(6.283185307).toVar();
            // Integer angular frequencies keep the tiling noise seamless around the disk.
            const broad = uNoise.sample(vec3(r.mul(0.16).add(seed), turns.mul(2), p.y.mul(0.2).add(seed))).level(int(0)).r;
            const fine = uNoise.sample(vec3(r.mul(0.55).sub(seed), turns.mul(5), p.y.mul(0.5))).level(int(0)).r;
            pattern.addAssign(broad.mul(0.55).add(fine.mul(0.45)).mul(abs(phase.mul(2).sub(1)).oneMinus()));
        }
        const filaments = smoothstep(0.3, 0.72, pattern).toVar();
        density.assign(shape.mul(filaments.mul(filaments).mul(1.6).add(0.035)));
    });
    return density;
})();

/** Light emitted toward the camera, with gravitational redshift and Doppler beaming. */
const gasEmission = Fn(([p, v, r]: [Vec3, Vec3, Float]) => {
    // Standard thin-disk temperature profile, normalised to its peak.
    const nearness = float(DISK_INNER).div(r).toVar();
    const profile = pow(nearness, 0.75).mul(pow(max(sqrt(nearness).oneMinus(), 0), 0.25)).div(0.488);
    const omega = sqrt(float(0.5).div(r.mul(r).mul(r)));
    // The ray is traced backwards, so the photon travels along -v.
    const angularMomentum = cross(p, v).y.negate();
    const shift = sqrt(max(float(1.5).div(r).oneMinus(), 0)).div(max(omega.mul(angularMomentum).oneMinus(), 0.05));
    const temperature = profile.mul(shift).toVar(), bolometric = temperature.mul(temperature).toVar();
    return blackbody(temperature.mul(DISK_TEMPERATURE)).mul(bolometric).mul(bolometric).mul(DISK_BRIGHTNESS);
}).setLayout({ name: 'gasEmission', type: 'vec3', inputs: [{ name: 'p', type: 'vec3' }, { name: 'v', type: 'vec3' }, { name: 'r', type: 'float' }] });

/**
 * Null geodesics around a non-rotating (Schwarzschild) black hole.
 * Lengths are in Schwarzschild radii: horizon 1, photon sphere 1.5, innermost stable orbit 3.
 */
export const blackHole = ({ uSky, uNoise, uToWorld, uCamera, uTime, uBubble, uSteps, uInverseExposure }: BlackHoleUniforms) => Fn(() => {
    const v = positionGeometry.sub(uCamera).normalize().toVar(), p = vec3(uCamera).toVar();
    const cameraRadius = length(uCamera).toVar();
    const light = vec3(0).toVar(), transmitted = float(1).toVar(), captured = bool(cameraRadius.lessThanEqual(1)).toVar();

    If(cameraRadius.greaterThan(uBubble), () => {
        const along = dot(p, v).toVar();
        const chord = sqrt(max(along.mul(along).sub(cameraRadius.mul(cameraRadius)).add(uBubble.mul(uBubble)), 0));
        p.addAssign(v.mul(along.negate().sub(chord)));
    }).ElseIf(captured.not(), () => {
        // Convert a hovering observer's local ray to Schwarzschild coordinates.
        const radial = p.div(cameraRadius).toVar(), inward = radial.mul(dot(v, radial)).toVar();
        const stretch = mix(sqrt(cameraRadius.reciprocal().oneMinus()).reciprocal(), 1, smoothstep(uBubble.mul(0.3), uBubble, cameraRadius));
        v.assign(inward.add(v.sub(inward).mul(stretch)));
    });

    const momentum = cross(p, v).toVar(), h2 = dot(momentum, momentum).toVar();
    // Bending fades to nothing at the bubble's edge so the lensed sky meets the real one.
    const bend = h2.mul(1.5).mul(smoothstep(uBubble.mul(0.5), uBubble, sqrt(h2)).oneMinus()).toVar();
    const stride = float(11).div(float(uSteps)).clamp(0.07, 0.22).toVar();

    Loop({ start: int(0), end: uSteps, type: 'int' }, () => {
        const r = length(p).toVar(), outward = dot(p, v).toVar();
        // Nothing moving inward inside the photon sphere ever comes back out.
        If(r.lessThan(1.5).and(outward.lessThan(0)), () => { captured.assign(true); });
        If(captured.or(r.greaterThan(uBubble.mul(1.001)).and(outward.greaterThan(0))), () => { Break(); });

        const dt = r.mul(stride).mul(select(r.greaterThan(DISK_OUTER + 2), 2, 1)).toVar(), h = halfThickness(r).toVar();
        const outside = abs(p.y).sub(h.mul(1.5)).toVar();
        const inDisk = r.greaterThan(DISK_INNER * 0.8).and(r.lessThan(DISK_OUTER + 1)).and(outside.lessThanEqual(0)).toVar();
        If(inDisk, () => {
            dt.assign(min(dt, h.mul(0.35).div(max(abs(v.y), 0.3))));
        }).ElseIf(outside.greaterThan(0).and(p.y.mul(v.y).lessThan(0)), () => {
            // Land on the disk's surface instead of striding through it, however long the step.
            const reach = outside.div(abs(v.y)).toVar();
            If(reach.lessThan(dt).and(length(p.xz.add(v.xz.mul(reach))).lessThan(DISK_OUTER + 1)), () => {
                dt.assign(max(reach, h.mul(0.1)).add(h.mul(0.02)));
            });
        });

        // Velocity Verlet integration of x'' = -3/2 h^2 x / r^5.
        const r2 = r.mul(r).toVar(), half = dt.mul(bend).mul(0.5).toVar();
        const halfV = v.sub(p.mul(half.div(r2.mul(r2).mul(r)))).toVar();
        const next = p.add(halfV.mul(dt)).toVar(), n2 = dot(next, next).toVar();
        const nextV = halfV.sub(next.mul(half.div(n2.mul(n2).mul(sqrt(n2))))).toVar();

        If(inDisk, () => {
            const middle = p.add(next).mul(0.5).toVar(), radius = length(middle).toVar();
            const density = gasDensity(middle, radius, uTime, uNoise).toVar();
            If(density.greaterThan(0), () => {
                const absorbed = exp(density.negate().mul(DISK_OPACITY).mul(dt)).oneMinus().toVar();
                light.addAssign(gasEmission(middle, halfV, radius).mul(transmitted).mul(absorbed));
                transmitted.mulAssign(absorbed.oneMinus());
            });
            If(transmitted.lessThan(0.01), () => { transmitted.assign(0); Break(); });
        });
        p.assign(next);
        v.assign(nextV);
    });

    If(captured.not().and(transmitted.greaterThan(0)), () => {
        light.addAssign(uSky.sample(uToWorld.mul(v)).level(float(0)).rgb.mul(transmitted));
    });
    // Exposure compensates for faint sunlight; it must not brighten a self-luminous disk.
    return vec4(light.mul(uInverseExposure), 1);
})();

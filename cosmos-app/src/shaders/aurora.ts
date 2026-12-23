import { Fn, attribute, cameraProjectionMatrix, cos, dot, exp, float, length, max, mix, modelViewMatrix, sin, smoothstep, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import type { UniformNode } from 'three/webgpu';
import { snoise, type Float, type Vec3 } from './functions';

export type AuroraUniforms = {
    /** Direction of the Sun in the planet's own frame. */
    uSun: UniformNode<'vec3'>;
    /** Magnetic pole, and two directions at right angles to it. */
    uPole: UniformNode<'vec3'>; uEast: UniformNode<'vec3'>; uNorth: UniformNode<'vec3'>;
    /** Angle from the pole, lowest and highest point in planet radii. */
    uOval: UniformNode<'float'>; uBottom: UniformNode<'float'>; uTop: UniformNode<'float'>;
    uLow: UniformNode<'vec3'>; uHigh: UniformNode<'vec3'>;
    uStrength: UniformNode<'float'>; uTime: UniformNode<'float'>; uRadius: UniformNode<'float'>;
    /** Keeps the glow steady while exposure makes up for faint sunlight. */
    uInverseExposure: UniformNode<'float'>;
};

/** How far a curtain hangs from the middle of the oval, in radians: broad waves with ever smaller folds. */
const folds = (around: Vec3, curtain: Float, time: Float): Float => snoise(around.mul(1.6).add(vec3(0, curtain.mul(3), time.mul(0.006)))).mul(0.030)
    .add(snoise(around.mul(6.5).add(vec3(curtain.mul(5), 0, time.mul(0.015)))).mul(0.010))
    .add(snoise(around.mul(22).add(vec3(0, time.mul(0.03), curtain.mul(7)))).mul(0.0028));

/** Curtains of light that stand on an oval around the magnetic pole. uv.x runs around it and uv.y upwards. */
export const auroraVertex = (u: AuroraUniforms) => Fn(() => {
    const angle = uv().x.mul(Math.PI * 2), curtain = attribute<'float'>('curtain', 'float');
    const around = vec3(cos(angle), sin(angle), 0).toVar();
    const outward = u.uEast.mul(around.x).add(u.uNorth.mul(around.y)).toVar();
    // The solar wind presses the oval towards the night side.
    const night = dot(outward, u.uSun).negate().mul(0.045);
    const from = u.uOval.add(night).add(curtain.mul(0.020)).add(folds(around, curtain, u.uTime)).toVar();
    const height = mix(u.uBottom, u.uTop, uv().y);
    const place = u.uPole.mul(cos(from)).add(outward.mul(sin(from))).mul(height);
    return cameraProjectionMatrix.mul(modelViewMatrix.mul(vec4(place.mul(u.uRadius), 1)));
})();

export const auroraFragment = (u: AuroraUniforms) => Fn(() => {
    const angle = uv().x.mul(Math.PI * 2), curtain = varying(attribute<'float'>('curtain', 'float')), up = uv().y;
    const around = vec3(cos(angle), sin(angle), 0).toVar();
    const outward = u.uEast.mul(around.x).add(u.uNorth.mul(around.y)).toVar();
    // Daylight drowns it.
    const sunHeight = dot(u.uPole.mul(cos(u.uOval)).add(outward.mul(sin(u.uOval))), u.uSun);
    const dark = smoothstep(0.02, -0.16, sunHeight);
    // Rays along the magnetic field, and stretches where nothing falls in.
    const rays = snoise(vec3(around.xy.mul(95), curtain.mul(3).add(u.uTime.mul(0.05)))).mul(0.5).add(0.62);
    const broad = smoothstep(-0.45, 0.6, snoise(vec3(around.xy.mul(2.3), curtain.add(u.uTime.mul(0.011)))));
    // Oxygen glows green above a sharp lower edge, and red where the air is thinnest.
    const profile = smoothstep(0, 0.05, up).mul(exp(up.mul(-5.2)).add(exp(up.mul(-2.1)).mul(0.13))).mul(smoothstep(1, 0.7, up));
    const color = mix(u.uLow, u.uHigh, smoothstep(0.12, 0.62, up));
    return vec4(color.mul(profile).mul(max(rays, 0)).mul(broad).mul(dark).mul(u.uStrength).mul(u.uInverseExposure), 1);
})();

/** The same light seen from straight above, where curtains are only thin lines: a soft band on a shell. */
export const auroraGlow = (u: AuroraUniforms, local: Vec3) => Fn(() => {
    const up = varying(local).normalize().toVar(), pole = dot(up, u.uPole).toVar();
    const flat = up.sub(u.uPole.mul(pole)).toVar(), outward = flat.div(max(length(flat), 1e-4)).toVar();
    const around = vec3(dot(outward, u.uEast), dot(outward, u.uNorth), 0).toVar();
    const middle = u.uOval.add(dot(outward, u.uSun).mul(-0.045)).toVar();
    const from = length(vec2(length(flat), 0)).asin().sub(middle).sub(folds(around, float(0), u.uTime)).toVar();
    const band = exp(from.mul(from).mul(-2600)).add(exp(from.sub(0.02).pow(2).mul(-900)).mul(0.2));
    const broad = smoothstep(-0.45, 0.6, snoise(vec3(around.xy.mul(2.3), u.uTime.mul(0.011))));
    const dark = smoothstep(0.02, -0.16, dot(up, u.uSun));
    return vec4(u.uLow.mul(band).mul(broad).mul(dark).mul(u.uStrength).mul(u.uInverseExposure).mul(0.07).mul(smoothstep(0, 0.2, pole)), 1);
})();

import { Discard, Fn, If, Loop, abs, atan, cos, dot, exp, float, fract, int, length, max, min, mix, positionGeometry, pow, screenCoordinate, select, sin, smoothstep, sqrt, varying, vec2, vec3, vec4 } from 'three/tsl';
import type { UniformNode } from 'three/webgpu';
import { fineDetail } from '../core/Detail';
import { snoise, type Float, type Vec3 } from './functions';

export type ComaUniforms = {
    /** Camera and Sun as seen from the nucleus, in radii of the coma and in its axes. */
    uCamera: UniformNode<'vec3'>; uSun: UniformNode<'vec3'>;
    uStrength: UniformNode<'float'>; uGas: UniformNode<'float'>; uTime: UniformNode<'float'>; uInverseExposure: UniformNode<'float'>;
};

const DUST = vec3(1, 0.88, 0.72), GAS = vec3(0.30, 1, 0.70), IONS = vec3(0.26, 0.50, 1);

/**
 * Gas and dust that stream away from the nucleus in every direction, thinning with the square of the distance.
 * Stepping by angle instead of distance sums that up exactly, from outside as well as from beside the nucleus.
 */
export const coma = ({ uCamera, uSun, uStrength, uGas, uTime, uInverseExposure }: ComaUniforms) => Fn(() => {
    const ray = varying(positionGeometry).sub(uCamera).normalize().toVar();
    const along = dot(uCamera, ray).toVar(), nearest = uCamera.sub(ray.mul(along)).toVar();
    const miss = max(length(nearest), 1e-7).toVar();
    If(miss.greaterThanEqual(1), () => { Discard(); });
    const half = sqrt(max(miss.mul(miss).oneMinus(), 0)).toVar();
    const from = atan(max(along, half.negate()).div(miss)).toVar(), to = atan(half.div(miss)).toVar();
    const steps = select(fineDetail, int(9), int(4)), stride = max(to.sub(from), 0).div(float(steps)).toVar();
    const outward = nearest.div(miss).toVar(), flow = float(0).toVar();
    Loop({ start: int(0), end: steps, type: 'int' }, ({ i }) => {
        const angle = from.add(float(i).add(0.5).mul(stride)).toVar();
        const direction = outward.mul(cos(angle)).add(ray.mul(sin(angle))).toVar();
        // Only sunlit ground boils away, much of it through a few narrow jets.
        const day = smoothstep(-0.5, 0.9, dot(direction, uSun));
        const jet = smoothstep(0.3, 0.9, snoise(direction.mul(3.4).add(vec3(0, uTime.mul(0.01), 7)))).mul(3.6);
        flow.addAssign(day.mul(jet.add(0.45)).add(0.12));
    });
    const column = flow.mul(stride).div(miss).toVar();
    // Close to the nucleus the same light fills more of the view, so the camera is stopped down.
    const distance = min(length(uCamera), 1).toVar();
    const light = column.mul(distance).mul(uStrength).mul(pow(miss.oneMinus(), 1.5)).mul(distance.oneMinus().mul(-0.55).add(1)).toVar();
    const color = mix(DUST, GAS, uGas.mul(smoothstep(0.02, 0.4, miss)));
    return vec4(color.mul(min(light, 6)).mul(uInverseExposure), 1);
})();

export type TailUniforms = {
    /** Camera in the tail's own frame, in tail lengths: +x away from the Sun, +y behind the comet's motion. */
    uCamera: UniformNode<'vec3'>; uExtent: UniformNode<'vec3'>; uCentre: UniformNode<'vec3'>;
    uStrength: UniformNode<'float'>; uTime: UniformNode<'float'>; uInverseExposure: UniformNode<'float'>;
};
/** `density` has rays and bands; `plain` is its average, for Low quality. */
interface TailForm { color: Vec3; width: (x: Float) => Float; depth: (x: Float) => Float; bend: (x: Float) => Float; density: (x: Float, across: Float, deep: Float, time: Float) => Float; plain: (x: Float) => Float }

/** Dust that sunlight pushes away: broad, yellowish and left behind along the orbit. */
export const DUST_TAIL: TailForm = {
    color: DUST,
    width: x => x.mul(0.17).add(0.006), depth: x => x.mul(0.035).add(0.004), bend: x => x.mul(x).mul(0.3).add(x.mul(0.03)),
    density: (x, across, _deep, _time) => {
        // Grains let go at the same time lie along the same faint band.
        const bands = snoise(vec3(across.mul(3.2).add(x.mul(2)), x.mul(0.7), 4)).mul(0.28).add(snoise(vec3(across.mul(8).add(x.mul(5)), x, 9)).mul(0.14)).add(0.9);
        // Sharper on the leading side, ragged on the other.
        return bands.mul(exp(x.mul(-2.6))).mul(smoothstep(1, 0.55, x));
    },
    plain: x => exp(x.mul(-2.6)).mul(smoothstep(1, 0.55, x)).mul(0.9),
};
/** Ionised gas carried off by the solar wind: narrow, blue, straight and full of rays. */
export const ION_TAIL: TailForm = {
    color: IONS,
    width: x => x.mul(0.032).add(0.0025), depth: x => x.mul(0.032).add(0.0025), bend: x => x.mul(0),
    density: (x, across, deep, time) => {
        const rays = snoise(vec3(across.mul(2.6), deep.mul(2.6), x.mul(2.2).sub(time.mul(0.012)))).toVar();
        const knots = snoise(vec3(across.mul(0.8), deep.mul(0.8).add(5), x.mul(9).sub(time.mul(0.05)))).mul(0.3).add(1);
        return smoothstep(-0.5, 0.9, rays).mul(1.5).add(0.15).mul(knots).mul(exp(x.mul(-1.9))).mul(smoothstep(1, 0.4, x));
    },
    plain: x => exp(x.mul(-1.9)).mul(smoothstep(1, 0.4, x)).mul(0.75),
};

/** A glowing volume inside an ellipsoid, from any side and from within. */
export const cometTail = ({ uCamera, uExtent, uCentre, uStrength, uTime, uInverseExposure }: TailUniforms, { color, width, depth, bend, density, plain }: TailForm) => Fn(() => {
    const ray = varying(positionGeometry).sub(uCamera).normalize().toVar();
    const origin = uCamera.sub(uCentre).div(uExtent).toVar(), direction = ray.div(uExtent).toVar();
    const a = dot(direction, direction).toVar(), b = dot(origin, direction).toVar(), c = dot(origin, origin).sub(1).toVar();
    const root = b.mul(b).sub(a.mul(c)).toVar();
    If(root.lessThanEqual(0), () => { Discard(); });
    root.assign(sqrt(root));
    const start = max(b.negate().sub(root).div(a), 0).toVar(), end = b.negate().add(root).div(a).toVar();
    If(end.lessThanEqual(start), () => { Discard(); });
    // Near its head the tail is far thinner than the ellipsoid, so keep to where the line of sight meets it.
    const sideways = max(dot(ray.yz, ray.yz), 1e-5).toVar();
    const middle = dot(uCamera.yz, ray.yz).negate().div(sideways).clamp(start, end).toVar();
    const there = uCamera.x.add(ray.x.mul(middle)).clamp(0, 1).toVar();
    const reach = width(there).mul(2.4).add(abs(bend(there)).mul(1.3)).add(0.004).div(sqrt(sideways)).toVar();
    start.assign(max(start, middle.sub(reach))); end.assign(min(end, middle.add(reach)));

    const steps = select(fineDetail, int(22), int(9)), stride = max(end.sub(start), 0).div(float(steps)).toVar(), light = float(0).toVar();
    const jitter = fract(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715))).mul(52.9829189)).toVar();
    Loop({ start: int(0), end: steps, type: 'int' }, ({ i }) => {
        const p = uCamera.add(ray.mul(start.add(float(i).add(jitter).mul(stride)))).toVar();
        If(p.x.greaterThan(0).and(p.x.lessThan(1)), () => {
            const wide = width(p.x).toVar(), deep = depth(p.x).toVar();
            const across = p.y.sub(bend(p.x)).div(wide).toVar(), through = p.z.div(deep).toVar();
            const spread = across.mul(across).add(through.mul(through)).toVar();
            If(spread.lessThan(7), () => {
                // The same matter in a wider tail is thinner.
                const matter = plain(p.x).toVar();
                If(fineDetail, () => { matter.assign(density(p.x, across, through, uTime)); });
                light.addAssign(exp(spread.negate()).mul(matter).div(wide.add(0.02)).mul(smoothstep(0, 0.004, p.x)));
            });
        });
    });
    return vec4(color.mul(min(light.mul(stride).mul(uStrength), 3)).mul(uInverseExposure), 1);
})();

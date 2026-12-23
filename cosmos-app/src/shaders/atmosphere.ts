import { Discard, Fn, If, Loop, dot, exp, float, int, length, max, positionGeometry, pow, select, sqrt, varying, vec4 } from 'three/tsl';
import { fineDetail } from '../core/Detail';
import type { LocalLightUniforms } from '../core/LocalLight';
import { LUMINANCE, airColumn, type Float, type Vec3 } from './functions';

export interface AirUniforms { uRadius: Float; uTop: Float; uScaleHeight: Float; uGas: Vec3; uHaze: Vec3; uHazeAbsorption: Vec3; uHazeForward: Float }

/** Single scattering through a shell of air. Lengths are in planet radii, in the planet's own flattened frame. */
export const atmosphere = ({ uCamera, uSun, uSunlight, uRadius, uTop, uScaleHeight, uGas, uHaze, uHazeAbsorption, uHazeForward: g }: LocalLightUniforms & AirUniforms, sunVisible: Float) => Fn(() => {
    const local = varying(positionGeometry.div(uRadius));
    const ray = local.sub(uCamera).normalize().toVar();
    // Measure from the point of closest approach, which stays accurate from far away.
    const middle = dot(uCamera, ray).negate().toVar();
    const nearest = uCamera.add(ray.mul(middle)).toVar();
    const nearestSq = dot(nearest, nearest).toVar(), topSq = uTop.mul(uTop).toVar();
    If(nearestSq.greaterThanEqual(topSq), () => { Discard(); });
    const halfChord = sqrt(max(topSq.sub(nearestSq), 0)).toVar();
    const start = max(halfChord.negate(), middle.negate()).toVar(), end = halfChord.toVar();
    const ground = sqrt(max(nearestSq.oneMinus(), 0)).negate().toVar();
    const overGround = nearestSq.lessThan(1).and(ground.greaterThan(middle.negate())).toVar();
    If(overGround, () => { end.assign(ground); });
    If(end.lessThanEqual(start), () => { Discard(); });
    // Nothing to add where the whole path lies in the planet's shadow.
    const sunward = dot(nearest, uSun).toVar(), cosine = dot(ray, uSun).toVar();
    const lightest = max(sunward.add(cosine.mul(start)), sunward.add(cosine.mul(end)));
    If(overGround.and(lightest.lessThan(sqrt(topSq.sub(1)).negate())), () => { Discard(); });

    const x = uScaleHeight.reciprocal().toVar();
    // Paths that graze the limb cross far more air than those ending on the ground.
    const steps = select(overGround, select(fineDetail, int(8), int(5)), select(fineDetail, int(14), int(8))).toVar();
    const stride = end.sub(start).div(float(steps)).toVar();
    const extinction = uGas.add(uHaze).add(uHazeAbsorption).toVar();
    const gasPhase = cosine.mul(cosine).add(1).mul(0.0596831);
    const hazePhase = g.mul(g).oneMinus().mul(0.0795775).div(pow(g.mul(g).add(1).sub(g.mul(cosine).mul(2)), 1.5));
    // Light scattered more than once arrives from every direction.
    const scatter = uGas.mul(gasPhase.add(0.03)).add(uHaze.mul(hazePhase.add(0.03))).toVar();

    const light = uGas.mul(0).toVar(), column = float(0).toVar();
    Loop({ start: int(0), end: steps, type: 'int' }, ({ i }) => {
        const p = nearest.add(ray.mul(start.add(float(i).add(0.5).mul(stride)))).toVar();
        const r = length(p).toVar(), h = max(r.sub(1), 0).mul(x).toVar();
        const air = exp(h.negate()).mul(stride).mul(x).toVar();
        column.addAssign(air.mul(0.5));
        light.addAssign(exp(extinction.negate().mul(column.add(airColumn(x, h, dot(p, uSun).div(r))))).mul(air));
        column.addAssign(air.mul(0.5));
    });
    const opacity = float(1).sub(dot(exp(extinction.negate().mul(column)), LUMINANCE));
    return vec4(light.mul(scatter).mul(uSunlight).mul(sunVisible), opacity);
})();

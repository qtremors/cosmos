import { Discard, Fn, If, Loop, abs, asin, atan, cos, dot, exp, float, floor, fract, fwidth, length, max, min, mix, modelViewMatrix, modelWorldMatrix, normalGeometry, positionGeometry, positionView, pow, sin, smoothstep, sqrt, uv, varying, vec3, vec4 } from 'three/tsl';
import { fineDetail } from '../core/Detail';
import { hash3, snoise, type Float, type Vec3 } from './functions';

/** Bright convection cells separated by dark lanes: distance to the nearest cell edge. */
const granules = Fn(([p, time]: [Vec3, Float]) => {
    const cell = floor(p).toVar(), f = fract(p).toVar();
    const nearest = float(8).toVar(), second = float(8).toVar();
    Loop(27, ({ i }) => {
        const offset = vec3(float(i.mod(3)), float(i.div(3).mod(3)), float(i.div(9))).sub(1).toVar();
        const seed = hash3(cell.add(offset)).toVar();
        const point = offset.add(0.5).add(sin(seed.mul(6.2831853).add(seed.yzx.mul(0.35).add(0.25).mul(time))).mul(0.42)).sub(f).toVar();
        const d = dot(point, point).toVar();
        If(d.lessThan(nearest), () => { second.assign(nearest); nearest.assign(d); }).Else(() => { second.assign(min(second, d)); });
    });
    return sqrt(second).sub(sqrt(nearest));
}).setLayout({ name: 'granules', type: 'float', inputs: [{ name: 'p', type: 'vec3' }, { name: 'time', type: 'float' }] });

export const sunSurface = ({ uTime, uRadiance, uInverseExposure }: Record<'uTime' | 'uRadiance' | 'uInverseExposure', Float>) => Fn(() => {
    const p = varying(positionGeometry.normalize()).toVar();
    const slow = uTime.mul(0.012).toVar();
    // Slow large-scale churning keeps the cells from sitting on a visible grid.
    const q = p.toVar(), footprint = length(fwidth(p)).toVar();
    If(fineDetail, () => {
        const churn = p.mul(5).toVar();
        q.addAssign(vec3(snoise(churn.add(slow)), snoise(churn.add(19).sub(slow)), snoise(churn.add(43).add(slow))).mul(0.035));
    });

    // Real granules are finer still; these fade to their average before they shrink below a pixel.
    const scale = 110;
    const blurred = smoothstep(0.25, 0.8, footprint.mul(scale)).toVar(), cells = float(0.55).toVar();
    If(fineDetail.and(blurred.lessThan(1)), () => {
        cells.assign(mix(smoothstep(-0.05, 0.6, granules(q.mul(scale), uTime)), 0.55, blurred));
    });
    const broad = snoise(q.mul(3.2).add(slow)).mul(0.45).add(snoise(q.mul(8).sub(slow)).mul(0.3)).toVar();
    // Folded noise gives the bright, fibrous network between larger cells.
    const web = float(1).sub(abs(snoise(q.mul(11).add(slow.mul(2)))).mul(1.1)).sub(abs(snoise(q.mul(27).sub(slow.mul(3)))).mul(0.7));
    broad.addAssign(web.mul(0.42));
    If(fineDetail, () => { broad.addAssign(snoise(q.mul(52).add(slow.mul(4))).mul(0.18)); });

    // Magnetic activity favours two belts either side of the equator.
    const latitude = abs(asin(p.y.clamp(-1, 1))).toVar();
    const belts = smoothstep(0.06, 0.2, latitude).mul(float(1).sub(smoothstep(0.45, 0.72, latitude))).toVar();
    const activity = snoise(q.mul(2.6).add(vec3(7, 0, slow.mul(0.5)))).mul(0.65).add(snoise(q.mul(7).add(11)).mul(0.35)).mul(belts).toVar();
    const spot = activity.add(snoise(q.mul(40)).mul(0.05)).toVar();
    const penumbra = smoothstep(0.44, 0.52, spot).toVar(), umbra = smoothstep(0.54, 0.62, spot);
    const faculae = smoothstep(0.18, 0.42, activity).mul(penumbra.oneMinus());

    const normal = varying(modelViewMatrix.mul(vec4(normalGeometry, 0)).xyz);
    const mu = dot(normal.normalize(), positionView.negate().normalize()).clamp(0, 1).toVar();
    // Blue light dims fastest towards the limb, which reddens the edge.
    const limb = vec3(1).sub(vec3(0.58, 0.82, 0.95).mul(float(1).sub(pow(mu, 0.75))));

    const heat = cells.mul(0.34).add(0.62).add(broad.mul(0.36)).add(faculae.mul(0.5).mul(cells.mul(0.9).add(0.5)).mul(float(1.35).sub(mu))).toVar();
    heat.mulAssign(mix(1, 0.5, penumbra).mul(mix(1, 0.28, umbra)));
    // Seen through a dark filter up close; white and blinding from afar.
    const filtered = vec3(1.75, 0.40, 0.035).mul(pow(max(heat, 0), 2)).add(vec3(0.6, 0.62, 0.22).mul(pow(max(heat.sub(0.85), 0), 2)).mul(3));
    const color = mix(filtered, vec3(1, 0.93, 0.82), uRadiance.log().div(3.4).clamp(0, 1)).mul(limb).mul(uRadiance);
    return vec4(color.mul(uInverseExposure), 1);
})();

/** Drawn on a camera-facing plane through the Sun's centre, measured in solar radii. */
export const corona = ({ uTime, uLimb, uFar, uExtent, uInverseExposure }: Record<'uTime' | 'uLimb' | 'uFar' | 'uExtent' | 'uInverseExposure', Float>) => Fn(() => {
    const plane = varying(uv().mul(2).sub(1).mul(uExtent)).toVar();
    const offset = varying(modelWorldMatrix.mul(vec4(positionGeometry, 0)).xyz);
    const range = length(plane).toVar();
    // Height above the visible edge, which perspective pushes outwards up close.
    const height = range.div(uLimb).sub(1).toVar();
    If(height.lessThan(-0.03).or(range.greaterThan(uExtent)), () => { Discard(); });
    const h = max(height, 0).toVar();
    // Structure follows directions in space, so it turns correctly as the camera orbits.
    const d = offset.normalize().toVar(), slow = uTime.mul(0.02).toVar();

    const color = vec3(0).toVar();
    // Too small to resolve once the Sun is far away.
    If(uExtent.lessThan(24), () => {
        const streamers = snoise(d.mul(2.3).add(slow)).mul(0.45).add(0.55).add(snoise(d.mul(6).sub(h.mul(0.4).sub(slow))).mul(0.25));
        const rays = snoise(d.mul(13).add(vec3(0, slow, h.mul(0.7)))).mul(0.13).add(0.92);
        const glow = exp(h.mul(-9)).mul(0.42).add(exp(h.mul(-2.4)).mul(0.11)).add(exp(h.mul(-0.8)).mul(0.02)).mul(max(streamers, 0.1)).mul(rays);
        color.assign(mix(vec3(1, 0.42, 0.14), vec3(1, 0.74, 0.54), smoothstep(0, 0.8, h)).mul(glow));

        If(h.lessThan(0.12), () => {
            // Prominences: arching ribbons of cool gas low over active regions.
            const region = smoothstep(0.30, 0.62, snoise(d.mul(3.1).add(vec3(3, slow.mul(0.5), 0))));
            const loop = d.mul(15).add(vec3(0, h.mul(26).sub(uTime.mul(0.05)), h.mul(14))).toVar();
            const ribbon = pow(max(float(1).sub(abs(snoise(loop).add(snoise(loop.mul(2.3)).mul(0.45))).mul(1.7)), 0), 2);
            const reach = snoise(d.mul(9).add(5)).mul(0.5).add(0.5).mul(0.07).add(0.05).toVar();
            color.addAssign(vec3(1.9, 0.42, 0.10).mul(ribbon).mul(region).mul(float(1).sub(smoothstep(reach.mul(0.35), reach, h))));
        });
        // A thin bright chromosphere softens the join with the surface.
        color.addAssign(vec3(1.5, 0.42, 0.12).mul(0.8).mul(exp(h.mul(-70))));
        color.mulAssign(float(1).sub(smoothstep(14, 24, uExtent)));
    });

    // From afar the Sun is a point of glare instead of a detailed disc.
    const edge = float(1).sub(range.div(uExtent)).clamp(0, 1).toVar();
    const angle = atan(plane.y, plane.x).add(0.3);
    // Six faint diffraction spikes, as from a camera's aperture.
    const spikes = pow(abs(cos(angle.mul(3))), 90).mul(pow(edge, 5));
    const glare = vec3(1, 0.90, 0.74).mul(pow(edge, 26).mul(2.6).add(pow(edge, 6).mul(0.34)).add(edge.mul(edge).mul(0.05)).add(spikes.mul(0.35)));
    color.assign(mix(color, color.mul(0.4).add(glare), uFar).mul(smoothstep(0, 0.25, edge)));
    return vec4(color.mul(uInverseExposure), 1);
})();

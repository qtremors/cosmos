import * as THREE from 'three';
import { Fn, If, abs, acos, asin, atan, cross, dot, float, length, max, min, modelWorldMatrix, positionGeometry, select, sqrt, uniform, varying, vec4 } from 'three/tsl';
import type { UniformNode } from 'three/webgpu';
import { Eclipses } from '../materials/Eclipses';
import type { Float } from '../shaders/functions';
import { kmToUnits } from './PhysicalScale';

/** Fraction of a luminous disc visible behind one circular occluder. */
export function visibleDiscFraction(sun: number, occluder: number, separation: number): number {
    if (separation >= sun + occluder) return 1;
    if (separation <= Math.abs(sun - occluder)) return occluder >= sun ? 0 : 1 - (occluder / sun) ** 2;
    const d = separation, a = sun, b = occluder;
    const overlap = a * a * Math.acos((d * d + a * a - b * b) / (2 * d * a))
        + b * b * Math.acos((d * d + b * b - a * a) / (2 * d * b))
        - 0.5 * Math.sqrt(Math.max(0, (-d + a + b) * (d + a - b) * (d - a + b) * (d + a + b)));
    return Math.max(0, 1 - overlap / (Math.PI * a * a));
}

const discVisibility = Fn(([a, b, d]: [Float, Float, Float]) => {
    const visible = float(1).toVar();
    If(d.lessThanEqual(abs(a.sub(b))), () => {
        visible.assign(select(b.greaterThanEqual(a), 0, b.mul(b).div(a.mul(a)).oneMinus()));
    }).ElseIf(d.lessThan(a.add(b)), () => {
        const aa = a.mul(a).toVar(), bb = b.mul(b).toVar(), dd = d.mul(d).toVar();
        const kite = d.negate().add(a).add(b).mul(d.add(a).sub(b)).mul(d.sub(a).add(b)).mul(d.add(a).add(b));
        const overlap = aa.mul(acos(dd.add(aa).sub(bb).div(d.mul(a).mul(2)).clamp(-1, 1)))
            .add(bb.mul(acos(dd.add(bb).sub(aa).div(d.mul(b).mul(2)).clamp(-1, 1))))
            .sub(sqrt(max(kite, 0)).mul(0.5));
        visible.assign(overlap.div(aa.mul(Math.PI)).oneMinus().clamp(0, 1));
    });
    return visible;
}).setLayout({ name: 'discVisibility', type: 'float', inputs: [{ name: 'a', type: 'float' }, { name: 'b', type: 'float' }, { name: 'd', type: 'float' }] });

/** Fraction of the Sun seen from each point of a mesh. Positions are relative to the mesh's centre. */
const sunVisible = (toSun: UniformNode<'vec3'>, occluders: UniformNode<'vec4'>[]): Float => Fn(() => {
    const here = varying(modelWorldMatrix.mul(vec4(positionGeometry, 0)).xyz).toVar();
    const sun = toSun.sub(here).toVar(), sunDistance = length(sun).toVar(), direction = sun.div(sunDistance).toVar();
    const sunAngle = asin(float(kmToUnits(695700)).div(sunDistance).clamp(0, 1)).toVar(), visible = float(1).toVar();
    for (const occluder of occluders) {
        const toward = occluder.xyz.sub(here).toVar(), distance = length(toward).toVar();
        If(distance.lessThan(sunDistance).and(dot(toward, direction).greaterThan(0)), () => {
            const axis = toward.div(distance).toVar();
            const separation = atan(length(cross(axis, direction)), dot(axis, direction));
            visible.assign(min(visible, discVisibility(sunAngle, asin(occluder.w.div(distance).clamp(0, 1)), separation)));
        });
    }
    return visible;
})();

export interface Occluder { mesh: THREE.Object3D; radius: number }
/** Analytic penumbra/umbra keeps eclipse resolution independent of vast world distances. */
export function installSolarOcclusion(mesh: THREE.Mesh, occluders: Occluder[]): void {
    const { material } = mesh;
    // Other materials either ignore sunlight or handle their own shadows.
    if (!occluders.length || !('eclipses' in material) || !(material.eclipses instanceof Eclipses)) return;
    const toSun = uniform(new THREE.Vector3()), spheres = occluders.map(({ radius }) => uniform(new THREE.Vector4(0, 0, 0, radius)));
    material.eclipses.visible = sunVisible(toSun, spheres);
    const origin = new THREE.Vector3(), centre = new THREE.Vector3();
    const prepare = mesh.onBeforeRender.bind(mesh);
    mesh.onBeforeRender = (...frame) => {
        prepare(...frame);
        mesh.getWorldPosition(origin); toSun.value.copy(origin).negate();
        occluders.forEach((occluder, index) => {
            occluder.mesh.getWorldPosition(centre).sub(origin);
            spheres[index].value.set(centre.x, centre.y, centre.z, occluder.radius);
        });
    };
}

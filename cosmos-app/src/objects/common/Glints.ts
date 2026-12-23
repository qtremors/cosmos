import * as THREE from 'three';
import { displayUniforms } from '../../core/DisplayReferred';
import { UNITS_PER_AU } from '../../core/PhysicalScale';
import { CustomMaterial } from '../../materials/CustomMaterial';
import { glints } from '../../shaders/points';
import { squareGeometry } from './ScreenPoints';

/** Share of sunlight each world sends back when fully lit (geometric albedo, NASA planetary fact sheets). */
const ALBEDO: Record<string, number> = {
    Mercury: 0.142, Venus: 0.689, Earth: 0.434, Mars: 0.17, Jupiter: 0.538, Saturn: 0.499, Uranus: 0.488, Neptune: 0.442, Pluto: 0.52,
    Moon: 0.12, Phobos: 0.071, Deimos: 0.068, Io: 0.63, Europa: 0.67, Ganymede: 0.43, Callisto: 0.17, Titan: 0.22, Enceladus: 1.38, Mimas: 0.96,
    Tethys: 1.23, Dione: 1, Rhea: 0.95, Iapetus: 0.3, Miranda: 0.32, Ariel: 0.53, Umbriel: 0.26, Titania: 0.35, Oberon: 0.31, Triton: 0.76,
    Charon: 0.41, Ceres: 0.09, Eris: 0.96, Haumea: 0.66, Makemake: 0.82, Halley: 0.04, Encke: 0.05, 'Churyumov-Gerasimenko': 0.06, 'Hale-Bopp': 0.04, NEOWISE: 0.04,
};
const SUN_MAGNITUDE = -26.74;

/** Brightness of a sunlit sphere on the astronomers' scale. Lengths are in scene units; the Sun is at the origin. */
export function apparentMagnitude(albedo: number, radius: number, position: THREE.Vector3, eye: THREE.Vector3): number {
    const toEyeX = eye.x - position.x, toEyeY = eye.y - position.y, toEyeZ = eye.z - position.z;
    const distance = Math.hypot(toEyeX, toEyeY, toEyeZ), fromSun = position.length();
    const cosine = -(toEyeX * position.x + toEyeY * position.y + toEyeZ * position.z) / Math.max(distance * fromSun, 1e-12);
    const phase = Math.acos(THREE.MathUtils.clamp(cosine, -1, 1));
    // Lambert's law for a sphere: 1 when full, 0 when new.
    const lit = Math.max((Math.sin(phase) + (Math.PI - phase) * Math.cos(phase)) / Math.PI, 1e-6);
    const reflected = albedo * lit * (radius * UNITS_PER_AU / (distance * fromSun)) ** 2;
    return SUN_MAGNITUDE - 2.5 * Math.log10(Math.max(reflected, 1e-30));
}

/** Radius in pixels at which a world's own shape takes over from its glint, and by which it has done so. */
const SHAPE_BEGINS = 0.8, SHAPE_ALONE = 2.2;
const FAINTEST = 7;

/** Worlds too far away to have a shape, shining at the brightness they would really have. One draw for all of them. */
export class Glints extends THREE.Mesh<THREE.InstancedBufferGeometry, CustomMaterial> {
    private readonly centres: THREE.InstancedBufferAttribute;
    private readonly magnitudes: THREE.InstancedBufferAttribute;
    private readonly shares: THREE.InstancedBufferAttribute;
    private readonly tints: THREE.InstancedBufferAttribute;
    private lit = 0;

    constructor(private readonly capacity: number) {
        const geometry = squareGeometry();
        const add = (name: string, size: number) => {
            const attribute = new THREE.InstancedBufferAttribute(new Float32Array(capacity * size), size);
            attribute.setUsage(THREE.DynamicDrawUsage);
            geometry.setAttribute(name, attribute);
            return attribute;
        };
        const centres = add('centre', 3), tints = add('tint', 3), magnitudes = add('magnitude', 1), shares = add('share', 1);
        geometry.instanceCount = 0;
        super(geometry, new CustomMaterial({}, glints(displayUniforms.uInverseExposure), { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
        this.centres = centres; this.tints = tints; this.magnitudes = magnitudes; this.shares = shares;
        this.name = 'glints';
        this.frustumCulled = false;
    }

    /** Start a new frame. Positions are kept relative to the camera, where single precision is enough. */
    begin(eye: THREE.Vector3): void { this.position.copy(eye); this.lit = 0; }

    mark(name: string, color: THREE.Color, radius: number, position: THREE.Vector3, pixels: number): void {
        const share = 1 - THREE.MathUtils.smoothstep(pixels, SHAPE_BEGINS, SHAPE_ALONE);
        if (share <= 0 || this.lit >= this.capacity) return;
        const magnitude = apparentMagnitude(ALBEDO[name] ?? 0.3, radius, position, this.position);
        if (magnitude > FAINTEST) return;
        const index = this.lit++;
        this.centres.setXYZ(index, position.x - this.position.x, position.y - this.position.y, position.z - this.position.z);
        this.magnitudes.setX(index, magnitude);
        this.shares.setX(index, share);
        this.tints.setXYZ(index, color.r, color.g, color.b);
    }

    finish(): void {
        this.geometry.instanceCount = this.lit;
        this.visible = this.lit > 0;
        for (const attribute of [this.centres, this.tints, this.magnitudes, this.shares]) {
            attribute.clearUpdateRanges();
            attribute.addUpdateRange(0, this.lit * attribute.itemSize);
            attribute.needsUpdate = this.lit > 0;
        }
    }
}

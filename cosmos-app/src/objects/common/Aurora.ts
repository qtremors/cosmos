import * as THREE from 'three';
import { positionGeometry, uniform } from 'three/tsl';
import { CustomMaterial } from '../../materials/CustomMaterial';
import { auroraFragment, auroraGlow, auroraVertex, type AuroraUniforms } from '../../shaders/aurora';
import { displayUniforms } from '../../core/DisplayReferred';
import { detailUniform } from '../../core/Detail';
import { pixelRadius } from '../../core/ScreenSize';
import { kmToUnits } from '../../core/PhysicalScale';

export interface AuroraOptions {
    /** Magnetic pole of the northern lights; the southern ones stand opposite. */
    latitude: number; longitude: number;
    /** Angle between that pole and the lights, in degrees. */
    oval: number;
    fromKm: number; toKm: number;
    low: number; high: number;
    strength: number;
}

export const AURORAS = {
    // Geomagnetic pole of 2025, and the green and red lines of oxygen.
    EARTH: { latitude: 80.8, longitude: -72.8, oval: 21, fromKm: 95, toKm: 330, low: 0x2cff7a, high: 0xff3350, strength: 0.9 },
    // Hydrogen glows violet-pink.
    JUPITER: { latitude: 80.4, longitude: 159, oval: 15, fromKm: 300, toKm: 2600, low: 0xb48cff, high: 0xff5a9c, strength: 0.22 },
    SATURN: { latitude: 89.9, longitude: 0, oval: 15, fromKm: 300, toKm: 2200, low: 0xc78cff, high: 0xff5a8c, strength: 0.14 },
} satisfies Record<string, AuroraOptions>;

/** Steps around the oval: for the finest folds, and for what is left of them from afar or at Low quality. */
const FINE = 900, COARSE = 270;
const CURTAINS = 3;
/** Radius of the planet in pixels from which the finest folds show. */
const FOLDS_FROM = 220;
/** How far the lights stray from the middle of their oval, in radians. */
const STRAY = 0.14;
const ADDITIVE = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor } as const;

/** Upright ribbons around a circle; the shader hangs them in place. */
function curtainGeometry(around: number): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry(), places: number[] = [], curtains: number[] = [], index: number[] = [];
    for (let curtain = 0; curtain < CURTAINS; curtain++) {
        for (let step = 0; step <= around; step++) for (const up of [0, 1]) { places.push(step / around, up); curtains.push(curtain - (CURTAINS - 1) / 2); }
        for (let step = 0; step < around; step++) {
            const at = (curtain * (around + 1) + step) * 2;
            index.push(at, at + 2, at + 1, at + 1, at + 2, at + 3);
        }
    }
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(places.length / 2 * 3), 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(places, 2));
    geometry.setAttribute('curtain', new THREE.Float32BufferAttribute(curtains, 1));
    geometry.setIndex(index);
    return geometry;
}

/**
 * Whether any part of an oval can be seen: some of it on this side of the horizon, and some of it in the night.
 * `camera` is in planet radii and `sun` is a direction, both in the planet's frame; `reach` is the oval's angle from the pole.
 */
export function auroraShows(pole: THREE.Vector3, reach: number, top: number, camera: THREE.Vector3, sun: THREE.Vector3): boolean {
    const horizon = Math.acos(Math.min(1 / camera.length(), 1)) + Math.acos(1 / top);
    // The shader fades the lights out where the Sun is higher than about one degree.
    return pole.angleTo(camera) - reach < horizon && pole.angleTo(sun) + reach > Math.PI / 2 - 0.021;
}

/** Northern and southern lights, in the frame of a planet's spinning globe. */
export class Aurora extends THREE.Group {
    private readonly time = uniform(0);
    private readonly sun = uniform(new THREE.Vector3(0, 0, 1));
    private readonly inverse = new THREE.Matrix4();
    private readonly eye = new THREE.Vector3();
    private readonly fine = curtainGeometry(FINE);
    private readonly coarse = curtainGeometry(COARSE);
    private readonly poles: { pole: THREE.Vector3; ribbons: THREE.Mesh; glow: THREE.Mesh }[] = [];
    private readonly reach: number;
    private readonly top: number;

    constructor(private readonly radius: number, { latitude, longitude, oval, fromKm, toKm, low, high, strength }: AuroraOptions) {
        super();
        const tilt = THREE.MathUtils.degToRad(latitude), around = THREE.MathUtils.degToRad(longitude), height = (km: number) => 1 + kmToUnits(km) / radius;
        const north = new THREE.Vector3(Math.cos(tilt) * Math.cos(around), Math.sin(tilt), -Math.cos(tilt) * Math.sin(around));
        this.reach = THREE.MathUtils.degToRad(oval) + STRAY; this.top = height(toKm);
        for (const pole of [north, north.clone().negate()]) {
            const east = new THREE.Vector3(0, 0, 1).cross(pole).normalize();
            const uniforms: AuroraUniforms = {
                uSun: this.sun, uPole: uniform(pole), uEast: uniform(east), uNorth: uniform(pole.clone().cross(east)), uOval: uniform(THREE.MathUtils.degToRad(oval)),
                uBottom: uniform(height(fromKm)), uTop: uniform(height(toKm)), uRadius: uniform(radius), uTime: this.time, uInverseExposure: displayUniforms.uInverseExposure, uStrength: uniform(strength),
                uLow: uniform(new THREE.Vector3(...new THREE.Color(low).toArray())), uHigh: uniform(new THREE.Vector3(...new THREE.Color(high).toArray())),
            };
            const ribbons = new THREE.Mesh<THREE.BufferGeometry, CustomMaterial<AuroraUniforms>>(this.coarse, new CustomMaterial(uniforms, { vertex: auroraVertex(uniforms), fragment: auroraFragment(uniforms) }, { ...ADDITIVE, side: THREE.DoubleSide }));
            // The shader moves its vertices, so their stored places say nothing.
            ribbons.frustumCulled = false;
            const reach = THREE.MathUtils.degToRad(oval) + 0.2;
            const cap = new THREE.SphereGeometry(radius * height(fromKm), 96, 24, 0, Math.PI * 2, 0, reach);
            cap.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), pole));
            const glow = new THREE.Mesh(cap, new CustomMaterial(uniforms, { fragment: auroraGlow(uniforms, positionGeometry) }, ADDITIVE));
            ribbons.renderOrder = glow.renderOrder = 2;
            this.add(ribbons, glow);
            this.poles.push({ pole, ribbons, glow });
        }
    }

    /** Call after the globe has turned. The Sun is at the scene's origin. */
    update(elapsed: number, camera: THREE.Camera): void {
        this.time.value = elapsed;
        this.updateWorldMatrix(true, false);
        this.inverse.copy(this.matrixWorld).invert();
        this.sun.value.set(0, 0, 0).applyMatrix4(this.inverse).normalize();
        this.eye.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(this.inverse).divideScalar(this.radius);
        const curtains = detailUniform.value && pixelRadius(camera, 1, this.eye.length()) > FOLDS_FROM ? this.fine : this.coarse;
        for (const { pole, ribbons, glow } of this.poles) {
            ribbons.geometry = curtains;
            ribbons.visible = glow.visible = auroraShows(pole, this.reach, this.top, this.eye, this.sun.value);
        }
    }
}

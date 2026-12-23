import * as THREE from 'three';
import { uniform } from 'three/tsl';
import { displayUniforms } from '../../core/DisplayReferred';
import { bodyState } from '../../core/Ephemeris';
import { UNITS_PER_AU, kmToUnits } from '../../core/PhysicalScale';
import { pixelRadius } from '../../core/ScreenSize';
import { CustomMaterial } from '../../materials/CustomMaterial';
import { DUST_TAIL, ION_TAIL, coma, cometTail, type ComaUniforms, type TailUniforms } from '../../shaders/comet';
import { DwarfPlanet } from './DwarfPlanet';

export interface CometNature {
    /** Brightness 1 AU from the Sun, relative to Halley. */
    vigour: number;
    /** Lengths of the dust and ion tails in AU, 1 AU from the Sun. */
    dust: number; ions: number;
    /** From 0, sunlit dust, to 1, glowing gas. */
    gas: number;
}
/** Rounded from published observations; a comet never looks the same twice. */
export const COMETS: Readonly<Record<string, CometNature>> = {
    Halley: { vigour: 1, dust: 0.16, ions: 0.34, gas: 0.5 },
    Encke: { vigour: 0.35, dust: 0.03, ions: 0.12, gas: 1 },
    'Churyumov-Gerasimenko': { vigour: 0.3, dust: 0.07, ions: 0.06, gas: 0.25 },
    'Hale-Bopp': { vigour: 3.2, dust: 0.38, ions: 0.75, gas: 0.3 },
    NEOWISE: { vigour: 0.8, dust: 0.16, ions: 0.24, gas: 0.35 },
};

/** Radius of the visible head, 1 AU from the Sun. */
const COMA = kmToUnits(120_000);
/** The head stays visible as a hazy star, this many pixels in radius. */
const SMALLEST_HEAD = 26;
/** Too faint to draw. */
const ASLEEP = 0.012;

/** How strongly a comet boils: ice hardly evaporates beyond the asteroid belt, and heat has its limits near the Sun. 1 AU away it equals `vigour`. */
export function cometActivity(distanceAu: number, vigour: number): number {
    return vigour / (0.12 + distanceAu ** 4) * 1.12;
}

const ADDITIVE = { transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor } as const;

/** An ellipsoid around a tail one unit long. */
class Tail extends THREE.Mesh<THREE.SphereGeometry, CustomMaterial<TailUniforms>> {
    private readonly inverse = new THREE.Matrix4();

    constructor(form: typeof DUST_TAIL, centre: THREE.Vector3, extent: THREE.Vector3) {
        const uniforms: TailUniforms = {
            uCamera: uniform(new THREE.Vector3()), uExtent: uniform(extent), uCentre: uniform(centre),
            uStrength: uniform(0), uTime: uniform(0), uInverseExposure: displayUniforms.uInverseExposure,
        };
        // Drawn slightly larger, because a coarse sphere cuts inside the smooth one that the shader works with.
        const geometry = new THREE.SphereGeometry(1.02, 32, 16);
        geometry.scale(extent.x, extent.y, extent.z).translate(centre.x, centre.y, centre.z);
        super(geometry, new CustomMaterial(uniforms, { fragment: cometTail(uniforms, form) }, ADDITIVE));
        this.renderOrder = 2;
        this.onBeforeRender = (_renderer, _scene, camera) => {
            uniforms.uCamera.value.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(this.inverse.copy(this.matrixWorld).invert());
        };
    }
}

/** A small icy nucleus that grows a head and two tails near the Sun. */
export class Comet extends DwarfPlanet {
    readonly nature: CometNature;
    private readonly head: THREE.Mesh<THREE.SphereGeometry, CustomMaterial<ComaUniforms>>;
    private readonly dust = new Tail(DUST_TAIL, new THREE.Vector3(0.5, 0.17, 0), new THREE.Vector3(0.56, 0.42, 0.12));
    private readonly ions = new Tail(ION_TAIL, new THREE.Vector3(0.5, 0, 0), new THREE.Vector3(0.56, 0.12, 0.12));
    private readonly frame = new THREE.Matrix4();
    private readonly tip = new THREE.Quaternion();
    private readonly away = new THREE.Vector3();
    private readonly behind = new THREE.Vector3();
    private readonly across = new THREE.Vector3();
    /** How strongly it boils now. */
    activity = 0;

    constructor(name: string, color: number) {
        super(name, color);
        this.nature = COMETS[name];
        const uniforms: ComaUniforms = {
            uCamera: uniform(new THREE.Vector3()), uSun: uniform(new THREE.Vector3(1, 0, 0)),
            uStrength: uniform(0), uGas: uniform(this.nature.gas), uTime: uniform(0), uInverseExposure: displayUniforms.uInverseExposure,
        };
        this.head = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), new CustomMaterial(uniforms, { fragment: coma(uniforms) }, ADDITIVE));
        this.head.renderOrder = 2;
        this.add(this.dust, this.ions, this.head);
        for (const part of [this.dust, this.ions, this.head]) part.visible = false;
    }

    /** Distance to look at the whole comet from: far enough for its tails, or beside a sleeping nucleus. */
    get extent(): number { return this.dust.visible ? Math.max(this.dust.scale.x, this.ions.scale.x) * 0.36 : this.radius; }

    update(time: number, camera: THREE.Camera, elapsed = 0): void {
        super.update(time, camera, elapsed);
        const distance = this.position.length() / UNITS_PER_AU, activity = this.activity = cometActivity(distance, this.nature.vigour);
        const awake = activity > ASLEEP;
        this.dust.visible = this.ions.visible = this.head.visible = awake;
        if (!awake) return;

        // Away from the Sun, back along the orbit, and out of its plane.
        const velocity = this.behind.copy(bodyState(this.name, time).velocity);
        this.away.copy(this.position).normalize();
        velocity.addScaledVector(this.away, -velocity.dot(this.away));
        const sideways = velocity.length();
        velocity.normalize().negate();
        this.across.crossVectors(this.away, this.behind);
        this.dust.quaternion.setFromRotationMatrix(this.frame.makeBasis(this.away, this.behind, this.across));
        // The solar wind blows at about 400 km/s, so the comet's own motion tips the ion tail by a few degrees.
        this.ions.quaternion.copy(this.dust.quaternion).multiply(this.tip.setFromAxisAngle(this.across.set(0, 0, 1), Math.atan2(sideways, 400)));

        const vigour = Math.min(activity / this.nature.vigour, 4), growth = vigour ** 0.4;
        this.dust.scale.setScalar(this.nature.dust * UNITS_PER_AU * growth);
        this.ions.scale.setScalar(this.nature.ions * UNITS_PER_AU * growth);
        const brightness = Math.min(activity, 5) ** 0.5;
        this.dust.material.uniforms.uStrength.value = 0.42 * brightness * (1.3 - this.nature.gas);
        this.ions.material.uniforms.uStrength.value = 0.24 * brightness * (0.5 + this.nature.gas);

        const eye = camera.position.distanceTo(this.position), natural = COMA * Math.max(growth, 0.3), pixels = pixelRadius(camera, natural, eye);
        const size = natural * Math.max(1, SMALLEST_HEAD / pixels), { uniforms } = this.head.material;
        this.head.scale.setScalar(size);
        uniforms.uCamera.value.copy(camera.position).sub(this.position).divideScalar(size);
        uniforms.uSun.value.copy(this.away).negate();
        uniforms.uStrength.value = 0.02 * brightness;
        for (const { material } of [this.dust, this.ions, this.head]) material.uniforms.uTime.value = elapsed;
    }
}

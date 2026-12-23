import * as THREE from 'three';
import { uniform } from 'three/tsl';
import { kmToUnits } from '../../core/PhysicalScale';
import { localLightUniforms, updateLocalLight } from '../../core/LocalLight';
import { SphereDetail } from '../../core/SphereDetail';
import { CustomMaterial } from '../../materials/CustomMaterial';
import { Eclipses } from '../../materials/Eclipses';
import { atmosphere } from '../../shaders/atmosphere';

type RGB = [number, number, number];
export interface Air {
    /** Height over which the air thins by a factor of e. */
    scaleHeightKm: number;
    /** Highest altitude drawn. */
    topKm: number;
    /** Vertical optical depths for red, green and blue light. */
    gas?: RGB;
    haze?: RGB;
    hazeAbsorption?: RGB;
    /** 0 scatters evenly; towards 1 scatters forwards, brightening the backlit limb. */
    hazeForward?: number;
}

export const AIR = {
    // Rayleigh scattering at 680, 550 and 440 nm.
    EARTH: { scaleHeightKm: 8, topKm: 72, gas: [0.046, 0.108, 0.265], haze: [0.012, 0.012, 0.012], hazeForward: 0.76 },
    MARS: { scaleHeightKm: 11, topKm: 80, haze: [0.20, 0.145, 0.10], hazeAbsorption: [0.01, 0.04, 0.09], hazeForward: 0.6 },
    // Haze above the cloud tops, which form the visible surface.
    VENUS: { scaleHeightKm: 6, topKm: 50, haze: [0.42, 0.38, 0.28], hazeAbsorption: [0, 0.01, 0.06], hazeForward: 0.6 },
    TITAN: { scaleHeightKm: 60, topKm: 480, gas: [0.01, 0.03, 0.09], haze: [2.4, 1.25, 0.4], hazeAbsorption: [0.1, 0.7, 1.6], hazeForward: 0.45 },
    PLUTO: { scaleHeightKm: 45, topKm: 220, gas: [0.004, 0.008, 0.018], haze: [0.005, 0.007, 0.010], hazeForward: 0.8 },
} satisfies Record<string, Air>;

/** Air that scatters sunlight, drawn as a shell around a body and sharing its flattened frame. */
export class Atmosphere extends THREE.Mesh<THREE.SphereGeometry, CustomMaterial> {
    readonly detail: SphereDetail;

    constructor(radius: number, air: Air) {
        const top = 1 + kmToUnits(air.topKm) / radius;
        const light = localLightUniforms(), eclipses = new Eclipses();
        const amount = (value: RGB = [0, 0, 0]) => uniform(new THREE.Vector3(...value));
        const uniforms = {
            ...light, uRadius: uniform(radius), uTop: uniform(top), uScaleHeight: uniform(kmToUnits(air.scaleHeightKm) / radius),
            uGas: amount(air.gas), uHaze: amount(air.haze), uHazeAbsorption: amount(air.hazeAbsorption), uHazeForward: uniform(air.hazeForward ?? 0),
        };
        super(SphereDetail.geometry(radius * top), new CustomMaterial(uniforms, { fragment: atmosphere(uniforms, eclipses.node) }, {
            transparent: true, depthWrite: false,
            // Add the scattered light and dim what lies behind it.
            blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
        }));
        this.material.eclipses = eclipses;
        // A shell one pixel wide would only blur the world's edge.
        this.detail = new SphereDetail(this, radius * top, 1.5);
        // After distant markers and orbit lines, so that haze covers them.
        this.renderOrder = 1;
        this.onBeforeRender = (_renderer, _scene, camera) => {
            updateLocalLight(light, this, camera, radius);
            // Inside the shell only its far side faces the camera.
            const inside = light.uCamera.value.length() < top * 1.001;
            this.material.side = inside ? THREE.BackSide : THREE.FrontSide;
            this.material.depthTest = !inside;
        };
    }
}

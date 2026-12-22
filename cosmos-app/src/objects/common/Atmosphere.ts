import * as THREE from 'three';
import { detailUniform } from '../../core/Detail';
import { kmToUnits } from '../../core/PhysicalScale';
import { localLightUniforms, updateLocalLight } from '../../core/LocalLight';
import scattering from '../../shaders/atmosphere/scattering.glsl?raw';
import vertexShader from '../../shaders/atmosphere/atmosphere.vert.glsl?raw';
import fragmentShader from '../../shaders/atmosphere/atmosphere.frag.glsl?raw';

export { scattering };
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
export class Atmosphere extends THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial> {
    constructor(radius: number, air: Air) {
        const top = 1 + kmToUnits(air.topKm) / radius;
        const light = localLightUniforms();
        super(new THREE.SphereGeometry(radius * top, 128, 64), new THREE.ShaderMaterial({
            uniforms: {
                ...light, uDetail: detailUniform, uRadius: { value: radius }, uTop: { value: top }, uScaleHeight: { value: kmToUnits(air.scaleHeightKm) / radius },
                uGas: { value: new THREE.Vector3(...(air.gas ?? [0, 0, 0])) },
                uHaze: { value: new THREE.Vector3(...(air.haze ?? [0, 0, 0])) },
                uHazeAbsorption: { value: new THREE.Vector3(...(air.hazeAbsorption ?? [0, 0, 0])) },
                uHazeForward: { value: air.hazeForward ?? 0 },
            },
            vertexShader,
            fragmentShader: fragmentShader.replace('// SCATTERING_PLACEHOLDER', scattering),
            transparent: true, depthWrite: false,
            // Add the scattered light and dim what lies behind it.
            blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
        }));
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

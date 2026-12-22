import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { displayUniforms } from '../core/DisplayReferred';
import { GALACTIC_CENTRE } from './Sky';
import { kmToUnits } from '../core/PhysicalScale';

import vertexShader from '../shaders/blackhole/blackhole.vert.glsl?raw';
import fragmentShader from '../shaders/blackhole/blackhole.frag.glsl?raw';

const CONFIG = {
    DISTANCE: 8000,
    HEIGHT: 2000,
    /** Sagittarius A*, 4.3 million solar masses at 2.95325 km of horizon radius each. */
    HORIZON_RADIUS: kmToUnits(4.297e6 * 2.95325),
    /** Region of bent light, in horizon radii. */
    BUBBLE: 40,
    /** Camera distance on arrival, in horizon radii. */
    ARRIVAL: 27,
    /** Leaning the disk keeps the arrival view from being level. */
    TILT: new THREE.Euler(0.05, 0, 0.2),
    SKY_RANGE: 20_000,
};
const NOISE_SIZE = 64;

/** Tiling three-octave value noise. A texture is far cheaper than hashing at every ray step. */
function createGasNoise(): THREE.Data3DTexture {
    let state = 0x9e3779b9;
    const random = () => {
        state = Math.imul(state ^ (state >>> 15), state | 1);
        state ^= state + Math.imul(state ^ (state >>> 7), state | 61);
        return ((state ^ (state >>> 14)) >>> 0) / 4294967296;
    };
    const sum = new Float32Array(NOISE_SIZE ** 3);
    for (const [cells, weight] of [[8, 0.55], [16, 0.3], [32, 0.15]]) {
        const lattice = Float32Array.from({ length: cells ** 3 }, random);
        const axis = Array.from({ length: NOISE_SIZE }, (_, i) => {
            const x = i * cells / NOISE_SIZE, low = Math.floor(x), f = x - low;
            return { low, high: (low + 1) % cells, f: f * f * (3 - 2 * f) };
        });
        let index = 0;
        for (const z of axis) for (const y of axis) {
            const row = (a: number, b: number) => (a * cells + b) * cells;
            const r00 = row(z.low, y.low), r01 = row(z.low, y.high), r10 = row(z.high, y.low), r11 = row(z.high, y.high);
            for (const x of axis) {
                const at = (offset: number) => lattice[offset + x.low] * (1 - x.f) + lattice[offset + x.high] * x.f;
                const near = at(r00) * (1 - y.f) + at(r01) * y.f;
                const far = at(r10) * (1 - y.f) + at(r11) * y.f;
                sum[index++] += weight * (near * (1 - z.f) + far * z.f);
            }
        }
    }
    const texture = new THREE.Data3DTexture(Uint8Array.from(sum, value => Math.round(value * 255)), NOISE_SIZE, NOISE_SIZE, NOISE_SIZE);
    texture.format = THREE.RedFormat;
    texture.minFilter = texture.magFilter = THREE.LinearFilter;
    texture.wrapS = texture.wrapT = texture.wrapR = THREE.RepeatWrapping;
    texture.unpackAlignment = 1;
    texture.needsUpdate = true;
    return texture;
}

/**
 * A volume in the scene rather than a picture of one: every pixel integrates the path of light
 * from the actual camera, so the disk, shadow and lensing hold up from any side and up close.
 */
export class BlackHole extends THREE.Group {
    /** Event horizon; navigation measures clearance from here. */
    public readonly radius: number = CONFIG.HORIZON_RADIUS;
    /** Orbiting stops at 1.5 times this, while the shadow still fits on screen. Free flight can go closer. */
    public readonly lockRadius: number = CONFIG.HORIZON_RADIUS * 4.3;
    /** Framing size for navigation, which arrives at a fixed multiple of it. */
    public readonly viewRadius: number = CONFIG.HORIZON_RADIUS * CONFIG.ARRIVAL / 3;

    private bubble: THREE.Mesh<THREE.IcosahedronGeometry, THREE.ShaderMaterial>;
    private label: CSS2DObject;
    private skyCamera: THREE.CubeCamera | null = null;
    private skySize = 1024;
    private skyStale = true;
    private toLocal = new THREE.Matrix4();

    constructor() {
        super();

        const angle = Math.PI * 0.75;
        this.position.set(
            Math.cos(angle) * CONFIG.DISTANCE,
            CONFIG.HEIGHT,
            Math.sin(angle) * CONFIG.DISTANCE
        );

        const material = new THREE.ShaderMaterial({
            vertexShader,
            fragmentShader,
            uniforms: {
                uSky: { value: null },
                uNoise: { value: createGasNoise() },
                uToWorld: { value: new THREE.Matrix3() },
                uCamera: { value: new THREE.Vector3(0, 0, CONFIG.ARRIVAL) },
                uTime: { value: 0 },
                uBubble: { value: CONFIG.BUBBLE },
                uSteps: { value: 96 },
                uInverseExposure: displayUniforms.uInverseExposure,
            },
            // Inner faces keep the volume on screen when the camera is inside it.
            side: THREE.BackSide,
            // Opaque, but drawn after the stars that it replaces with their lensed images.
            transparent: true,
            blending: THREE.NoBlending,
        });
        this.bubble = new THREE.Mesh(new THREE.IcosahedronGeometry(CONFIG.BUBBLE, 5), material);
        this.bubble.scale.setScalar(CONFIG.HORIZON_RADIUS);
        this.bubble.rotation.copy(CONFIG.TILT);
        this.bubble.renderOrder = 9991;
        // Read at drawing time: a position from before the camera moved tears the edge of the lens.
        this.bubble.onBeforeRender = (_renderer, _scene, camera) => {
            const { uToWorld, uCamera } = material.uniforms;
            uToWorld.value.setFromMatrix4(this.bubble.matrixWorld).multiplyScalar(1 / CONFIG.HORIZON_RADIUS);
            uCamera.value.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(this.toLocal.copy(this.bubble.matrixWorld).invert());
            material.uniformsNeedUpdate = true;
        };
        this.add(this.bubble);

        const div = document.createElement('div');
        div.className = 'label';
        div.textContent = 'Black Hole';
        div.style.color = '#ff8844';
        this.label = new CSS2DObject(div);
        this.label.position.set(0, CONFIG.HORIZON_RADIUS * 12, 0);
        this.add(this.label);
    }

    /** Low-angle arrival, facing the Milky Way's core so its light is bent around the shadow. */
    getViewDirection(): THREE.Vector3 {
        return GALACTIC_CENTRE.clone().negate().setY(0).normalize().multiplyScalar(Math.cos(0.19)).setY(Math.sin(0.19));
    }

    setRaySteps(steps: number): void {
        this.bubble.material.uniforms.uSteps.value = Math.max(1, Math.min(150, Math.round(steps)));
        this.skySize = steps < 96 ? 512 : 1024;
    }

    /** Call when anything in the background changes, so bent rays see the new sky. */
    refreshSky(): void { this.skyStale = true; }

    /** Photograph the surrounding sky once so that bent rays can look it up in any direction. */
    captureSky(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): void {
        if (!this.skyStale || !this.visible || camera.position.distanceTo(this.position) > CONFIG.SKY_RANGE) return;
        this.skyStale = false;
        if (this.skyCamera?.renderTarget.width !== this.skySize) {
            this.skyCamera?.renderTarget.dispose();
            this.skyCamera = new THREE.CubeCamera(1, 300_000, new THREE.WebGLCubeRenderTarget(this.skySize, { type: THREE.HalfFloatType }));
            this.skyCamera.layers.enableAll();
            this.bubble.material.uniforms.uSky.value = this.skyCamera.renderTarget.texture;
        }
        this.visible = false;
        this.getWorldPosition(this.skyCamera.position);
        // Exposure is applied when the picture is used, and may be changing now.
        const exposure = displayUniforms.uInverseExposure.value;
        displayUniforms.uInverseExposure.value = 1;
        this.skyCamera.update(renderer, scene);
        displayUniforms.uInverseExposure.value = exposure;
        this.visible = true;
    }

    update(_time: number, camera: THREE.Camera, independentTime: number): void {
        const uniforms = this.bubble.material.uniforms;
        uniforms.uTime.value = independentTime;

        const distance = camera.position.distanceTo(this.position);
        this.label.element.style.opacity = String(Math.min(1, 800 / Math.max(distance, 1e-6)));
    }

    dispose(): void {
        this.skyCamera?.renderTarget.dispose();
        this.skyCamera = null;
    }
}

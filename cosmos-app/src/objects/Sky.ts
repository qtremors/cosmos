import * as THREE from 'three';
import { displayUniforms } from '../core/DisplayReferred';
import type { SceneAssets } from '../core/SceneAssets';
import { noiseFunctions } from '../materials/Noise';

import starVertexShader from '../shaders/sky/stars.vert.glsl?raw';
import starFragmentShader from '../shaders/sky/stars.frag.glsl?raw';
import directionVertexShader from '../shaders/sky/direction.vert.glsl?raw';
import milkyWayShader from '../shaders/sky/milkyway.frag.glsl?raw';
import backdropShader from '../shaders/sky/backdrop.frag.glsl?raw';

const STAR_BYTES = 8;
/** Galactic latitude, in degrees, beyond which the Milky Way's light has faded out. */
const BAND_LATITUDE = 29;
// J2000 galactic centre and north pole in the renderer's ecliptic axes.
export const GALACTIC_CENTRE = fromEquatorial(266.40500, -28.93617);
const GALACTIC_POLE = fromEquatorial(192.85948, 27.12825);

/** J2000 right ascension and declination, in degrees, to the renderer's ecliptic axes. */
export function fromEquatorial(rightAscension: number, declination: number): THREE.Vector3 {
    const a = THREE.MathUtils.degToRad(rightAscension), d = THREE.MathUtils.degToRad(declination);
    const obliquity = THREE.MathUtils.degToRad(23.4392911);
    const x = Math.cos(d) * Math.cos(a), y = Math.cos(d) * Math.sin(a), z = Math.sin(d);
    return new THREE.Vector3(x, z * Math.cos(obliquity) - y * Math.sin(obliquity), -(y * Math.cos(obliquity) + z * Math.sin(obliquity)));
}

/** Linear colour of a star from its B-V index, normalised to its brightest channel. */
export function starColor(index: number, target = new THREE.Color()): THREE.Color {
    // Ballesteros' formula, then a fit to blackbody chromaticity.
    const kelvin = 4600 * (1 / (0.92 * index + 1.7) + 1 / (0.92 * index + 0.62));
    const t = THREE.MathUtils.clamp(kelvin, 1500, 30000) / 100;
    const r = t <= 66 ? 1 : 1.2929 * (t - 60) ** -0.1332;
    const g = t <= 66 ? 0.39008 * Math.log(t) - 0.63184 : 1.1299 * (t - 60) ** -0.0755;
    const b = t >= 66 ? 1 : t <= 19 ? 0 : 0.54321 * Math.log(t - 10) - 1.19625;
    return target.setRGB(Math.min(1, r), Math.min(1, g), Math.min(1, b), THREE.SRGBColorSpace);
}

/** Unpack the catalogue written by scripts/build_sky.py. */
export function readStars(buffer: ArrayBuffer): THREE.BufferGeometry {
    const count = Math.floor(buffer.byteLength / STAR_BYTES);
    const view = new DataView(buffer);
    const position = new Float32Array(count * 3), color = new Float32Array(count * 3), magnitude = new Float32Array(count);
    const tint = new THREE.Color();
    for (let index = 0; index < count; index++) {
        const offset = index * STAR_BYTES;
        for (let axis = 0; axis < 3; axis++) position[index * 3 + axis] = view.getInt16(offset + axis * 2, true) / 32767;
        magnitude[index] = view.getUint8(offset + 6) / 25 - 2;
        starColor(view.getUint8(offset + 7) / 100 - 0.5, tint).toArray(color, index * 3);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
    geometry.setAttribute('magnitude', new THREE.BufferAttribute(magnitude, 1));
    return geometry;
}

/** The strip of sky holding the Milky Way: covering only that saves filling every pixel. */
function createBand(): THREE.BufferGeometry {
    const latitude = THREE.MathUtils.degToRad(BAND_LATITUDE);
    const band = new THREE.SphereGeometry(1, 48, 6, 0, Math.PI * 2, Math.PI / 2 - latitude, latitude * 2);
    return band.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), GALACTIC_POLE));
}

interface Bake { scene: THREE.Scene; box: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; camera: THREE.CubeCamera; face: number }

/** The real sky seen from the Solar System: catalogued stars over the measured glow of the Milky Way. */
export class Sky extends THREE.Group {
    readonly stars: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
    private backdrop: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
    private brightness: THREE.Texture;
    private milkyWay: THREE.WebGLRenderTarget | null = null;
    private bakedImage: unknown = null;
    private bakedSize = 0;
    private faceSize = 1024;
    private bake: Bake | null = null;
    private changed = false;
    private starCount = Infinity;

    constructor(assets: SceneAssets) {
        super();
        this.brightness = assets.loadTexture('/sky/milky-way.png', THREE.NoColorSpace);
        this.brightness.wrapS = THREE.RepeatWrapping;

        this.backdrop = new THREE.Mesh(createBand(), new THREE.ShaderMaterial({
            vertexShader: directionVertexShader, fragmentShader: backdropShader,
            uniforms: { uMilkyWay: { value: null }, uInverseExposure: displayUniforms.uInverseExposure },
            side: THREE.BackSide, depthTest: false, depthWrite: false,
        }));
        this.backdrop.renderOrder = -1000;
        this.backdrop.frustumCulled = false;
        this.backdrop.visible = false;

        const empty = new THREE.BufferGeometry();
        empty.setAttribute('position', new THREE.BufferAttribute(new Float32Array(0), 3));
        this.stars = new THREE.Points(empty, new THREE.ShaderMaterial({
            vertexShader: starVertexShader, fragmentShader: starFragmentShader,
            uniforms: { uPixelRatio: { value: 1 }, uInverseExposure: displayUniforms.uInverseExposure },
            transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
        }));
        this.stars.frustumCulled = false;
        this.add(this.backdrop, this.stars);

        assets.loadBuffer('/sky/stars.bin', buffer => {
            this.stars.geometry.dispose();
            this.stars.geometry = readStars(buffer);
            this.setCount(this.starCount);
        });
    }

    /** The catalogue is sorted by brightness, so a lower count drops the faintest stars. */
    setCount(count: number): void {
        this.starCount = count;
        this.stars.geometry.setDrawRange(0, Math.min(count, this.stars.geometry.getAttribute('position').count));
        this.changed = true;
    }

    /** Resolution of each face of the Milky Way map. A change is baked over the next few frames. */
    setFaceSize(size: number): void { this.faceSize = size; }

    /** Prepare anything that has finished loading. Returns whether the sky looks different now. */
    prepare(renderer: THREE.WebGLRenderer): boolean {
        this.stars.material.uniforms.uPixelRatio.value = renderer.getPixelRatio();
        const image = this.brightness.image as unknown;
        if (image && (image !== this.bakedImage || this.faceSize !== this.bakedSize)) {
            this.bakedImage = image;
            this.bakedSize = this.faceSize;
            this.cancelBake();
            this.bake = this.startBake();
        }
        if (this.bake) this.bakeFace(renderer, this.bake);
        const changed = this.changed;
        this.changed = false;
        return changed;
    }

    /** Detail the Milky Way once, so that every later frame is a single texture lookup. */
    private startBake(): Bake {
        const target = new THREE.WebGLCubeRenderTarget(this.faceSize, { type: THREE.HalfFloatType, depthBuffer: false });
        const side = new THREE.Vector3().crossVectors(GALACTIC_POLE, GALACTIC_CENTRE);
        const c = GALACTIC_CENTRE, p = GALACTIC_POLE;
        const box = new THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>(new THREE.BoxGeometry(2, 2, 2), new THREE.ShaderMaterial({
            vertexShader: directionVertexShader,
            fragmentShader: milkyWayShader.replace('// NOISE_FUNCTIONS_PLACEHOLDER', noiseFunctions),
            uniforms: {
                uBrightness: { value: this.brightness },
                uToGalactic: { value: new THREE.Matrix3().set(c.x, c.y, c.z, side.x, side.y, side.z, p.x, p.y, p.z) },
            },
            side: THREE.BackSide, depthTest: false, depthWrite: false,
        }));
        box.frustumCulled = false;
        const scene = new THREE.Scene();
        scene.add(box);
        const camera = new THREE.CubeCamera(0.1, 10, target);
        camera.coordinateSystem = THREE.WebGLCoordinateSystem;
        camera.updateCoordinateSystem();
        camera.updateMatrixWorld(true);
        return { scene, box, camera, face: 0 };
    }

    /** One cube face per frame, so that slow graphics hardware does not stall. */
    private bakeFace(renderer: THREE.WebGLRenderer, bake: Bake): void {
        const target = bake.camera.renderTarget as THREE.WebGLCubeRenderTarget;
        renderer.setRenderTarget(target, bake.face);
        renderer.render(bake.scene, bake.camera.children[bake.face] as THREE.PerspectiveCamera);
        renderer.setRenderTarget(null);
        if (++bake.face < 6) return;
        this.milkyWay?.dispose();
        this.milkyWay = target;
        this.backdrop.material.uniforms.uMilkyWay.value = target.texture;
        this.backdrop.visible = true;
        this.changed = true;
        this.releaseBake(bake);
    }

    private releaseBake(bake: Bake): void {
        bake.box.geometry.dispose();
        bake.box.material.dispose();
        this.bake = null;
    }

    private cancelBake(): void {
        if (!this.bake) return;
        this.bake.camera.renderTarget.dispose();
        this.releaseBake(this.bake);
    }

    dispose(): void {
        this.cancelBake();
        this.milkyWay?.dispose();
        this.milkyWay = null;
    }
}

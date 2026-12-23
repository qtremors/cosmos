import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { detailUniform } from '../../core/Detail';
import { displayUniforms } from '../../core/DisplayReferred';
import { bodyOrientation } from '../../core/Ephemeris';
import { UNITS_PER_AU } from '../../core/PhysicalScale';
import { Cosmos } from '../../core/SDK';
import { noiseFunctions } from '../../materials/Noise';

import surfaceVertexShader from '../../shaders/sun/surface.vert.glsl?raw';
import surfaceFragmentShader from '../../shaders/sun/surface.frag.glsl?raw';
import coronaVertexShader from '../../shaders/sun/corona.vert.glsl?raw';
import coronaFragmentShader from '../../shaders/sun/corona.frag.glsl?raw';

const withNoise = (shader: string) => shader.replace('// NOISE_FUNCTIONS_PLACEHOLDER', noiseFunctions);
/** Reach of the corona and distant glare, in solar radii. */
const CORONA_EXTENT = 8;
/** Smallest apparent radius of the glare: a camera's own response to a very bright source. */
const GLARE_ANGLE = THREE.MathUtils.degToRad(8);
/** Brightness once the Sun is too far away to show surface detail. */
const FAR_RADIANCE = 30;

export class Sun extends THREE.Group {
    public readonly radius: number;

    private surface: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
    private corona: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
    private label: CSS2DObject;
    private worldPosition = new THREE.Vector3();

    constructor(radius: number = Cosmos.UNITS.SOLAR_RADIUS) {
        super();
        this.radius = radius;

        this.surface = new THREE.Mesh(new THREE.SphereGeometry(radius, 128, 64), new THREE.ShaderMaterial({
            vertexShader: surfaceVertexShader,
            fragmentShader: withNoise(surfaceFragmentShader),
            uniforms: { uDetail: detailUniform, uTime: { value: 0 }, uRadiance: { value: 1 }, uInverseExposure: displayUniforms.uInverseExposure },
        }));
        this.add(this.surface);

        this.corona = new THREE.Mesh(new THREE.PlaneGeometry(CORONA_EXTENT * 2, CORONA_EXTENT * 2), new THREE.ShaderMaterial({
            vertexShader: coronaVertexShader,
            fragmentShader: withNoise(coronaFragmentShader),
            uniforms: {
                uTime: { value: 0 }, uLimb: { value: 1 }, uFar: { value: 0 }, uExtent: { value: CORONA_EXTENT },
                uInverseExposure: displayUniforms.uInverseExposure,
            },
            transparent: true,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
        }));
        this.corona.renderOrder = 10;
        this.add(this.corona);

        const div = document.createElement('div');
        div.className = 'label';
        div.textContent = 'Sun';
        this.label = new CSS2DObject(div);
        this.label.position.set(0, radius * Cosmos.LABELS.HEIGHT_MULTIPLIER, 0);
        this.add(this.label);
    }

    update(time: number, camera: THREE.Camera, effectTime: number): void {
        this.surface.quaternion.copy(bodyOrientation('Sun', time));
        const surface = this.surface.material.uniforms, corona = this.corona.material.uniforms;
        surface.uTime.value = corona.uTime.value = effectTime;

        const distance = camera.position.distanceTo(this.getWorldPosition(this.worldPosition));
        const far = Cosmos.getAdaptiveGlareOpacity(distance, this.radius);
        surface.uRadiance.value = FAR_RADIANCE ** far;
        // Beyond 2 AU the glare gives way to the fixed-size SunBeacon.
        corona.uFar.value = far * (1 - THREE.MathUtils.smoothstep(distance / UNITS_PER_AU, 2, 4));
        const spread = Math.max(1, Math.tan(GLARE_ANGLE) * distance / (CORONA_EXTENT * this.radius));
        corona.uExtent.value = CORONA_EXTENT * spread;
        this.corona.scale.setScalar(this.radius * spread);
        // A sphere's visible edge lies outside its radius on the plane through its centre.
        const ratio = Math.min(0.99, this.radius / Math.max(distance, 1e-9));
        corona.uLimb.value = 1 / Math.sqrt(1 - ratio * ratio);
        this.corona.lookAt(camera.position);

        this.label.element.style.opacity = String(Cosmos.getLabelOpacity(distance, this.radius));
    }
}

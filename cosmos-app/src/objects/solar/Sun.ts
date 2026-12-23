import * as THREE from 'three';
import { uniform } from 'three/tsl';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { displayUniforms } from '../../core/DisplayReferred';
import { bodyOrientation } from '../../core/Ephemeris';
import { UNITS_PER_AU } from '../../core/PhysicalScale';
import { Cosmos } from '../../core/SDK';
import { CustomMaterial } from '../../materials/CustomMaterial';
import { corona, sunSurface } from '../../shaders/sun';

/** Reach of the corona and distant glare, in solar radii. */
const CORONA_EXTENT = 8;
/** Smallest apparent radius of the glare: a camera's own response to a very bright source. */
const GLARE_ANGLE = THREE.MathUtils.degToRad(8);
/** Brightness once the Sun is too far away to show surface detail. */
const FAR_RADIANCE = 30;

const surfaceUniforms = () => ({ uTime: uniform(0), uRadiance: uniform(1), uInverseExposure: displayUniforms.uInverseExposure });
const coronaUniforms = () => ({ uTime: uniform(0), uLimb: uniform(1), uFar: uniform(0), uExtent: uniform(CORONA_EXTENT), uInverseExposure: displayUniforms.uInverseExposure });

export class Sun extends THREE.Group {
    public readonly radius: number;

    private surface: THREE.Mesh<THREE.SphereGeometry, CustomMaterial<ReturnType<typeof surfaceUniforms>>>;
    private corona: THREE.Mesh<THREE.PlaneGeometry, CustomMaterial<ReturnType<typeof coronaUniforms>>>;
    private label: CSS2DObject;
    private worldPosition = new THREE.Vector3();

    constructor(radius: number = Cosmos.UNITS.SOLAR_RADIUS) {
        super();
        this.radius = radius;

        const surface = surfaceUniforms(), glow = coronaUniforms();
        this.surface = new THREE.Mesh(new THREE.SphereGeometry(radius, 128, 64), new CustomMaterial(surface, { fragment: sunSurface(surface) }));
        this.add(this.surface);

        this.corona = new THREE.Mesh(new THREE.PlaneGeometry(CORONA_EXTENT * 2, CORONA_EXTENT * 2), new CustomMaterial(glow, { fragment: corona(glow) }, {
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

import * as THREE from 'three';
import { texture, uniform } from 'three/tsl';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { BODY_DATA } from '../../core/BodyData';
import { bodyState, bodyOrientation } from '../../core/Ephemeris';
import { localLightUniforms, updateLocalLight } from '../../core/LocalLight';
import { kmToUnits } from '../../core/PhysicalScale';
import { SceneAssets } from '../../core/SceneAssets';
import { Cosmos } from '../../core/SDK';
import { CustomMaterial } from '../../materials/CustomMaterial';
import { Eclipses } from '../../materials/Eclipses';
import { earthSurface, type EarthUniforms } from '../../shaders/earth';
import { AIR, Atmosphere } from '../common/Atmosphere';
import { Moon, addMoonOrbit } from '../common/Moon';

export class Earth extends THREE.Group {
    public readonly radius: number;
    public readonly moon: Moon;

    private mesh: THREE.Mesh<THREE.SphereGeometry, CustomMaterial<EarthUniforms>>;
    private label: CSS2DObject;

    constructor(assets = new SceneAssets()) {
        super();

        const data = Cosmos.PLANETS.EARTH;
        this.radius = data.RADIUS;

        const light = localLightUniforms(), eclipses = new Eclipses();
        const uniforms = {
            ...light, uFill: uniform(0), uScaleHeight: uniform(kmToUnits(AIR.EARTH.scaleHeightKm) / this.radius), uGas: uniform(new THREE.Vector3(...AIR.EARTH.gas)),
            uDayTexture: texture(assets.loadTexture('/textures/earth_day.jpg')),
            uNightTexture: texture(assets.loadTexture('/textures/earth_night.jpg')),
            uSurfaceTexture: texture(assets.loadTexture('/textures/earth_surface.jpg', THREE.NoColorSpace)),
            uCloudTexture: texture(assets.loadTexture('/textures/2k_earth_clouds.jpg', THREE.NoColorSpace)),
        };
        this.mesh = new THREE.Mesh(new THREE.SphereGeometry(this.radius, 128, 64), new CustomMaterial(uniforms, { fragment: earthSurface(uniforms, eclipses.node) }));
        this.mesh.material.eclipses = eclipses;
        this.mesh.onBeforeRender = (_renderer, _scene, camera) => updateLocalLight(light, this.mesh, camera, this.radius);
        this.mesh.scale.y = BODY_DATA.Earth.polarKm! / BODY_DATA.Earth.equatorialKm!;
        this.mesh.add(new Atmosphere(this.radius, AIR.EARTH));
        this.add(this.mesh);

        this.moon = new Moon({ name: 'Moon', map: assets.loadTexture('/textures/2k_moon.jpg') });
        addMoonOrbit(this, this.moon);
        this.userData.orbit = { ...BODY_DATA.Earth, visualAxis: data.DISTANCE };

        const div = document.createElement('div');
        div.className = 'label';
        div.textContent = 'Earth';
        this.label = new CSS2DObject(div);
        this.label.position.set(0, this.radius * Cosmos.LABELS.HEIGHT_MULTIPLIER, 0);
        this.add(this.label);
    }

    setDarkSideFill(fill: number): void { this.mesh.material.uniforms.uFill.value = fill; }

    update(time: number, camera: THREE.Camera): void {
        const state = bodyState('Earth', time);
        this.position.copy(state.position);
        this.userData.orbit.speedKmS = state.velocity.length();
        this.mesh.quaternion.copy(bodyOrientation('Earth', time));
        this.moon.update(time, camera);
        this.label.element.style.opacity = String(Cosmos.getLabelOpacity(camera.position.distanceTo(this.position), this.radius));
    }
}

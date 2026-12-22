import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { BODY_DATA } from '../../core/BodyData';
import { detailUniform } from '../../core/Detail';
import { bodyState, bodyOrientation } from '../../core/Ephemeris';
import { localLightUniforms, updateLocalLight } from '../../core/LocalLight';
import { kmToUnits } from '../../core/PhysicalScale';
import { SceneAssets } from '../../core/SceneAssets';
import { Cosmos } from '../../core/SDK';
import { noiseFunctions } from '../../materials/Noise';
import { AIR, Atmosphere, scattering } from '../common/Atmosphere';
import { Moon, addMoonOrbit } from '../common/Moon';

import vertexShader from '../../shaders/earth/earth.vert.glsl?raw';
import fragmentShader from '../../shaders/earth/earth.frag.glsl?raw';

export class Earth extends THREE.Group {
    public readonly radius: number;
    public readonly moon: Moon;

    private mesh: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
    private label: CSS2DObject;

    constructor(assets = new SceneAssets()) {
        super();

        const data = Cosmos.PLANETS.EARTH;
        this.radius = data.RADIUS;

        const light = localLightUniforms();
        this.mesh = new THREE.Mesh(new THREE.SphereGeometry(this.radius, 128, 64), new THREE.ShaderMaterial({
            uniforms: {
                ...light,
                uDetail: detailUniform,
                uFill: { value: 0 },
                uScaleHeight: { value: kmToUnits(AIR.EARTH.scaleHeightKm) / this.radius },
                uGas: { value: new THREE.Vector3(...AIR.EARTH.gas) },
                uDayTexture: { value: assets.loadTexture('/textures/earth_day.jpg') },
                uNightTexture: { value: assets.loadTexture('/textures/earth_night.jpg') },
                uSurfaceTexture: { value: assets.loadTexture('/textures/earth_surface.jpg', THREE.NoColorSpace) },
                uCloudTexture: { value: assets.loadTexture('/textures/2k_earth_clouds.jpg', THREE.NoColorSpace) },
            },
            vertexShader,
            fragmentShader: fragmentShader.replace('// NOISE_FUNCTIONS_PLACEHOLDER', noiseFunctions).replace('// SCATTERING_PLACEHOLDER', scattering),
        }));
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

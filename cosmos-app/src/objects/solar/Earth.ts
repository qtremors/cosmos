import * as THREE from 'three';
import { texture, uniform } from 'three/tsl';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { BODY_DATA } from '../../core/BodyData';
import { bodyState, bodyOrientation } from '../../core/Ephemeris';
import { localLightUniforms, updateLocalLight } from '../../core/LocalLight';
import { kmToUnits } from '../../core/PhysicalScale';
import { SceneAssets } from '../../core/SceneAssets';
import { Cosmos } from '../../core/SDK';
import { SphereDetail } from '../../core/SphereDetail';
import { MAPS } from '../../core/SurfaceMap';
import { SHAPELESS, glintColor, type WorldParts } from '../../core/WorldDetail';
import { CustomMaterial } from '../../materials/CustomMaterial';
import { Eclipses } from '../../materials/Eclipses';
import { earthSurface, type EarthUniforms } from '../../shaders/earth';
import { AURORAS, Aurora } from '../common/Aurora';
import { AIR, Atmosphere } from '../common/Atmosphere';
import { Moon, addMoonOrbit } from '../common/Moon';

export class Earth extends THREE.Group {
    public readonly radius: number;
    public readonly moon: Moon;
    readonly parts: WorldParts;

    private mesh: THREE.Mesh<THREE.SphereGeometry, CustomMaterial<EarthUniforms>>;
    private label: CSS2DObject;
    private readonly aurora: Aurora;

    constructor(assets = new SceneAssets()) {
        super();

        const data = Cosmos.PLANETS.EARTH;
        this.radius = data.RADIUS;

        const light = localLightUniforms(), eclipses = new Eclipses();
        const maps = [MAPS.EARTH, MAPS.EARTH_NIGHT, MAPS.EARTH_SURFACE, MAPS.EARTH_CLOUDS].map(map => assets.loadMap(map)), [day, night, surface, clouds] = maps;
        const uniforms = {
            ...light, uFill: uniform(0), uTime: uniform(0), uScaleHeight: uniform(kmToUnits(AIR.EARTH.scaleHeightKm) / this.radius), uGas: uniform(new THREE.Vector3(...AIR.EARTH.gas)),
            uDayTexture: texture(day.texture), uNightTexture: texture(night.texture), uSurfaceTexture: texture(surface.texture), uCloudTexture: texture(clouds.texture),
        };
        this.mesh = new THREE.Mesh(SphereDetail.geometry(this.radius), new CustomMaterial(uniforms, { fragment: earthSurface(uniforms, eclipses.node) }));
        this.mesh.material.eclipses = eclipses;
        this.mesh.onBeforeRender = (_renderer, _scene, camera) => updateLocalLight(light, this.mesh, camera, this.radius);
        this.mesh.scale.y = BODY_DATA.Earth.polarKm! / BODY_DATA.Earth.equatorialKm!;
        const air = new Atmosphere(this.radius, AIR.EARTH);
        this.aurora = new Aurora(this.radius, AURORAS.EARTH);
        this.mesh.add(air, this.aurora);
        this.parts = { spheres: [new SphereDetail(this.mesh, this.radius, SHAPELESS), air.detail], maps, extras: [], aurora: this.aurora, color: glintColor(new THREE.Color(0x7f9dcc)) };
        this.name = 'Earth';
        this.add(this.mesh);

        this.moon = new Moon({ name: 'Moon', map: assets.loadMap(MAPS.MOON) });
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

    /** `elapsed` counts the seconds of decorative motion. */
    update(time: number, camera: THREE.Camera, elapsed = 0): void {
        const state = bodyState('Earth', time);
        this.position.copy(state.position);
        this.userData.orbit.speedKmS = state.velocity.length();
        this.mesh.quaternion.copy(bodyOrientation('Earth', time));
        this.mesh.material.uniforms.uTime.value = elapsed;
        if (this.aurora.visible) this.aurora.update(elapsed, camera);
        this.moon.update(time, camera);
        this.label.element.style.opacity = String(Cosmos.getLabelOpacity(camera.position.distanceTo(this.position), this.radius));
    }
}

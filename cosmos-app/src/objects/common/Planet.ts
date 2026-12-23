import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { Cosmos } from '../../core/SDK';
import { SceneAssets } from '../../core/SceneAssets';
import { BODY_DATA } from '../../core/BodyData';
import { bodyState, bodyOrientation } from '../../core/Ephemeris';
import { addCloseGround, groundSeed, type CloseGround } from '../../materials/PlanetSurface';
import { SunlitMaterial } from '../../materials/SunlitMaterial';
import { SphereDetail } from '../../core/SphereDetail';
import type { MapInfo } from '../../core/SurfaceMap';
import { SHAPELESS, glintColor, type WorldParts } from '../../core/WorldDetail';
import { addWeather, type Weather } from '../../materials/GiantWeather';
import { Aurora, type AuroraOptions } from './Aurora';
import { Atmosphere, type Air } from './Atmosphere';
import { PlanetRings, type RingSystem } from './PlanetRings';
import { Moon, addMoonOrbit, type MoonOptions } from './Moon';

export type PlanetKey = keyof typeof Cosmos.PLANETS;
export class Planet extends THREE.Group {
    readonly radius: number;
    readonly moons: Moon[] = [];
    readonly parts: WorldParts;
    protected mesh: THREE.Mesh<THREE.SphereGeometry, SunlitMaterial>;
    private label: CSS2DObject;
    protected bodyFrame = new THREE.Group();
    private aurora: Aurora | null = null;
    private weather: { value: number } | null = null;

    constructor(key: PlanetKey, assets: SceneAssets, picture: MapInfo, roughness = 0.6, ground?: Omit<CloseGround, 'seed'>) {
        super();
        const config = Cosmos.PLANETS[key];
        this.name = key.charAt(0) + key.slice(1).toLowerCase();
        this.radius = config.RADIUS;
        this.userData.orbit = { ...BODY_DATA[this.name], visualAxis: config.DISTANCE };
        const map = assets.loadMap(picture);
        this.mesh = new THREE.Mesh(SphereDetail.geometry(this.radius),
            new SunlitMaterial({ map: map.texture, roughness, metalness: 0 }));
        this.parts = { spheres: [new SphereDetail(this.mesh, this.radius, SHAPELESS)], maps: [map], extras: [], color: glintColor(new THREE.Color(picture.average)) };
        // Airless ground is roughened by its own markings, which catches the light along the terminator.
        if (ground) addCloseGround(this.mesh.material, this.radius, { seed: groundSeed(this.name), ...ground });
        this.mesh.castShadow = this.mesh.receiveShadow = true;
        this.bodyFrame.add(this.mesh); this.add(this.bodyFrame);
        const body = BODY_DATA[this.name];
        this.mesh.scale.y = (body.polarKm ?? body.radiusKm) / (body.equatorialKm ?? body.radiusKm);
        const div = document.createElement('div'); div.className = 'label'; div.textContent = this.name;
        this.label = new CSS2DObject(div); this.label.position.y = this.radius * Cosmos.LABELS.HEIGHT_MULTIPLIER;
        this.add(this.label);
    }

    protected addAir(air: Air): void {
        const atmosphere = new Atmosphere(this.radius, air);
        this.mesh.add(atmosphere); this.parts.spheres.push(atmosphere.detail);
    }

    protected addAurora(options: AuroraOptions): void {
        this.aurora = new Aurora(this.radius, options);
        this.mesh.add(this.aurora); this.parts.aurora = this.aurora;
    }

    protected addWeather(weather: Weather): void { this.weather = addWeather(this.mesh.material, weather); }

    protected addRings(system: RingSystem): void {
        const body = BODY_DATA[this.name], rings = new PlanetRings(this.radius, body.polarKm! / body.equatorialKm!, system);
        this.bodyFrame.add(rings); this.parts.extras.push(rings);
    }

    protected addMoon(options: MoonOptions): Moon {
        const moon = new Moon(options); addMoonOrbit(this, moon); this.moons.push(moon); return moon;
    }

    /** `elapsed` counts the seconds of decorative motion. */
    update(time: number, camera: THREE.Camera, elapsed = 0): void {
        const state = bodyState(this.name, time);
        this.position.copy(state.position);
        this.userData.orbit.speedKmS = state.velocity.length();
        this.bodyFrame.quaternion.copy(bodyOrientation(this.name, time, false));
        this.mesh.quaternion.copy(bodyOrientation(this.name, time));
        this.mesh.quaternion.premultiply(this.bodyFrame.quaternion.clone().invert());
        if (this.weather) this.weather.value = elapsed;
        if (this.aurora?.visible) this.aurora.update(elapsed, camera);
        this.moons.forEach(moon => moon.update(time, camera));
        this.label.element.style.opacity = String(Cosmos.getLabelOpacity(camera.position.distanceTo(this.position), this.radius));
    }
}

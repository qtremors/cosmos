import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { BODY_DATA } from '../../core/BodyData';
import { bodyState } from '../../core/Ephemeris';
import { SphereDetail } from '../../core/SphereDetail';
import { SHAPELESS, glintColor, type WorldParts } from '../../core/WorldDetail';
import { SHAPES } from '../../materials/Shape';
import { SURFACES } from '../../materials/MoonSurfaces';
import { addGround, groundSeed } from '../../materials/PlanetSurface';
import { SunlitMaterial } from '../../materials/SunlitMaterial';
import { kmToUnits } from '../../core/PhysicalScale';

/** Hours per turn. Poles and prime meridians are illustrations. */
const SPIN: Readonly<Record<string, number>> = {
    Haumea: 3.9155, Ceres: 9.07417, Makemake: 22.8266, Eris: 15.7859 * 24,
    Halley: 52.8, Encke: 11.1, 'Churyumov-Gerasimenko': 12.4, 'Hale-Bopp': 11.35, NEOWISE: 7.8,
};

/** Generic small-body surfaces for worlds without a measured global texture. */
export class DwarfPlanet extends THREE.Group {
    readonly radius: number;
    readonly parts: WorldParts;
    private mesh: THREE.Mesh;
    constructor(name: string, color: number) {
        super(); this.name = name;
        const data = BODY_DATA[name];
        this.radius = kmToUnits(Math.max(...(data.shapeKm ?? [data.radiusKm])));
        this.userData.orbit = { ...data, visualAxis: kmToUnits(data.axisKm!) };
        const material = new SunlitMaterial({ color, roughness: 0.95 });
        addGround(material, kmToUnits(data.radiusKm), { seed: groundSeed(name), shape: SHAPES[name], ...SURFACES[name] });
        const mesh = this.mesh = new THREE.Mesh(SphereDetail.geometry(kmToUnits(data.radiusKm)), material);
        this.parts = { spheres: [new SphereDetail(mesh, kmToUnits(data.radiusKm), SHAPELESS)], maps: [], extras: [], color: glintColor(new THREE.Color(color)) };
        if (data.shapeKm) this.mesh.scale.set(data.shapeKm[0] / data.radiusKm, data.shapeKm[2] / data.radiusKm, data.shapeKm[1] / data.radiusKm);
        this.add(this.mesh);
        const text = document.createElement('div'); text.className = 'label'; text.textContent = name;
        const label = new CSS2DObject(text); label.position.y = this.radius * 2.5; this.add(label);
    }
    update(time: number, _camera?: THREE.Camera, _elapsed = 0): void {
        const state = bodyState(this.name, time); this.position.copy(state.position);
        this.userData.orbit.speedKmS = state.velocity.length();
        const period = SPIN[this.name] * 3600;
        this.mesh.rotation.y = time % period / period * Math.PI * 2;
    }
}

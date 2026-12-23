import * as THREE from 'three';
import { SceneAssets } from '../../core/SceneAssets';
import { MAPS } from '../../core/SurfaceMap';
import { WEATHER } from '../../materials/GiantWeather';
import { Planet } from '../common/Planet';
import { bandProfile } from '../common/PlanetRings';

// Galle, Le Verrier, Lassell, Arago and Adams, made more opaque than the real dust so they can be seen.
const RINGS = [
    { fromKm: 40900, toKm: 42900, opacity: 0.02 }, { fromKm: 53150, toKm: 53260, opacity: 0.22 },
    { fromKm: 53200, toKm: 57200, opacity: 0.015 }, { fromKm: 57150, toKm: 57250, opacity: 0.06 },
    { fromKm: 62890, toKm: 62970, opacity: 0.28 },
];

export class Neptune extends Planet {
    constructor(assets = new SceneAssets()) {
        super('NEPTUNE', assets, MAPS.NEPTUNE, 0.8);
        this.mesh.material.limbDarkening = 0.4;
        this.addWeather(WEATHER.NEPTUNE);
        this.addMoon({ name: 'Triton', color: 0xb5b5b0 });
        const innerKm = 40000, outerKm = 64000;
        this.addRings({
            innerKm, outerKm, profile: bandProfile(innerKm, outerKm, new THREE.Color(0x9a9088), RINGS), forward: 0.5,
        });
    }
}

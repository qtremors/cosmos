import * as THREE from 'three';
import { SceneAssets } from '../../core/SceneAssets';
import { MAPS } from '../../core/SurfaceMap';
import { WEATHER } from '../../materials/GiantWeather';
import { Planet } from '../common/Planet';
import { bandProfile } from '../common/PlanetRings';

// Ring radii in kilometres. All but the epsilon ring are too narrow to see at their true width.
const RINGS = [41837, 42234, 42570, 44718, 45661, 47176, 47627, 48300].map(radius => ({ fromKm: radius - 15, toKm: radius + 15, opacity: 0.35 }));

export class Uranus extends Planet {
    constructor(assets = new SceneAssets()) {
        super('URANUS', assets, MAPS.URANUS, 0.8);
        this.mesh.material.limbDarkening = 0.4;
        this.addWeather(WEATHER.URANUS);
        for (const name of ['Miranda', 'Ariel', 'Umbriel', 'Titania', 'Oberon']) this.addMoon({ name, color: 0xb5b5b0 });
        const innerKm = 41000, outerKm = 52000;
        this.addRings({
            innerKm, outerKm, profile: bandProfile(innerKm, outerKm, new THREE.Color(0x8b8b92), [...RINGS, { fromKm: 51100, toKm: 51200, opacity: 0.75 }]),
        });
    }
}

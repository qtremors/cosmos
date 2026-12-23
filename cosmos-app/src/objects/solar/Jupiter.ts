import * as THREE from 'three';
import { SceneAssets } from '../../core/SceneAssets';
import { MAPS } from '../../core/SurfaceMap';
import { WEATHER } from '../../materials/GiantWeather';
import { AURORAS } from '../common/Aurora';
import type { Moon } from '../common/Moon';
import { Planet } from '../common/Planet';
import { bandProfile } from '../common/PlanetRings';

export class Jupiter extends Planet {
    readonly europa: Moon;
    constructor(assets = new SceneAssets()) {
        super('JUPITER', assets, MAPS.JUPITER, 0.8);
        this.mesh.material.limbDarkening = 0.3;
        this.addWeather(WEATHER.JUPITER);
        this.addAurora(AURORAS.JUPITER);
        // A thin halo and main ring of dust, best seen looking back towards the Sun.
        const innerKm = 90000, outerKm = 131000;
        this.addRings({
            innerKm, outerKm, forward: 1,
            profile: bandProfile(innerKm, outerKm, new THREE.Color(0xb09478), [{ fromKm: 92000, toKm: 122500, opacity: 0.008 }, { fromKm: 122500, toKm: 129000, opacity: 0.03 }]),
        });
        this.addMoon({ name: 'Io', color: 0xe8c060 });
        this.europa = this.addMoon({ name: 'Europa', color: 0xe0e0e0 });
        this.addMoon({ name: 'Ganymede', color: 0xa9a193 });
        this.addMoon({ name: 'Callisto', color: 0x817969 });
    }
}

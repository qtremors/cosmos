import * as THREE from 'three';
import { SceneAssets } from '../../core/SceneAssets';
import { BODY_DATA } from '../../core/BodyData';
import { addLimbDarkening } from '../../materials/PlanetSurface';
import type { Moon } from '../common/Moon';
import { Planet } from '../common/Planet';
import { PlanetRings, bandProfile } from '../common/PlanetRings';

export class Jupiter extends Planet {
    readonly europa: Moon;
    constructor(assets = new SceneAssets()) {
        super('JUPITER', assets, '/textures/2k_jupiter.jpg', 0.8);
        addLimbDarkening(this.mesh.material, 0.3);
        // A thin halo and main ring of dust, best seen looking back towards the Sun.
        const innerKm = 90000, outerKm = 131000;
        this.bodyFrame.add(new PlanetRings(this.radius, BODY_DATA.Jupiter.polarKm! / BODY_DATA.Jupiter.equatorialKm!, {
            innerKm, outerKm, forward: 1,
            profile: bandProfile(innerKm, outerKm, new THREE.Color(0xb09478), [{ fromKm: 92000, toKm: 122500, opacity: 0.008 }, { fromKm: 122500, toKm: 129000, opacity: 0.03 }]),
        }));
        this.addMoon({ name: 'Io', color: 0xe8c060, relief: 0 });
        this.europa = this.addMoon({ name: 'Europa', color: 0xe0e0e0, relief: 0.15 });
        this.addMoon({ name: 'Ganymede', color: 0xa9a193 });
        this.addMoon({ name: 'Callisto', color: 0x817969 });
    }
}

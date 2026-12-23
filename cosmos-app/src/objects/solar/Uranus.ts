import * as THREE from 'three';
import { SceneAssets } from '../../core/SceneAssets';
import { BODY_DATA } from '../../core/BodyData';
import { addLimbDarkening } from '../../materials/PlanetSurface';
import { Planet } from '../common/Planet';
import { PlanetRings, bandProfile } from '../common/PlanetRings';

// Ring radii in kilometres. All but the epsilon ring are too narrow to see at their true width.
const RINGS = [41837, 42234, 42570, 44718, 45661, 47176, 47627, 48300].map(radius => ({ fromKm: radius - 15, toKm: radius + 15, opacity: 0.35 }));

export class Uranus extends Planet {
    constructor(assets = new SceneAssets()) {
        super('URANUS', assets, '/textures/2k_uranus.jpg', 0.8);
        addLimbDarkening(this.mesh.material, 0.4);
        for (const name of ['Miranda', 'Ariel', 'Umbriel', 'Titania', 'Oberon']) this.addMoon({ name, color: 0xb5b5b0 });
        const innerKm = 41000, outerKm = 52000;
        this.bodyFrame.add(new PlanetRings(this.radius, BODY_DATA.Uranus.polarKm! / BODY_DATA.Uranus.equatorialKm!, {
            innerKm, outerKm, profile: bandProfile(innerKm, outerKm, new THREE.Color(0x8b8b92), [...RINGS, { fromKm: 51100, toKm: 51200, opacity: 0.75 }]),
        }));
    }
}

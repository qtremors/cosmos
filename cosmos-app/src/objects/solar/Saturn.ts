import * as THREE from 'three';
import { texture, uniform } from 'three/tsl';
import { SceneAssets } from '../../core/SceneAssets';
import { MAPS } from '../../core/SurfaceMap';
import { kmToUnits } from '../../core/PhysicalScale';
import { addRingShadow, type RingShadowUniforms } from '../../materials/PlanetSurface';
import { WEATHER } from '../../materials/GiantWeather';
import { AURORAS } from '../common/Aurora';
import type { Moon } from '../common/Moon';
import { AIR, Atmosphere } from '../common/Atmosphere';
import { Planet } from '../common/Planet';

// The Cassini Division's inner edge (117,580 km) and the A ring's outer edge (136,775 km)
// fix the image's scale; the Encke Gap and F ring then fall within about 150 km of their radii.
const RING_INNER_KM = 69380;
const RING_OUTER_KM = 141120;

export class Saturn extends Planet {
    readonly titan: Moon;
    readonly enceladus: Moon;

    constructor(assets = new SceneAssets()) {
        super('SATURN', assets, MAPS.SATURN, 0.8);
        const profile = assets.loadTexture('/textures/2k_saturn_ring_alpha.png');
        this.addRings({
            innerKm: RING_INNER_KM, outerKm: RING_OUTER_KM, profile, tint: new THREE.Color(2.1, 1.75, 1.35),
        });

        const shadow: RingShadowUniforms = {
            uRingSun: uniform(new THREE.Vector3(0, 1, 0)),
            uRingExtent: uniform(new THREE.Vector2(kmToUnits(RING_INNER_KM), kmToUnits(RING_OUTER_KM))),
            uRingProfile: texture(profile),
        };
        addRingShadow(this.mesh.material, shadow);
        this.mesh.material.limbDarkening = 0.35;
        this.addWeather(WEATHER.SATURN);
        this.addAurora(AURORAS.SATURN);
        const inverse = new THREE.Matrix4();
        this.mesh.onBeforeRender = () => { shadow.uRingSun.value.set(0, 0, 0).applyMatrix4(inverse.copy(this.mesh.matrixWorld).invert()).normalize(); };

        this.titan = this.addMoon({ name: 'Titan', color: 0xc9964a, clouded: true });
        const haze = new Atmosphere(this.titan.radius, AIR.TITAN);
        this.titan.add(haze); this.titan.parts.spheres.push(haze.detail);
        this.enceladus = this.addMoon({ name: 'Enceladus', color: 0xf2f4ff });
        for (const name of ['Mimas', 'Tethys', 'Dione', 'Rhea', 'Iapetus']) this.addMoon({ name, color: 0xcac8c2 });
    }
}

import { SceneAssets } from '../../core/SceneAssets';
import { AIR, Atmosphere } from '../common/Atmosphere';
import { Planet } from '../common/Planet';

export class Mars extends Planet {
    constructor(assets = new SceneAssets()) {
        super('MARS', assets, '/textures/2k_mars.jpg', 0.95, 0.012);
        this.addMoon({ name: 'Phobos', color: 0x8d8378 });
        this.addMoon({ name: 'Deimos', color: 0xa0978a });
        this.mesh.add(new Atmosphere(this.radius, AIR.MARS));
    }
}

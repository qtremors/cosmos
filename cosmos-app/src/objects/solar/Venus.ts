import { SceneAssets } from '../../core/SceneAssets';
import { AIR, Atmosphere } from '../common/Atmosphere';
import { Planet } from '../common/Planet';

export class Venus extends Planet {
    constructor(assets = new SceneAssets()) {
        super('VENUS', assets, '/textures/2k_venus_atmosphere.jpg', 1);
        this.mesh.add(new Atmosphere(this.radius, AIR.VENUS));
    }
}

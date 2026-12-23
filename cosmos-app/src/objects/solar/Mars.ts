import { SceneAssets } from '../../core/SceneAssets';
import { MAPS } from '../../core/SurfaceMap';
import { AIR } from '../common/Atmosphere';
import { Planet } from '../common/Planet';

export class Mars extends Planet {
    constructor(assets = new SceneAssets()) {
        super('MARS', assets, MAPS.MARS, 0.95, 0.012);
        this.addMoon({ name: 'Phobos', color: 0x8d8378 });
        this.addMoon({ name: 'Deimos', color: 0xa0978a });
        this.addAir(AIR.MARS);
    }
}

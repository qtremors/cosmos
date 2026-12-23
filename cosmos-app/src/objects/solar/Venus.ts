import { SceneAssets } from '../../core/SceneAssets';
import { MAPS } from '../../core/SurfaceMap';
import { AIR } from '../common/Atmosphere';
import { Planet } from '../common/Planet';

export class Venus extends Planet {
    constructor(assets = new SceneAssets()) {
        super('VENUS', assets, MAPS.VENUS, 1);
        this.addAir(AIR.VENUS);
    }
}

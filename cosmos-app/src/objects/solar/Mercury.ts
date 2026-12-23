import { SceneAssets } from '../../core/SceneAssets';
import { MAPS } from '../../core/SurfaceMap';
import { Planet } from '../common/Planet';

export class Mercury extends Planet {
    constructor(assets = new SceneAssets()) { super('MERCURY', assets, MAPS.MERCURY, 0.95, { relief: 0.012, craters: 0.6 }); }
}

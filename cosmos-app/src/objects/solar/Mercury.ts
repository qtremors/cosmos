import { SceneAssets } from '../../core/SceneAssets';
import { Planet } from '../common/Planet';

export class Mercury extends Planet {
    constructor(assets = new SceneAssets()) { super('MERCURY', assets, '/textures/2k_mercury.jpg', 0.95, 0.012); }
}

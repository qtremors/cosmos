import { SceneAssets } from '../../core/SceneAssets';
import { MAPS } from '../../core/SurfaceMap';
import { AIR } from '../common/Atmosphere';
import type { Moon } from '../common/Moon';
import { Planet } from '../common/Planet';

export class Pluto extends Planet {
    readonly charon: Moon;
    constructor(assets = new SceneAssets()) {
        super('PLUTO', assets, MAPS.PLUTO, 0.95, { relief: 0.008, craters: 0.35, depth: 0.7 });
        this.charon = this.addMoon({ name: 'Charon', color: 0x8a8a8a });
        this.addAir(AIR.PLUTO);
    }
}

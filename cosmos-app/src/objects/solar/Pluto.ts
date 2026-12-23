import { SceneAssets } from '../../core/SceneAssets';
import { AIR, Atmosphere } from '../common/Atmosphere';
import type { Moon } from '../common/Moon';
import { Planet } from '../common/Planet';

export class Pluto extends Planet {
    readonly charon: Moon;
    constructor(assets = new SceneAssets()) {
        super('PLUTO', assets, '/textures/Pluto.jpg', 0.95, 0.008);
        this.charon = this.addMoon({ name: 'Charon', color: 0x8a8a8a });
        this.mesh.add(new Atmosphere(this.radius, AIR.PLUTO));
    }
}

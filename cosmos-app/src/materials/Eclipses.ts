import { Fn, float } from 'three/tsl';
import type { Float } from '../shaders/functions';

/** How much of the Sun can be seen past other bodies. Filled in once every body exists, before shaders are built. */
export class Eclipses {
    visible: Float | null = null;
    readonly node: Float = Fn(() => this.visible ?? float(1))();
}

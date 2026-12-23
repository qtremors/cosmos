import { normalView, positionViewDirection, vec3 } from 'three/tsl';
import { MeshStandardNodeMaterial, PhysicalLightingModel, type LightingModelReflectedLight, type NodeBuilder, type Node } from 'three/webgpu';
import type { Float } from '../shaders/functions';
import { Eclipses } from './Eclipses';

class SunlitModel extends PhysicalLightingModel {
    constructor(private readonly material: SunlitMaterial) { super(); }

    /** Runs once every lamp has been added up, and before ambient light joins them. */
    indirect(builder: NodeBuilder): void {
        const { directDiffuse, directSpecular } = (builder.context as { reflectedLight: LightingModelReflectedLight }).reflectedLight as unknown as Record<string, Node<'vec3'>>;
        const { eclipses, shade, limbDarkening, redLight } = this.material;
        // Sunlight bent through an atmosphere on its way, which only shows once the rest is gone.
        const bent = eclipses.visible && redLight ? directDiffuse.mul(eclipses.visible.oneMinus().pow(3)).mul(vec3(...redLight)).toVar() : null;
        for (const light of [eclipses.visible, shade]) if (light) {
            const factor = light.toVar();
            directDiffuse.mulAssign(factor);
            directSpecular.mulAssign(factor);
        }
        if (bent) directDiffuse.addAssign(bent);
        if (limbDarkening) directDiffuse.mulAssign(normalView.dot(positionViewDirection).clamp(0.02, 1).pow(limbDarkening));
        super.indirect(builder);
    }
}

/** Ground or cloud tops under direct sunlight, which other bodies and rings can block. */
export class SunlitMaterial extends MeshStandardNodeMaterial {
    readonly eclipses = new Eclipses();
    /** Fraction of sunlight left by anything else in its way, such as rings. */
    shade: Float | null = null;
    /** Share of red, green and blue sunlight that an eclipsing planet's air bends into its shadow, brightened as a long exposure would. */
    redLight: readonly [number, number, number] | null = null;
    /** Deep, hazy cloud layers darken towards the visible edge. */
    limbDarkening = 0;

    setupLightingModel(): PhysicalLightingModel { return new SunlitModel(this); }
}

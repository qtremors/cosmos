import { normalView, positionViewDirection } from 'three/tsl';
import { MeshStandardNodeMaterial, PhysicalLightingModel, type LightingModelReflectedLight, type NodeBuilder, type Node } from 'three/webgpu';
import type { Float } from '../shaders/functions';
import { Eclipses } from './Eclipses';

class SunlitModel extends PhysicalLightingModel {
    constructor(private readonly material: SunlitMaterial) { super(); }

    /** Runs once every lamp has been added up, and before ambient light joins them. */
    indirect(builder: NodeBuilder): void {
        const { directDiffuse, directSpecular } = (builder.context as { reflectedLight: LightingModelReflectedLight }).reflectedLight as unknown as Record<string, Node<'vec3'>>;
        const { eclipses, shade, limbDarkening } = this.material;
        for (const light of [eclipses.visible, shade]) if (light) {
            const factor = light.toVar();
            directDiffuse.mulAssign(factor);
            directSpecular.mulAssign(factor);
        }
        if (limbDarkening) directDiffuse.mulAssign(normalView.dot(positionViewDirection).clamp(0.02, 1).pow(limbDarkening));
        super.indirect(builder);
    }
}

/** Ground or cloud tops under direct sunlight, which other bodies and rings can block. */
export class SunlitMaterial extends MeshStandardNodeMaterial {
    readonly eclipses = new Eclipses();
    /** Fraction of sunlight left by anything else in its way, such as rings. */
    shade: Float | null = null;
    /** Deep, hazy cloud layers darken towards the visible edge. */
    limbDarkening = 0;

    setupLightingModel(): PhysicalLightingModel { return new SunlitModel(this); }
}

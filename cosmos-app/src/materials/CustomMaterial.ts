import { NodeMaterial, type NodeMaterialParameters } from 'three/webgpu';
import type { Vec4 } from '../shaders/functions';
import type { Eclipses } from './Eclipses';

export type Uniforms = Record<string, { value: unknown }>;

/** A material drawn entirely by its own shader, whose adjustable inputs stay reachable by name. */
export class CustomMaterial<U extends Uniforms = Uniforms> extends NodeMaterial {
    /** Set on materials that other bodies can put in shadow. */
    eclipses?: Eclipses;

    constructor(readonly uniforms: U, shader: { fragment: Vec4; vertex?: Vec4 }, parameters: NodeMaterialParameters = {}) {
        super();
        this.lights = false;
        this.fog = false;
        this.fragmentNode = shader.fragment;
        if (shader.vertex) this.vertexNode = shader.vertex;
        this.setValues(parameters);
    }
}

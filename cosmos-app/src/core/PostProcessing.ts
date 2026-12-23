import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import vertexShader from '../shaders/post/fullscreen.vert.glsl?raw';
import downsampleShader from '../shaders/post/downsample.frag.glsl?raw';
import upsampleShader from '../shaders/post/upsample.frag.glsl?raw';
import compositeShader from '../shaders/post/composite.frag.glsl?raw';

const LEVELS = 6;
const STRENGTH = 0.32;

/** Renders the scene in high dynamic range, spreads very bright light, then tone maps once. */
export class PostProcessing {
    private readonly scene = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    private readonly levels = Array.from({ length: LEVELS }, () =>
        new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }));
    private readonly quad = new FullScreenQuad();
    private readonly size = new THREE.Vector2();
    private readonly downsample = pass(downsampleShader, {
        uSource: { value: null }, uTexel: { value: new THREE.Vector2() }, uExposure: { value: 1 }, uFirst: { value: true },
    });
    private readonly upsample = pass(upsampleShader, {
        uSource: { value: null }, uTexel: { value: new THREE.Vector2() }, uWeight: { value: 1 },
    }, THREE.AdditiveBlending);
    private readonly composite = pass(compositeShader, {
        uScene: { value: this.scene.texture }, uBloom: { value: this.levels[0].texture },
        uExposure: { value: 1 }, uStrength: { value: STRENGTH / LEVELS },
    });

    /** Redirect following scene passes into the high-dynamic-range target. */
    begin(renderer: THREE.WebGLRenderer): void {
        renderer.getDrawingBufferSize(this.size);
        const { x, y } = this.size;
        if (this.scene.width !== x || this.scene.height !== y) {
            this.scene.setSize(x, y);
            this.levels.forEach((level, index) => level.setSize(Math.max(1, x >> index + 1), Math.max(1, y >> index + 1)));
        }
        renderer.setRenderTarget(this.scene);
    }

    /** Resolve the frame to the canvas. */
    end(renderer: THREE.WebGLRenderer): void {
        const exposure = renderer.toneMappingExposure;
        let source = this.scene;
        this.downsample.uniforms.uExposure.value = exposure;
        for (const level of this.levels) {
            this.downsample.uniforms.uFirst.value = source === this.scene;
            this.draw(renderer, this.downsample, source, level);
            source = level;
        }
        for (let index = LEVELS - 1; index > 0; index--) this.draw(renderer, this.upsample, this.levels[index], this.levels[index - 1]);
        this.composite.uniforms.uExposure.value = exposure;
        renderer.setRenderTarget(null);
        this.quad.material = this.composite;
        this.quad.render(renderer);
    }

    private draw(renderer: THREE.WebGLRenderer, material: THREE.ShaderMaterial, source: THREE.WebGLRenderTarget, target: THREE.WebGLRenderTarget): void {
        material.uniforms.uSource.value = source.texture;
        material.uniforms.uTexel.value.set(1 / source.width, 1 / source.height);
        renderer.setRenderTarget(target);
        this.quad.material = material;
        this.quad.render(renderer);
    }

    dispose(): void {
        this.scene.dispose();
        this.levels.forEach(level => level.dispose());
        for (const material of [this.downsample, this.upsample, this.composite]) material.dispose();
        this.quad.dispose();
    }
}

function pass(fragmentShader: string, uniforms: Record<string, THREE.IUniform>, blending: THREE.Blending = THREE.NoBlending): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, blending, depthTest: false, depthWrite: false });
}

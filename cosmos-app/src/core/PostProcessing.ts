import * as THREE from 'three';
import { texture, uniform } from 'three/tsl';
import { NodeMaterial, QuadMesh, RenderTarget, type Renderer } from 'three/webgpu';
import type { Vec4 } from '../shaders/functions';
import { brightLight, composite, downsample, upsample } from '../shaders/post';

const LEVELS = 6;
const STRENGTH = 0.32;

const pass = (fragment: Vec4, blending: THREE.Blending = THREE.NoBlending): NodeMaterial => {
    const material = new NodeMaterial();
    material.fragmentNode = fragment;
    material.depthTest = material.depthWrite = false;
    material.blending = blending;
    return material;
};

/** Renders the scene in high dynamic range, spreads very bright light, then tone maps once. */
export class PostProcessing {
    private readonly scene = new RenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    /** Drawn over the finished picture at its own brightness; only given a size when used. */
    private readonly overlay = new RenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    private readonly levels = Array.from({ length: LEVELS }, () => new RenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }));
    /** Size of a pixel in the scene and then in each level. */
    private readonly texels = [this.scene, ...this.levels].map(() => uniform(new THREE.Vector2()));
    private readonly exposure = uniform(1);
    private readonly strength = uniform(0);
    private readonly overlayShown = uniform(false);
    private readonly size = new THREE.Vector2();
    private overlayIdle = 0;
    private readonly down = this.levels.map((_, index) => index
        ? pass(downsample(texture(this.levels[index - 1].texture), this.texels[index]))
        : pass(brightLight(texture(this.scene.texture), this.texels[0], this.exposure)));
    private readonly up = this.levels.slice(1).map((level, index) => pass(upsample(texture(level.texture), this.texels[index + 2]), THREE.AdditiveBlending));
    private readonly composite = pass(composite(texture(this.scene.texture), this.exposure,
        { light: texture(this.levels[0].texture), strength: this.strength },
        { picture: texture(this.overlay.texture), shown: this.overlayShown }));

    private readonly quad = new QuadMesh(this.composite);

    /** Redirect following scene passes into the high-dynamic-range target, at a share of the canvas's resolution. */
    begin(renderer: Renderer, scale = 1): void {
        renderer.getDrawingBufferSize(this.size);
        this.size.multiplyScalar(scale).round();
        const x = Math.max(1, this.size.x), y = Math.max(1, this.size.y);
        if (this.scene.width !== x || this.scene.height !== y) {
            this.scene.setSize(x, y);
            this.levels.forEach((level, index) => level.setSize(Math.max(1, x >> index + 1), Math.max(1, y >> index + 1)));
            [this.scene, ...this.levels].forEach((target, index) => this.texels[index].value.set(1 / target.width, 1 / target.height));
        }
        // Let go of the overlay's memory soon after its last use.
        if (!this.overlayShown.value && this.overlay.width > 1 && ++this.overlayIdle > 120) this.overlay.setSize(1, 1);
        this.overlayShown.value = false;
        renderer.setRenderTarget(this.scene);
    }

    /** Draw something over the finished picture, unaffected by its exposure. */
    drawOver(renderer: Renderer, scene: THREE.Scene, camera: THREE.Camera): void {
        this.overlay.setSize(this.size.x, this.size.y);
        this.overlayShown.value = true;
        this.overlayIdle = 0;
        renderer.setRenderTarget(this.overlay);
        renderer.autoClear = true;
        renderer.setClearColor(0, 0);
        renderer.render(scene, camera);
    }

    /** Resolve the frame to the canvas. */
    end(renderer: Renderer, bloom: boolean): void {
        this.exposure.value = renderer.toneMappingExposure;
        this.strength.value = bloom ? STRENGTH / LEVELS : 0;
        renderer.autoClear = false;
        if (bloom) {
            this.down.forEach((material, index) => this.draw(renderer, material, this.levels[index]));
            for (let index = LEVELS - 2; index >= 0; index--) this.draw(renderer, this.up[index], this.levels[index]);
        }
        // Anything drawn between frames, such as the sky maps, starts clean.
        renderer.autoClear = true;
        this.draw(renderer, this.composite, null);
    }

    /** Estimated graphics memory in MiB: four samples of colour and depth for smooth edges, and the finished picture. */
    get memoryMiB(): number {
        const bytes = [this.scene, this.overlay].reduce((sum, { width, height, samples }) => sum + width * height * (samples * (8 + 4) + 8), 0)
            + this.levels.reduce((sum, { width, height }) => sum + width * height * 8, 0);
        return Math.round(bytes / 1048576 * 100) / 100;
    }

    private draw(renderer: Renderer, material: NodeMaterial, target: RenderTarget | null): void {
        renderer.setRenderTarget(target);
        this.quad.material = material;
        this.quad.render(renderer);
    }

    dispose(): void {
        for (const item of [this.scene, this.overlay, ...this.levels, ...this.down, ...this.up, this.composite]) item.dispose();
    }
}

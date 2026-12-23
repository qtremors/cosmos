import type * as THREE from 'three';
import type { Renderer } from 'three/webgpu';

type Compiler = Pick<Renderer, 'compileAsync'>;
type Drawable = THREE.Object3D & { material?: THREE.Material };

/**
 * Prepares the shaders of worlds that have not been drawn yet, one world at a time while the view is at rest,
 * so that arriving there does not stop the picture.
 */
export class WarmUp {
    private readonly waiting: THREE.Object3D[];
    private readonly worlds: ReadonlySet<THREE.Object3D>;
    private busy = false;
    private urgent = false;
    private rest = 0;

    constructor(worlds: readonly THREE.Object3D[], private readonly scene: THREE.Scene) {
        this.waiting = [...worlds]; this.worlds = new Set(worlds);
    }

    get done(): boolean { return !this.waiting.length && !this.busy; }

    /** Take this world next, without waiting for rest. */
    hurry(world: THREE.Object3D): void {
        const index = this.waiting.indexOf(world);
        if (index < 0) return;
        this.waiting.splice(index, 1); this.waiting.unshift(world);
        this.urgent = true;
    }

    /** Call with the render target of the scene set, as its format belongs to the shaders. */
    update(renderer: Compiler, camera: THREE.Camera, delta: number, atRest: boolean): void {
        this.rest = atRest ? this.rest + delta : 0;
        if (this.busy || !this.waiting.length || !this.urgent && this.rest < REST) return;
        this.rest = 0; this.urgent = false;
        this.busy = true;
        const world = this.waiting.shift()!, restore = reveal(world, this.worlds);
        // What to compile is collected before this returns; only the compiling itself takes place later.
        const compiled = renderer.compileAsync(world, camera, this.scene);
        restore();
        // A world that fails here is compiled when it is first drawn, as it would be without this.
        void compiled.catch(() => undefined).then(() => { this.busy = false; });
    }
}

/** Seconds of rest before each world. */
const REST = 0.4;

/** Show everything in a world but the worlds around it, wherever the camera looks. Returns the way back. */
function reveal(world: THREE.Object3D, worlds: ReadonlySet<THREE.Object3D>): () => void {
    const changes: (() => void)[] = [];
    world.traverse((object: Drawable) => {
        const { visible, frustumCulled, material } = object, drawn = material?.visible;
        changes.push(() => { object.visible = visible; object.frustumCulled = frustumCulled; if (material) material.visible = drawn!; });
        object.visible = object === world || !worlds.has(object); object.frustumCulled = false;
        if (material) material.visible = true;
    });
    return () => { for (const change of changes.reverse()) change(); };
}

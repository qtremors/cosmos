import type * as THREE from 'three';
import type { Renderer } from 'three/webgpu';

type Compiler = Pick<Renderer, 'compileAsync' | 'depth'>;
type Drawable = THREE.Object3D & { material?: THREE.Material };

/** Seconds of rest before each object. A computer that took long over the last one rests this many times as long. */
const REST = 0.3, RESPITE = 6, LONGEST_REST = 3;

/** Something to prepare, and the scene whose lights shine on it. */
export interface Unprepared { object: THREE.Object3D; scene: THREE.Scene }

/**
 * Prepares the shaders of worlds and scenery that have not been drawn yet, one object at a time while the view is at
 * rest, so that meeting them does not stop the picture.
 */
export class WarmUp {
    private readonly waiting: Unprepared[];
    private readonly worlds: ReadonlySet<THREE.Object3D>;
    /** Wanted without waiting for rest. */
    private urgent: Unprepared | null = null;
    private current: Unprepared | null = null;
    /** Whether the current object is compiled and only needs to be drawn once. */
    private compiled = false;
    private restore: (() => void) | null = null;
    private rest = 0;
    /** Longest frame since the last object was begun, and whether the last frame was spent on it. */
    private longest = 0;
    private worked = false;

    constructor(objects: readonly Unprepared[]) {
        this.waiting = [...objects]; this.worlds = new Set(objects.map(({ object }) => object));
    }

    get done(): boolean { return !this.waiting.length && !this.current; }
    /** Whether arriving at this world would no longer wait for its shaders. */
    isReady(world: THREE.Object3D): boolean { return this.current?.object !== world && !this.waiting.some(({ object }) => object === world); }

    /**
     * Take this world next, without waiting for rest. Only the latest counts, and what surrounds it waits for rest:
     * every object can stop the picture for a moment, which would show on a trip.
     */
    hurry(world: THREE.Object3D): void { this.urgent = this.waiting.find(({ object }) => object === world) ?? null; }

    /**
     * Call with the render target of the scene set, as its format belongs to the shaders. At rest, objects that are
     * wanted in view come before the others.
     */
    update(renderer: Compiler, camera: THREE.Camera, delta: number, atRest: boolean, wanted: readonly THREE.Object3D[] = []): void {
        this.rest = atRest ? this.rest + delta : 0;
        if (this.worked) this.longest = Math.max(this.longest, delta);
        this.worked = this.current !== null;
        if (this.current && this.compiled) {
            // Drivers put off the last part of the work until something is drawn. Drawing the object where it is does
            // that now, while it is far away or out of view, instead of on arrival.
            this.restore = reveal(this.current.object, this.worlds);
            return;
        }
        if (this.current || !this.waiting.length || !this.urgent && this.rest < Math.min(LONGEST_REST, Math.max(REST, this.longest * RESPITE))) return;
        this.rest = this.longest = 0;
        this.worked = true;
        const next = this.current = this.urgent ?? this.waiting.find(({ object }) => wanted.includes(object)) ?? this.waiting[0], { object, scene } = next;
        this.urgent = null;
        this.waiting.splice(this.waiting.indexOf(next), 1);
        const restore = reveal(object, this.worlds), { depth } = renderer;
        // Three.js prepares for the canvas's depth buffer, which is off, instead of the render target's. Without this
        // WebGPU would need every pipeline again, with depth, at the worst moment: when the world is first drawn.
        renderer.depth = true;
        // What to compile is collected before this returns; only the compiling itself takes place later.
        const compiled = renderer.compileAsync(object, camera, scene);
        renderer.depth = depth;
        restore();
        // A world that fails here is compiled when it is first drawn, as it would be without this.
        void compiled.then(() => { this.compiled = true; }, () => { this.current = null; });
    }

    /** Call once the frame has been drawn. */
    afterDrawing(): void {
        if (!this.restore) return;
        this.restore();
        this.restore = this.current = null;
        this.compiled = false;
        this.rest = 0;
    }
}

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

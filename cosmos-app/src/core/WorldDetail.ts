import * as THREE from 'three';
import { Glints } from '../objects/common/Glints';
import { pixelRadius } from './ScreenSize';
import type { SphereDetail } from './SphereDetail';
import type { SurfaceMap } from './SurfaceMap';

/** What a world can leave out while it is small on screen. */
export interface WorldParts {
    spheres: SphereDetail[];
    maps: SurfaceMap[];
    /** Rings and similar, which appear and disappear with the world. */
    extras: THREE.Mesh<THREE.BufferGeometry, THREE.Material>[];
    /** Lights around the poles, visible only from nearby. */
    aurora?: THREE.Object3D;
    /** Colour from afar. */
    color: THREE.Color;
}
export interface DetailedWorld extends THREE.Object3D { readonly radius: number; readonly parts: WorldParts }

export const isDetailed = (object: THREE.Object3D): object is DetailedWorld => 'parts' in object;

/** A colour scaled so that its strongest channel is 1: a glint's brightness is worked out separately. */
export function glintColor(color: THREE.Color): THREE.Color {
    const strongest = Math.max(color.r, color.g, color.b, 1e-3);
    return color.clone().multiplyScalar(1 / strongest).lerp(new THREE.Color(1, 1, 1), 0.35);
}

/** Half a pixel across, a world is only a point of light. */
export const SHAPELESS = 0.5;

/** Radius in pixels at which auroras are worth drawing. */
const AURORA_FROM = 40;

/**
 * Radius in pixels from which a world is drawn even if its shaders are not ready, which stops the picture for a
 * moment. Below it, or on a trip, the world stays a point of light until they are.
 */
const UNMISSABLE = 40;

/** Matches what each world costs to its size on screen: triangles, pictures and whether to draw it at all. */
export class WorldDetail {
    readonly glints: Glints;
    /** Worlds that would be drawn now if their shaders were ready. */
    readonly held: DetailedWorld[] = [];
    /** Tells whether a world's shaders are ready. */
    drawable: (world: DetailedWorld) => boolean = () => true;
    /** Worlds that were drawn regardless, and so are ready too. */
    private readonly drawn = new Set<DetailedWorld>();
    private readonly place = new THREE.Vector3();

    constructor(private readonly worlds: DetailedWorld[]) { this.glints = new Glints(worlds.length); }

    /**
     * Call when the camera and every world have taken their places for this frame. On a trip, only the worlds
     * around the destination fetch pictures; those passed on the way would arrive too late to be seen.
     */
    update(camera: THREE.Camera, delta: number, heading: readonly THREE.Object3D[] | null = null): void {
        const { glints, place, held } = this;
        held.length = 0;
        glints.begin(camera.position);
        for (const world of this.worlds) {
            world.getWorldPosition(place);
            const size = pixelRadius(camera, world.radius, camera.position.distanceTo(place));
            const unmissable = size >= UNMISSABLE && !heading;
            const holding = size > SHAPELESS && !unmissable && !this.drawn.has(world) && !this.drawable(world), pixels = holding ? SHAPELESS : size;
            if (holding) held.push(world);
            else if (unmissable) this.drawn.add(world);
            const { spheres, maps, extras, color } = world.parts;
            for (const sphere of spheres) sphere.show(pixels);
            for (const extra of extras) extra.material.visible = pixels > SHAPELESS;
            if (world.parts.aurora) world.parts.aurora.visible = pixels > AURORA_FROM;
            if (!heading || heading.includes(world)) for (const map of maps) map.follow(size, delta);
            glints.mark(world.name, color, world.radius, place, pixels);
        }
        glints.finish();
    }

    /** A world with everything that comes into view beside it: itself first, then its moons, or the planet it circles. */
    family(world: THREE.Object3D): DetailedWorld[] {
        const found: DetailedWorld[] = [];
        world.traverse(object => { if (isDetailed(object)) found.push(object); });
        world.traverseAncestors(object => { if (isDetailed(object)) found.push(object); });
        return found;
    }

    /** Fetch pictures ahead of an arrival. */
    prepare(worlds: readonly DetailedWorld[]): void { for (const { parts } of worlds) for (const map of parts.maps) map.need(); }

    /** Whether a world's pictures are on the graphics card, or cannot be had. */
    isReady(world: THREE.Object3D): boolean { return !isDetailed(world) || world.parts.maps.every(map => map.settled); }
}

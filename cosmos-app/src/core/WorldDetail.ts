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

/** Matches what each world costs to its size on screen: triangles, pictures and whether to draw it at all. */
export class WorldDetail {
    readonly glints: Glints;
    private readonly place = new THREE.Vector3();

    constructor(private readonly worlds: DetailedWorld[]) { this.glints = new Glints(worlds.length); }

    /** Call when the camera and every world have taken their places for this frame. */
    update(camera: THREE.Camera, delta: number): void {
        const { glints, place } = this;
        glints.begin(camera.position);
        for (const world of this.worlds) {
            world.getWorldPosition(place);
            const pixels = pixelRadius(camera, world.radius, camera.position.distanceTo(place));
            const { spheres, maps, extras, color } = world.parts;
            for (const sphere of spheres) sphere.show(pixels);
            for (const extra of extras) extra.material.visible = pixels > SHAPELESS;
            if (world.parts.aurora) world.parts.aurora.visible = pixels > AURORA_FROM;
            for (const map of maps) map.follow(pixels, delta);
            glints.mark(world.name, color, world.radius, place, pixels);
        }
        glints.finish();
    }

    /** Fetch a world's pictures ahead of an arrival. */
    prepare(world: THREE.Object3D): void { if (isDetailed(world)) for (const map of world.parts.maps) map.need(); }
}

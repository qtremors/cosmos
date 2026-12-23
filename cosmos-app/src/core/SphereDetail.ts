import * as THREE from 'three';

/** Segments around the equator, and the largest radius in pixels at which their corners stay invisible. */
const LEVELS = [
    { segments: 16, upTo: 12 },
    { segments: 32, upTo: 50 },
    { segments: 64, upTo: 200 },
    { segments: 128, upTo: 800 },
    { segments: 256, upTo: Infinity },
] as const;
/** A little reluctance to go back, so that a world on the edge between two levels does not flicker. */
const RELUCTANCE = 0.8;

/** Level for a radius on screen, given the current one. */
export function sphereLevel(pixels: number, current = 0): number {
    const wanted = LEVELS.findIndex(({ upTo }) => pixels <= upTo);
    if (wanted >= current) return wanted;
    return LEVELS.findIndex(({ upTo }) => pixels <= upTo * RELUCTANCE) < current ? wanted : current;
}

/** Gives a sphere as many triangles as its size on screen deserves, and draws nothing below a chosen size. */
export class SphereDetail {
    private level = 0;

    constructor(readonly mesh: THREE.Mesh<THREE.SphereGeometry, THREE.Material>, private readonly radius: number, private readonly smallest = 0) {}

    static geometry(radius: number, level = 0): THREE.SphereGeometry {
        const { segments } = LEVELS[level];
        return new THREE.SphereGeometry(radius, segments, segments / 2);
    }

    show(pixels: number): void {
        // The mesh itself stays, because labels and moons hang from it.
        const visible = this.mesh.material.visible = pixels > this.smallest;
        const level = sphereLevel(pixels, this.level);
        if (!visible || level === this.level) return;
        this.level = level;
        this.mesh.geometry.dispose();
        this.mesh.geometry = SphereDetail.geometry(this.radius, level);
    }
}

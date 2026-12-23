import * as THREE from 'three';
import { Fn, cameraViewMatrix, dot, exp, modelNormalMatrix, positionGeometry, varying, vec3, vec4 } from 'three/tsl';
import type { Float, Vec3 } from '../shaders/functions';

/** A swelling, or a hollow if its height is negative, on a ball of radius 1. */
export interface Lump { at: readonly [number, number, number]; height: number; width: number }

/** The outline of a body too small for its gravity to have made it round. */
export class Shape {
    private readonly lumps: { at: THREE.Vector3; height: number; tightness: number }[];
    /** Makes the highest point exactly 1. */
    private readonly scale: number;

    constructor(lumps: readonly Lump[]) {
        this.lumps = lumps.map(({ at, height, width }) => ({ at: new THREE.Vector3(...at).normalize(), height, tightness: 1 / width ** 2 }));
        let highest = 0;
        const direction = new THREE.Vector3(), golden = Math.PI * (3 - Math.sqrt(5));
        for (let index = 0; index < 4000; index++) {
            const y = 1 - (index + 0.5) / 2000, flat = Math.sqrt(1 - y * y);
            highest = Math.max(highest, this.sum(direction.set(flat * Math.cos(index * golden), y, flat * Math.sin(index * golden))));
        }
        this.scale = 1 / highest;
    }

    private sum(direction: THREE.Vector3): number {
        return this.lumps.reduce((sum, { at, height, tightness }) => sum + height * Math.exp(-direction.distanceToSquared(at) * tightness), 1);
    }

    /** Distance from the centre to the ground, between 0 and 1. */
    height(direction: THREE.Vector3): number { return this.sum(direction) * this.scale; }

    private readonly heightAt = (direction: Vec3): Float => {
        let height: Float = vec3(this.scale).x;
        for (const { at, height: rise, tightness } of this.lumps) {
            const away = direction.sub(vec3(at.x, at.y, at.z));
            height = height.add(exp(dot(away, away).mul(-tightness)).mul(rise * this.scale));
        }
        return height;
    };

    /** Vertices of a sphere, moved onto the ground. */
    get position(): Vec3 { return Fn(() => positionGeometry.mul(this.heightAt(positionGeometry.normalize())))(); }

    /** Direction of the ground in the view, worked out per pixel so that coarse geometry does not show. */
    get normal(): Vec3 {
        return Fn(() => {
            const direction = varying(positionGeometry).normalize().toVar(), height = vec3(this.scale).x.toVar(), slope = vec3(0).toVar();
            for (const { at, height: rise, tightness } of this.lumps) {
                const away = direction.sub(vec3(at.x, at.y, at.z)).toVar(), part = exp(dot(away, away).mul(-tightness)).mul(rise * this.scale).toVar();
                height.addAssign(part);
                slope.addAssign(away.mul(part).mul(-2 * tightness));
            }
            slope.subAssign(direction.mul(dot(slope, direction)));
            return cameraViewMatrix.mul(vec4(modelNormalMatrix.mul(direction.mul(height).sub(slope)), 0)).xyz.normalize();
        })();
    }
}

/** A repeatable handful of smaller lumps and hollows. */
const uneven = (seed: number, count: number, height: number, width: number): Lump[] => {
    let state = seed;
    const random = () => { state = (1664525 * state + 1013904223) >>> 0; return state / 4294967296; };
    return Array.from({ length: count }, () => ({
        at: [random() - 0.5, random() - 0.5, random() - 0.5] as const, height: (random() - 0.55) * height, width: width * (0.6 + random() * 0.8),
    }));
};

/** Bodies whose spacecraft pictures show anything but a ball. x is the longest axis. */
export const SHAPES: Readonly<Record<string, Shape>> = {
    Phobos: new Shape(uneven(3, 9, 0.28, 0.6)),
    Deimos: new Shape([{ at: [0.1, -1, 0.1], height: -0.16, width: 0.7 }, ...uneven(17, 6, 0.22, 0.8)]),
    // Like a peanut, as Giotto and the Vegas saw it.
    Halley: new Shape([
        { at: [1, 0.1, 0], height: 0.16, width: 0.6 }, { at: [-1, 0, 0.1], height: 0.05, width: 0.7 }, { at: [0.2, 1, 0], height: -0.24, width: 0.55 },
        { at: [0.1, -0.7, 0.7], height: -0.18, width: 0.5 }, ...uneven(29, 8, 0.3, 0.4), ...uneven(31, 12, 0.13, 0.17),
    ]),
    // Two lobes and a neck, which Rosetta went round for two years.
    'Churyumov-Gerasimenko': new Shape([
        { at: [1, 0.35, 0], height: 0.42, width: 0.55 }, { at: [-1, -0.05, 0], height: 0.34, width: 0.75 },
        { at: [0.25, 1, 0], height: -0.58, width: 0.5 }, { at: [0.2, 0.1, 1], height: -0.42, width: 0.5 }, { at: [0.2, 0.1, -1], height: -0.42, width: 0.5 },
        { at: [0.3, -1, 0], height: -0.2, width: 0.5 }, ...uneven(41, 8, 0.28, 0.32), ...uneven(43, 14, 0.15, 0.16),
    ]),
    Encke: new Shape([...uneven(53, 9, 0.5, 0.55), ...uneven(59, 10, 0.12, 0.17)]),
    'Hale-Bopp': new Shape([...uneven(67, 9, 0.34, 0.5), ...uneven(71, 10, 0.12, 0.17)]),
    NEOWISE: new Shape([...uneven(79, 9, 0.5, 0.5), ...uneven(83, 10, 0.12, 0.17)]),
};

import * as THREE from 'three';
import { uniform } from 'three/tsl';
import type { UniformNode } from 'three/webgpu';
import { displayUniforms } from '../../core/DisplayReferred';
import { CustomMaterial } from '../../materials/CustomMaterial';
import { swarm } from '../../shaders/swarm';
import { squareGeometry } from './ScreenPoints';

/** One small body. Angles are in radians and lengths in scene units; time 0 is the epoch of the simulation's clock. */
export interface SmallOrbit {
    axis: number; eccentricity: number; tilt: number;
    /** Longitude of the ascending node, and of perihelion measured from it. */
    node: number; perihelion: number;
    /** Mean anomaly at time 0 and its rate per second. */
    anomaly: number; rate: number;
    /** From 0 to 1. */
    brightness: number;
}

/** Where a small body is, prograde around the renderer's ecliptic. `turn` carries the whole orbit around with a planet. */
export function placeOnOrbit(orbit: SmallOrbit, time: number, turn: number, out: THREE.Vector3): THREE.Vector3 {
    const anomaly = orbit.anomaly + orbit.rate * time;
    const along = anomaly + orbit.perihelion + 2 * orbit.eccentricity * Math.sin(anomaly), radius = orbit.axis * (1 - orbit.eccentricity * Math.cos(anomaly));
    const node = orbit.node + turn;
    const x = Math.cos(along), y = Math.sin(along) * Math.cos(orbit.tilt), z = Math.sin(along) * Math.sin(orbit.tilt);
    return out.set(Math.cos(node) * x - Math.sin(node) * y, z, -(Math.sin(node) * x + Math.cos(node) * y)).multiplyScalar(radius);
}

/** Single precision holds this many seconds times a small body's rate without visible error. */
const LONGEST = 2e7;

/** Thousands of small bodies on their own orbits, drawn as dots at no cost to the main thread. */
export class OrbitSwarm extends THREE.Mesh<THREE.InstancedBufferGeometry, CustomMaterial> {
    private readonly motion: THREE.InstancedBufferAttribute;
    private readonly elapsed: UniformNode<'float'>;
    private readonly turn: UniformNode<'float'>;
    private epoch = NaN;

    constructor(readonly orbits: readonly SmallOrbit[], { color, size, opacity }: { color: number; size: number; opacity: number }) {
        const geometry = squareGeometry(), count = orbits.length;
        const motion = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4), shape = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4);
        orbits.forEach((orbit, index) => {
            motion.setXYZW(index, orbit.anomaly, orbit.rate, orbit.perihelion, orbit.node);
            shape.setXYZW(index, orbit.axis, orbit.eccentricity, orbit.tilt, orbit.brightness);
        });
        geometry.setAttribute('motion', motion); geometry.setAttribute('shape', shape);
        geometry.instanceCount = count;
        const elapsed = uniform(0), turn = uniform(0);
        const uniforms = { uElapsed: elapsed, uTurn: turn, uSize: uniform(size), uColor: uniform(new THREE.Vector3(...new THREE.Color(color).toArray())), uInverseExposure: displayUniforms.uInverseExposure };
        super(geometry, new CustomMaterial(uniforms, swarm(uniforms), { transparent: true, opacity, depthWrite: false }));
        this.motion = motion; this.elapsed = elapsed; this.turn = turn;
        this.frustumCulled = false;
    }

    /** `turn` moves the orbits around the Sun together. */
    update(time: number, turn = 0): void {
        this.turn.value = turn;
        // Keep the seconds counted by the graphics card few enough for single precision.
        if (!(Math.abs(time - this.epoch) <= LONGEST)) {
            this.epoch = time;
            this.orbits.forEach((orbit, index) => { this.motion.setX(index, (orbit.anomaly + orbit.rate * time) % (Math.PI * 2)); });
            this.motion.needsUpdate = true;
        }
        this.elapsed.value = time - this.epoch;
    }

    setCount(count: number): void { this.geometry.instanceCount = THREE.MathUtils.clamp(Math.round(count), 0, this.orbits.length); }
    /** How many are drawn. */
    get shown(): number { return this.geometry.instanceCount; }
}

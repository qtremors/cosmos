import * as THREE from 'three';
import { UNITS_PER_AU, kmToUnits } from '../../core/PhysicalScale';
import { pixelRadius } from '../../core/ScreenSize';
import { OrbitSwarm, placeOnOrbit, type SmallOrbit } from '../common/OrbitSwarm';

export interface BeltOptions {
    /** Range of distances from the Sun, in scene units. */
    inner: number; outer: number;
    count: number;
    /** Radius of a middling rock. */
    sizeKm: number;
    /** Typical tilt out of the ecliptic, in radians. */
    tilt?: number;
    color?: number;
    /** Bodies held 60 degrees ahead of and behind a planet, rather than spread all the way around. */
    escort?: boolean;
}

const YEAR = 365.25 * 86400;
/** Rocks drawn as solid shapes at the same time, and how far away to look for them. */
const NEARBY = 24, REACH = 1.2;
/** Seconds between searches for nearby rocks. */
const SEARCH_EVERY = 0.4;

/** A repeatable stream of numbers from 0 to 1. */
function randomStream(seed: number): () => number {
    return () => { seed = (1664525 * seed + 1013904223) >>> 0; return seed / 4294967296; };
}

/** An uneven lump instead of a ball. */
function createRock(radius: number): THREE.BufferGeometry {
    const rock = new THREE.IcosahedronGeometry(1, 3), position = rock.getAttribute('position');
    const place = new THREE.Vector3(), random = randomStream(7);
    const lumps = Array.from({ length: 14 }, () => ({ at: new THREE.Vector3(random() - 0.5, random() - 0.5, random() - 0.5).normalize(), depth: (random() - 0.6) * 0.5, width: 0.35 + random() * 0.6 }));
    for (let index = 0; index < position.count; index++) {
        place.fromBufferAttribute(position, index).normalize();
        const height = lumps.reduce((sum, { at, depth, width }) => sum + depth * Math.exp(-place.distanceToSquared(at) / (width * width)), 1);
        place.multiplyScalar(radius * height); place.y *= 0.8; place.z *= 0.88;
        position.setXYZ(index, place.x, place.y, place.z);
    }
    rock.computeVertexNormals();
    return rock;
}

interface Rock { orbit: SmallOrbit; size: number; axis: THREE.Vector3; spin: number }

/** A repeatable, representative population of small bodies, not a catalogue of observed ones. */
export class AsteroidBelt extends THREE.Group {
    readonly swarm: OrbitSwarm;
    readonly rocks: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    private readonly spins: Rock[];
    private readonly radius: number;
    private nearby: Rock[] = [];
    private sinceSearch = Infinity;
    private readonly opacity: number;
    private readonly place = new THREE.Vector3();
    private readonly turning = new THREE.Quaternion();
    private readonly scaling = new THREE.Vector3();
    private readonly matrixOfRock = new THREE.Matrix4();

    constructor(private readonly options: BeltOptions) {
        super();
        const { inner, outer, count, sizeKm, tilt = 0.11, color = 0xb8b0a0, escort = false } = options;
        const random = randomStream(91821);
        // Two draws added together gather around the middle.
        const gathered = () => random() + random() - 1;
        this.spins = Array.from({ length: count }, (_, index): Rock => {
            const axis = THREE.MathUtils.lerp(inner, outer, (gathered() + 1) / 2), eccentricity = escort ? random() * 0.06 : random() * 0.22;
            const anomaly = random() * Math.PI * 2, perihelion = random() * Math.PI * 2;
            // Escorts keep their place beside the planet; their node is what sets it.
            const node = escort ? (index % 2 ? 1 : -1) * Math.PI / 3 + gathered() * 0.42 - anomaly - perihelion : random() * Math.PI * 2;
            const orbit: SmallOrbit = {
                axis, eccentricity, tilt: Math.abs(gathered()) * tilt * 2, node, perihelion, anomaly,
                rate: escort ? 0 : 2 * Math.PI / ((axis / UNITS_PER_AU) ** 1.5 * YEAR),
                // Few are bright and most are faint.
                brightness: 0.22 + 0.78 * random() ** 4,
            };
            return {
                orbit, size: 0.5 + orbit.brightness * 2, spin: (0.4 + random()) * 2 * Math.PI / 30000,
                axis: new THREE.Vector3(random() - 0.5, random() - 0.5, random() - 0.5).normalize(),
            };
        });
        this.radius = kmToUnits(sizeKm);
        this.opacity = 0.8;
        this.swarm = new OrbitSwarm(this.spins.map(({ orbit }) => orbit), { color, size: 1.7, opacity: this.opacity });
        this.swarm.name = 'belt-markers';

        this.rocks = new THREE.InstancedMesh(createRock(this.radius), new THREE.MeshStandardMaterial({ color: 0x8b847a, roughness: 0.95 }), NEARBY);
        this.rocks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.rocks.count = 0;
        // Only ever filled with rocks that surround the camera.
        this.rocks.frustumCulled = false;
        this.rocks.visible = false;
        this.add(this.swarm, this.rocks);
    }

    setCount(count: number): void { this.swarm.setCount(count); this.sinceSearch = Infinity; }

    /** `turn` is the longitude of the planet that escorts follow. */
    update(time: number, camera: THREE.Camera, delta = 0, turn = 0): void {
        this.swarm.update(time, turn);
        const { x, y, z } = camera.position, { inner, outer } = this.options;
        // Seen from inside their own plane the dots crowd into a line, where dimmer ones look right.
        const above = THREE.MathUtils.smoothstep(Math.abs(y) / outer, 0.03, 0.4);
        this.swarm.material.opacity = this.opacity * THREE.MathUtils.lerp(0.42, 1, above);

        const distance = Math.hypot(x, z), within = Math.abs(y) < outer * 0.4 && distance > inner * 0.75 && distance < outer * 1.25;
        if (!within) { this.nearby.length = 0; this.sinceSearch = Infinity; }
        else if ((this.sinceSearch += delta) > SEARCH_EVERY) { this.sinceSearch = 0; this.search(time, turn, camera.position); }
        this.placeRocks(time, turn, camera);
    }

    private search(time: number, turn: number, eye: THREE.Vector3): void {
        const found: { rock: Rock; distance: number }[] = [];
        for (let index = 0; index < this.swarm.shown; index++) {
            const rock = this.spins[index], distance = placeOnOrbit(rock.orbit, time, turn, this.place).distanceTo(eye);
            if (distance < REACH) found.push({ rock, distance });
        }
        this.nearby = found.sort((a, b) => a.distance - b.distance).slice(0, NEARBY).map(({ rock }) => rock);
    }

    private placeRocks(time: number, turn: number, camera: THREE.Camera): void {
        let count = 0;
        for (const { orbit, size, axis, spin } of this.nearby) {
            // Relative to the camera, so that single precision is fine enough for a rock.
            placeOnOrbit(orbit, time, turn, this.place).sub(camera.position);
            if (pixelRadius(camera, this.radius * size, this.place.length()) < 0.5) continue;
            this.turning.setFromAxisAngle(axis, time * spin % (Math.PI * 2));
            this.rocks.setMatrixAt(count++, this.matrixOfRock.compose(this.place, this.turning, this.scaling.setScalar(size)));
        }
        this.rocks.position.copy(camera.position);
        this.rocks.count = count;
        this.rocks.visible = count > 0;
        this.rocks.instanceMatrix.needsUpdate = count > 0;
    }
}
